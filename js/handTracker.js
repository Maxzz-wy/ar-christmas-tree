/**
 * MediaPipe HandLandmarker wrapper for mobile WebAR.
 * - Uses 3D worldLandmarks for angle-invariant fist vs. open-palm detection.
 * - Compensates exactly for CSS `object-fit: cover` video cropping.
 * - Applies adaptive One-Euro smoothing for zero jitter + snappy tracking.
 */
import { loadMediaPipe, resolveHandModelUrl } from "./loader.js";

class LowPassFilter {
  constructor(alpha) {
    this.alpha = alpha;
    this.initialized = false;
    this.s = 0;
  }
  filter(value, alpha) {
    this.alpha = alpha;
    if (!this.initialized) {
      this.initialized = true;
      this.s = value;
      return value;
    }
    this.s = alpha * value + (1 - alpha) * this.s;
    return this.s;
  }
  reset() {
    this.initialized = false;
  }
}

class OneEuroFilter {
  constructor(minCutoff = 1.4, beta = 0.04, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xFilter = new LowPassFilter(1);
    this.dxFilter = new LowPassFilter(1);
    this.lastTime = null;
  }

  alpha(cutoff, dt) {
    const tau = 1.0 / (2 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / Math.max(dt, 1e-4));
  }

  filter(value, timestampSec) {
    if (this.lastTime === null) {
      this.lastTime = timestampSec;
      return this.xFilter.filter(value, 1.0);
    }
    const dt = Math.max(timestampSec - this.lastTime, 1 / 180);
    this.lastTime = timestampSec;

    const prev = this.xFilter.initialized ? this.xFilter.s : value;
    const dx = (value - prev) / dt;
    const edx = this.dxFilter.filter(dx, this.alpha(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    return this.xFilter.filter(value, this.alpha(cutoff, dt));
  }

  reset() {
    this.xFilter.reset();
    this.dxFilter.reset();
    this.lastTime = null;
  }
}

function dist3(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = (a.z || 0) - (b.z || 0);
  return Math.hypot(dx, dy, dz);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export class HandTracker {
  constructor() {
    this.landmarker = null;
    this.ready = false;
    this.lastVideoTime = -1;
    this.lastDetectMs = 0;

    // One-Euro filters for ultra-steady AR anchoring & snappy gesture response
    this.filterX = new OneEuroFilter(2.2, 0.10, 1.0);
    this.filterY = new OneEuroFilter(2.2, 0.10, 1.0);
    this.filterScale = new OneEuroFilter(1.2, 0.04, 1.0);
    this.filterRoll = new OneEuroFilter(1.4, 0.03, 1.0);
    this.filterOpenness = new OneEuroFilter(5.2, 0.22, 1.0);

    // Latest state
    this.state = {
      detected: false,
      lastSeenAt: 0,
      screenX: 0.5,
      screenY: 0.62,
      scale: 1.0,
      roll: 0,
      openness: 0.0,
      gesture: "none", // "none" | "fist" | "morphing" | "open"
      landmarks2D: null,
      velocityX: 0,
      velocityY: 0,
    };

    this._prevX = 0.5;
    this._prevY = 0.62;
  }

  async init(onStatus) {
    const { FilesetResolver, HandLandmarker, wasmPath } = await loadMediaPipe(onStatus);
    const modelUrl = await resolveHandModelUrl(onStatus);

    onStatus?.("正在启动手部追踪神经网络...");
    const vision = await FilesetResolver.forVisionTasks(wasmPath);

    try {
      this.landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: modelUrl,
          delegate: "GPU",
        },
        runningMode: "VIDEO",
        numHands: 2,
        minHandDetectionConfidence: 0.45,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });
    } catch (gpuErr) {
      console.warn("MediaPipe GPU delegate failed, falling back to CPU:", gpuErr);
      onStatus?.("切换到兼容模式初始化手势识别...");
      this.landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: modelUrl,
          delegate: "CPU",
        },
        runningMode: "VIDEO",
        numHands: 1,
        minHandDetectionConfidence: 0.45,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });
    }

    this.ready = true;
  }

  resetFilters() {
    this.filterX.reset();
    this.filterY.reset();
    this.filterScale.reset();
    this.filterRoll.reset();
    this.filterOpenness.reset();
  }

  /**
   * Maps MediaPipe normalized video coordinates [0..1] to viewport coordinates [0..1]
   * accounting for CSS `object-fit: cover` cropping and optional mirroring.
   */
  videoNormToScreen(vx, vy, videoW, videoH, viewW, viewH, mirrored) {
    const videoAspect = videoW / Math.max(videoH, 1);
    const viewAspect = viewW / Math.max(viewH, 1);

    let sx = vx;
    let sy = vy;

    if (videoAspect > viewAspect) {
      const scale = videoAspect / viewAspect;
      sx = (vx - 0.5) * scale + 0.5;
    } else {
      const scale = viewAspect / videoAspect;
      sy = (vy - 0.5) * scale + 0.5;
    }

    if (mirrored) {
      sx = 1.0 - sx;
    }
    return { x: sx, y: sy };
  }

  /**
   * Computes angle-invariant hand openness in [0, 1] using 3D worldLandmarks (if available)
   * or 2D normalized landmarks as fallback.
   * 0 = tight closed fist, 1 = wide open spread palm.
   */
  computeOpenness(lm2D, lm3D) {
    const pts = lm3D && lm3D.length === 21 ? lm3D : lm2D;
    const wrist = pts[0];
    const middleMcp = pts[9];
    const palmLen = Math.max(dist3(wrist, middleMcp), 1e-4);

    // 4 main fingers: [mcp, pip, tip]
    const fingers = [
      [5, 6, 8],   // index
      [9, 10, 12], // middle
      [13, 14, 16], // ring
      [17, 18, 20], // pinky
    ];

    let totalExtension = 0;

    for (const [mcpIdx, pipIdx, tipIdx] of fingers) {
      const mcp = pts[mcpIdx];
      const pip = pts[pipIdx];
      const tip = pts[tipIdx];

      // Metric 1: Tip distance from wrist normalized by palm length
      // Closed fist ≈ 0.85..1.10; Relaxed open finger ≈ 1.58..2.05
      const tipToWrist = dist3(tip, wrist) / palmLen;
      const distScore = clamp((tipToWrist - 1.06) / 0.54, 0, 1);

      // Metric 2: Finger straightness via cosine similarity of (pip - mcp) and (tip - pip)
      const v1x = pip.x - mcp.x;
      const v1y = pip.y - mcp.y;
      const v1z = (pip.z || 0) - (mcp.z || 0);
      const v2x = tip.x - pip.x;
      const v2y = tip.y - pip.y;
      const v2z = (tip.z || 0) - (pip.z || 0);
      const len1 = Math.hypot(v1x, v1y, v1z) + 1e-5;
      const len2 = Math.hypot(v2x, v2y, v2z) + 1e-5;
      const cosAngle = (v1x * v2x + v1y * v2y + v1z * v2z) / (len1 * len2);
      // Curled finger has cosAngle < 0.15; comfortable open finger has cosAngle > 0.62
      const straightScore = clamp((cosAngle - 0.10) / 0.54, 0, 1);

      totalExtension += distScore * 0.56 + straightScore * 0.44;
    }

    // Thumb extension: tip(4) distance from pinky MCP(17) relative to palm length
    const thumbSpread = dist3(pts[4], pts[17]) / palmLen;
    const thumbScore = clamp((thumbSpread - 0.68) / 0.58, 0, 1);

    const raw = (totalExtension / 4) * 0.86 + thumbScore * 0.14;
    // Remap with generous top/bottom plateaus so relaxed open palm cleanly hits 1.0 with zero top lag
    return clamp((raw - 0.14) / 0.62, 0, 1);
  }

  /**
   * Process current video frame (throttled lightly on mobile to keep GPU cool & 60fps).
   */
  update(video, viewW, viewH, mirrored, nowMs) {
    if (!this.ready || !this.landmarker || !video || video.readyState < 2) {
      return this.state;
    }

    // Run inference at up to ~48Hz for snappy open-palm response
    if (nowMs - this.lastDetectMs < 20) {
      return this.state;
    }
    if (video.currentTime === this.lastVideoTime) {
      return this.state;
    }

    this.lastVideoTime = video.currentTime;
    this.lastDetectMs = nowMs;

    let result;
    try {
      result = this.landmarker.detectForVideo(video, nowMs);
    } catch {
      return this.state;
    }

    const hands = result?.landmarks;
    const worldHands = result?.worldLandmarks;

    if (!hands || hands.length === 0) {
      // Short grace hold (350ms) so fast motion blur doesn't flicker
      if (this.state.detected && nowMs - this.state.lastSeenAt > 420) {
        this.state.detected = false;
        this.state.gesture = "none";
        this.state.landmarks2D = null;
        this.state.velocityX *= 0.8;
        this.state.velocityY *= 0.8;
      }
      return this.state;
    }

    // Choose the largest / most prominent hand in view
    let bestIdx = 0;
    if (hands.length > 1) {
      let bestSize = -1;
      for (let i = 0; i < hands.length; i++) {
        const h = hands[i];
        const sz = Math.hypot(h[9].x - h[0].x, h[9].y - h[0].y);
        if (sz > bestSize) {
          bestSize = sz;
          bestIdx = i;
        }
      }
    }

    const lm = hands[bestIdx];
    const wlm = worldHands && worldHands[bestIdx] ? worldHands[bestIdx] : null;
    const vw = video.videoWidth || 1280;
    const vh = video.videoHeight || 720;

    // Reset filter cleanly after hand re-enters frame
    if (!this.state.detected) {
      this.resetFilters();
    }

    const tSec = nowMs * 0.001;
    const rawOpenness = this.computeOpenness(lm, wlm);
    const openness = this.filterOpenness.filter(rawOpenness, tSec);

    // Project key hand joints into viewport coordinates
    const pWrist = this.videoNormToScreen(lm[0].x, lm[0].y, vw, vh, viewW, viewH, mirrored);
    const pIndexMcp = this.videoNormToScreen(lm[5].x, lm[5].y, vw, vh, viewW, viewH, mirrored);
    const pMiddleMcp = this.videoNormToScreen(lm[9].x, lm[9].y, vw, vh, viewW, viewH, mirrored);
    const pRingMcp = this.videoNormToScreen(lm[13].x, lm[13].y, vw, vh, viewW, viewH, mirrored);
    const pPinkyMcp = this.videoNormToScreen(lm[17].x, lm[17].y, vw, vh, viewW, viewH, mirrored);

    // Apparent palm size normalized to min(viewW, viewH) so portrait & landscape stay consistent
    const minDim = Math.min(viewW, viewH);
    const palmLenPx = Math.hypot(
      (pMiddleMcp.x - pWrist.x) * viewW,
      (pMiddleMcp.y - pWrist.y) * viewH
    );
    const palmWidthPx = Math.hypot(
      (pPinkyMcp.x - pIndexMcp.x) * viewW,
      (pPinkyMcp.y - pIndexMcp.y) * viewH
    );
    const apparentHandNorm = Math.max(palmLenPx, palmWidthPx * 1.15) / Math.max(minDim, 1);

    // Map hand distance to natural AR tree scale
    // Comfortable arm length (~0.24 of screen min-dim) -> scale 1.0
    const rawScale = clamp(apparentHandNorm / 0.23, 0.52, 2.05);

    // Compute knuckle crest anchor (sits right on top of the fist or cradling palm!)
    const knuckleX = (pIndexMcp.x * 0.3 + pMiddleMcp.x * 0.45 + pRingMcp.x * 0.25);
    const knuckleY = (pIndexMcp.y * 0.3 + pMiddleMcp.y * 0.45 + pRingMcp.y * 0.25);

    // Offset slightly upward above the knuckles/palm so the tree/orb floats naturally above the hand
    const liftRatio = 0.22 * (1 - openness) + 0.14 * openness;
    const rawX = knuckleX;
    const rawY = knuckleY - (apparentHandNorm * minDim * liftRatio) / Math.max(viewH, 1);

    // Gentle wrist tilt (roll) clamped to subtle natural angles
    const dxKnuckle = (pPinkyMcp.x - pIndexMcp.x) * viewW;
    const dyKnuckle = (pPinkyMcp.y - pIndexMcp.y) * viewH;
    let rawRoll = Math.atan2(dyKnuckle, Math.abs(dxKnuckle) + 20) * 0.35;
    rawRoll = clamp(rawRoll, -0.28, 0.28);

    const smoothX = this.filterX.filter(rawX, tSec);
    const smoothY = this.filterY.filter(rawY, tSec);
    const smoothScale = this.filterScale.filter(rawScale, tSec);
    const smoothRoll = this.filterRoll.filter(rawRoll, tSec);

    this.state.velocityX = smoothX - this._prevX;
    this.state.velocityY = smoothY - this._prevY;
    this._prevX = smoothX;
    this._prevY = smoothY;

    this.state.detected = true;
    this.state.lastSeenAt = nowMs;
    this.state.screenX = smoothX;
    this.state.screenY = smoothY;
    this.state.scale = smoothScale;
    this.state.roll = smoothRoll;
    this.state.openness = openness;
    this.state.landmarks2D = lm.map((p) =>
      this.videoNormToScreen(p.x, p.y, vw, vh, viewW, viewH, mirrored)
    );

    if (openness < 0.30) {
      this.state.gesture = "fist";
    } else if (openness > 0.54) {
      this.state.gesture = "open";
    } else {
      this.state.gesture = "morphing";
    }

    return this.state;
  }

  dispose() {
    if (this.landmarker) {
      try {
        this.landmarker.close();
      } catch {
        // ignore
      }
      this.landmarker = null;
    }
    this.ready = false;
  }
}

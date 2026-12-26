/**
 * Main AR Christmas Tree application orchestrator.
 * Manages mobile camera passthrough (rear/front switching), MediaPipe hand tracking,
 * Three.js particle Christmas tree, optical screen-blend flares, touch demo mode,
 * pure filming mode, and 3-layer composite AR photo snapshot.
 */
import { loadThree } from "./loader.js?v=3";
import { HandTracker } from "./handTracker.js?v=3";
import { ChristmasTreeScene } from "./treeScene.js?v=3";
import { OpticalFxLayer } from "./opticalFx.js?v=3";
import { MagicAudio } from "./audioFx.js?v=3";

const dom = {
  video: document.getElementById("camera-video"),
  demoBackdrop: document.getElementById("demo-backdrop"),
  webglCanvas: document.getElementById("webgl-canvas"),
  bloomCanvas: document.getElementById("bloom-canvas"),
  startScreen: document.getElementById("start-screen"),
  loadingProgress: document.getElementById("loading-progress"),
  loadingText: document.getElementById("loading-text"),
  errorBox: document.getElementById("error-box"),
  btnStartAr: document.getElementById("btn-start-ar"),
  btnStartDemo: document.getElementById("btn-start-demo"),
  hudTop: document.getElementById("hud-top"),
  hudBottom: document.getElementById("hud-bottom"),
  gestureDot: document.getElementById("gesture-dot"),
  gestureText: document.getElementById("gesture-text"),
  hintBanner: document.getElementById("hint-banner"),
  touchControls: document.getElementById("touch-controls"),
  btnHoldOrb: document.getElementById("btn-hold-orb"),
  btnCameraFlip: document.getElementById("btn-camera-flip"),
  btnTheme: document.getElementById("btn-theme"),
  btnSnapshot: document.getElementById("btn-snapshot"),
  btnSound: document.getElementById("btn-sound"),
  btnTouchMode: document.getElementById("btn-touch-mode"),
  btnClean: document.getElementById("btn-clean"),
  toast: document.getElementById("toast"),
  shutterFlash: document.getElementById("shutter-flash"),
};

const app = {
  THREE: null,
  treeScene: null,
  opticalFx: null,
  handTracker: new HandTracker(),
  audio: new MagicAudio(),

  running: false,
  cameraActive: false,
  facingMode: "environment", // Default rear camera for VR/MR passthrough on phones!
  mirrored: false,
  stream: null,

  // Touch / Mouse Demo fallback state
  touchMode: false,
  touchPressed: false,
  touchX: 0.5,
  touchY: 0.68,
  touchPrevX: 0.5,
  touchOpenness: 1.0, // Starts blooming in demo mode; hold press = Fist Orb!

  // Gesture transition tracking (triggers explosion burst & audio chime)
  prevGestureZone: "none", // "none" | "fist" | "open"
  lastFrameMs: 0,
  startMs: 0,
  cleanMode: false,
  toastTimer: null,
};

function setLoading(visible, text = "") {
  dom.loadingProgress.classList.toggle("hidden", !visible);
  if (text) dom.loadingText.textContent = text;
}

function showError(msg) {
  dom.errorBox.textContent = msg;
  dom.errorBox.classList.remove("hidden");
}

function clearError() {
  dom.errorBox.classList.add("hidden");
  dom.errorBox.textContent = "";
}

function showToast(msg, duration = 2000) {
  dom.toast.textContent = msg;
  dom.toast.classList.remove("hidden");
  clearTimeout(app.toastTimer);
  app.toastTimer = setTimeout(() => {
    dom.toast.classList.add("hidden");
  }, duration);
}

function updateGestureBadge(zone, detailText) {
  dom.gestureDot.classList.remove("orb", "tree");
  if (zone === "fist") {
    dom.gestureDot.classList.add("orb");
    dom.gestureText.textContent = detailText || "✊ 星核凝聚 · 准备绽放";
  } else if (zone === "open") {
    dom.gestureDot.classList.add("tree");
    dom.gestureText.textContent = detailText || "🖐️ 掌心绽放 · 3D 圣诞树";
  } else {
    dom.gestureText.textContent = detailText || "✨ 请将手掌伸入画面";
  }
}

async function ensureEngines(needHandTracker) {
  if (!app.THREE) {
    app.THREE = await loadThree((msg) => setLoading(true, msg));
  }
  if (!app.treeScene) {
    setLoading(true, "正在构建 3D 粒子圣诞树...");
    app.treeScene = new ChristmasTreeScene(app.THREE, dom.webglCanvas);
    app.opticalFx = new OpticalFxLayer(dom.bloomCanvas);
  }
  if (needHandTracker && !app.handTracker.ready) {
    await app.handTracker.init((msg) => setLoading(true, msg));
  }
}

function stopCameraStream() {
  if (app.stream) {
    for (const track of app.stream.getTracks()) {
      track.stop();
    }
    app.stream = null;
  }
  dom.video.srcObject = null;
  app.cameraActive = false;
}

async function startCamera(facingMode) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    const isSecure = window.isSecureContext;
    if (!isSecure) {
      throw new Error(
        "当前网页不是 HTTPS 安全连接，手机浏览器已拦截摄像头权限。请使用 start_mobile_ar.py 启动本地 HTTPS，或部署到 Vercel / GitHub Pages，也可以点击下方「无摄像头触控模式」体验。"
      );
    }
    throw new Error("当前浏览器不支持摄像头 API，请使用 iOS Safari 或 Chrome 打开。");
  }

  stopCameraStream();

  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const preferredConstraints = {
    audio: false,
    video: {
      facingMode: { ideal: facingMode },
      width: { ideal: isMobile ? 1280 : 1280 },
      height: { ideal: isMobile ? 720 : 720 },
      frameRate: { ideal: 30, max: 60 },
    },
  };

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia(preferredConstraints);
  } catch {
    // Fallback to any available webcam (e.g. desktop without rear camera)
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
  }

  app.stream = stream;
  dom.video.srcObject = stream;

  // Detect actual camera facing mode to decide mirroring
  const track = stream.getVideoTracks()[0];
  const settings = track?.getSettings ? track.getSettings() : {};
  const actualFacing = settings.facingMode || (isMobile ? facingMode : "user");
  app.facingMode = actualFacing === "environment" ? "environment" : "user";
  app.mirrored = app.facingMode === "user";

  dom.video.classList.toggle("mirrored", app.mirrored);
  dom.video.classList.remove("hidden");
  dom.demoBackdrop.classList.add("hidden");

  await dom.video.play();
  app.cameraActive = true;
}

function enterExperienceUI() {
  dom.startScreen.classList.add("hidden");
  dom.hudTop.classList.remove("hidden");
  dom.hudBottom.classList.remove("hidden");

  dom.touchControls.classList.toggle("hidden", !app.touchMode);
  dom.hintBanner.classList.toggle("hidden", app.touchMode);
  dom.btnTouchMode.classList.toggle("active", app.touchMode);
  dom.btnCameraFlip.classList.toggle("hidden", !app.cameraActive);

  if (!app.running) {
    app.running = true;
    app.startMs = performance.now();
    app.lastFrameMs = app.startMs;
    requestAnimationFrame(renderLoop);
  }
}

async function handleStartAR() {
  clearError();
  app.audio.unlock();
  dom.btnStartAr.disabled = true;
  dom.btnStartDemo.disabled = true;

  try {
    setLoading(true, "正在请求实景摄像头权限...");
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    await startCamera(isMobile ? "environment" : "user");

    await ensureEngines(true);

    app.touchMode = false;
    setLoading(false);
    enterExperienceUI();
    showToast(app.facingMode === "environment" ? "后置 AR 透视已开启 · 伸出手掌试试" : "前置 AR 模式已开启 · 伸出手掌试试", 2800);
  } catch (err) {
    console.error(err);
    stopCameraStream();
    setLoading(false);
    showError(err?.message || "启动摄像头或手势模型失败，请检查权限与网络，或先使用触控体验模式。");
  } finally {
    dom.btnStartAr.disabled = false;
    dom.btnStartDemo.disabled = false;
  }
}

async function handleStartDemo() {
  clearError();
  app.audio.unlock();
  dom.btnStartAr.disabled = true;
  dom.btnStartDemo.disabled = true;

  try {
    await ensureEngines(false);
    stopCameraStream();
    dom.video.classList.add("hidden");
    dom.demoBackdrop.classList.remove("hidden");

    app.touchMode = true;
    app.touchOpenness = 1.0;
    app.touchX = 0.5;
    app.touchY = 0.72;
    setLoading(false);
    enterExperienceUI();

    // Trigger an immediate magical welcome bloom!
    app.treeScene.morph = 0.05;
    app.treeScene.visibility = 0.85;
    setTimeout(() => {
      app.treeScene.triggerBloomBurst(240);
      app.opticalFx.triggerBloomStreaks(window.innerWidth * 0.5, window.innerHeight * 0.52, 64);
      app.audio.playBloomChime();
    }, 100);

    showToast("触控模式：拖动移动圣诞树，按住按钮凝聚星核", 3000);
  } catch (err) {
    console.error(err);
    setLoading(false);
    showError(err?.message || "3D 粒子引擎加载失败，请检查网络。");
  } finally {
    dom.btnStartAr.disabled = false;
    dom.btnStartDemo.disabled = false;
  }
}

async function handleFlipCamera() {
  if (!app.cameraActive) return;
  const nextFacing = app.facingMode === "environment" ? "user" : "environment";
  showToast(nextFacing === "environment" ? "正在切换到后置实景摄像头..." : "正在切换到前置摄像头...", 1600);
  try {
    await startCamera(nextFacing);
    app.handTracker.resetFilters();
    showToast(app.facingMode === "environment" ? "已切换：后置 AR 透视" : "已切换：前置自拍 AR", 1800);
  } catch {
    showToast("当前设备不支持切换摄像头", 2000);
  }
}

function handleCycleTheme() {
  if (!app.treeScene) return;
  const theme = app.treeScene.cycleTheme();
  app.treeScene.triggerBloomBurst(90);
  showToast(`已切换配色：${theme.name}`, 1800);
}

function handleToggleSound() {
  const next = !app.audio.enabled;
  app.audio.setEnabled(next);
  dom.btnSound.classList.toggle("active", next);
  dom.btnSound.querySelector(".icon-sound-on").classList.toggle("hidden", !next);
  dom.btnSound.querySelector(".icon-sound-off").classList.toggle("hidden", next);
  showToast(next ? "魔法音效已开启" : "魔法音效已静音", 1400);
}

function handleToggleTouchMode() {
  if (!app.cameraActive && app.touchMode) {
    showToast("当前未开启摄像头，保持触控体验模式", 1800);
    return;
  }
  app.touchMode = !app.touchMode;
  dom.touchControls.classList.toggle("hidden", !app.touchMode);
  dom.hintBanner.classList.toggle("hidden", app.touchMode);
  dom.btnTouchMode.classList.toggle("active", app.touchMode);
  if (app.touchMode) {
    app.touchOpenness = 1.0;
    app.touchX = 0.5;
    app.touchY = 0.72;
    showToast("已切换：触控交互模式", 1800);
  } else {
    showToast("已切换：AI 手势追踪模式", 1800);
  }
}

function handleToggleCleanMode() {
  app.cleanMode = !app.cleanMode;
  document.body.classList.toggle("clean-mode", app.cleanMode);
  if (app.cleanMode) {
    showToast("纯净录屏模式 · 轻点屏幕任意处恢复控制栏", 2200);
  }
}

/**
 * Composites live camera video (with cover crop & mirroring) + Three.js WebGL canvas
 * + Screen-blend optical flare canvas into a single crisp PNG snapshot!
 */
function handleSnapshot() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const out = document.createElement("canvas");
  out.width = Math.round(w * dpr);
  out.height = Math.round(h * dpr);
  const ctx = out.getContext("2d");

  // 1. Background (live camera video or dark demo gradient)
  if (app.cameraActive && dom.video.readyState >= 2) {
    const vw = dom.video.videoWidth;
    const vh = dom.video.videoHeight;
    const videoAspect = vw / Math.max(vh, 1);
    const viewAspect = w / Math.max(h, 1);

    let sx = 0, sy = 0, sw = vw, sh = vh;
    if (videoAspect > viewAspect) {
      sw = vh * viewAspect;
      sx = (vw - sw) * 0.5;
    } else {
      sh = vw / viewAspect;
      sy = (vh - sh) * 0.5;
    }

    ctx.save();
    if (app.mirrored) {
      ctx.translate(out.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(dom.video, sx, sy, sw, sh, 0, 0, out.width, out.height);
    ctx.restore();
  } else {
    const grad = ctx.createRadialGradient(
      out.width * 0.5,
      out.height * 0.42,
      10,
      out.width * 0.5,
      out.height * 0.5,
      out.height * 0.85
    );
    grad.addColorStop(0, "#14223c");
    grad.addColorStop(0.6, "#080d1a");
    grad.addColorStop(1, "#04060c");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, out.width, out.height);
  }

  // 2. Three.js 3D Particle Christmas Tree layer
  ctx.drawImage(dom.webglCanvas, 0, 0, out.width, out.height);

  // 3. Screen-blend optical flares, bokeh & shooting streaks layer
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.drawImage(dom.bloomCanvas, 0, 0, out.width, out.height);
  ctx.restore();

  // Trigger camera shutter flash
  dom.shutterFlash.classList.add("flash");
  requestAnimationFrame(() => {
    requestAnimationFrame(() => dom.shutterFlash.classList.remove("flash"));
  });

  // Save PNG
  out.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    a.href = url;
    a.download = `ar-christmas-tree-${stamp}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast("AR 圣诞树照片已保存", 2000);
  }, "image/png");
}

function getActiveHandInput(nowMs) {
  if (app.touchMode) {
    const vx = app.touchX - app.touchPrevX;
    app.touchPrevX = app.touchX;
    return {
      active: true,
      screenX: app.touchX,
      screenY: app.touchY,
      scale: 1.05,
      roll: Math.max(-0.22, Math.min(0.22, vx * 3.5)),
      openness: app.touchPressed ? 0.0 : 1.0,
      velocityX: vx,
      gesture: app.touchPressed ? "fist" : "open",
    };
  }

  const h = app.handTracker.update(
    dom.video,
    window.innerWidth,
    window.innerHeight,
    app.mirrored,
    nowMs
  );

  return {
    active: h.detected,
    screenX: h.screenX,
    screenY: h.screenY,
    scale: h.scale,
    roll: h.roll,
    openness: h.openness,
    velocityX: h.velocityX,
    gesture: h.gesture,
  };
}

function renderLoop(nowMs) {
  if (!app.running) return;
  requestAnimationFrame(renderLoop);

  const dt = Math.min((nowMs - app.lastFrameMs) * 0.001, 0.05);
  app.lastFrameMs = nowMs;
  const elapsedSec = (nowMs - app.startMs) * 0.001;

  const input = getActiveHandInput(nowMs);

  // Update 3D particle scene & retrieve projected 2D anchor points
  const anchors = app.treeScene.update(dt, elapsedSec, input);

  // Detect decisive gesture state transitions for explosive burst & sound chime!
  const currentZone = !input.active
    ? "none"
    : input.openness > 0.52
      ? "open"
      : input.openness < 0.30
        ? "fist"
        : app.prevGestureZone;

  if (currentZone !== app.prevGestureZone) {
    if (currentZone === "open" && (app.prevGestureZone === "fist" || app.prevGestureZone === "none")) {
      app.treeScene.triggerBloomBurst(240);
      app.opticalFx.triggerBloomStreaks(anchors.mid.x, anchors.mid.y, 68);
      app.audio.playBloomChime();
      updateGestureBadge("open", app.touchMode ? "🖐️ 触控模式 · 圣诞树已绽放" : "🖐️ 张掌绽放 · 3D 圣诞树");
    } else if (currentZone === "fist") {
      app.audio.playOrbCondense();
      updateGestureBadge("fist", app.touchMode ? "✊ 正在凝聚金色星核..." : "✊ 握拳凝聚 · 金色能量球");
    } else if (currentZone === "none") {
      updateGestureBadge("none", "✨ 请将手掌伸入镜头前");
    }
    app.prevGestureZone = currentZone;
  }

  // Render optical screen-blend flares, bokeh & shooting streaks
  app.opticalFx.update(dt, elapsedSec, anchors);
}

// --- Event Listeners ---

dom.btnStartAr.addEventListener("click", handleStartAR);
dom.btnStartDemo.addEventListener("click", handleStartDemo);
dom.btnCameraFlip.addEventListener("click", handleFlipCamera);
dom.btnTheme.addEventListener("click", handleCycleTheme);
dom.btnSnapshot.addEventListener("click", handleSnapshot);
dom.btnSound.addEventListener("click", handleToggleSound);
dom.btnTouchMode.addEventListener("click", handleToggleTouchMode);
dom.btnClean.addEventListener("click", handleToggleCleanMode);

// Tap anywhere to exit pure filming mode
window.addEventListener("pointerdown", (e) => {
  if (app.cleanMode) {
    app.cleanMode = false;
    document.body.classList.remove("clean-mode");
    return;
  }

  if (app.touchMode && !e.target.closest("button")) {
    app.touchX = Math.max(0.12, Math.min(0.88, e.clientX / window.innerWidth));
    app.touchY = Math.max(0.32, Math.min(0.88, e.clientY / window.innerHeight));
  }
});

window.addEventListener("pointermove", (e) => {
  if (!app.touchMode || e.buttons === 0 && e.pointerType === "mouse") return;
  if (e.target.closest(".hud-top")) return;
  app.touchX = Math.max(0.12, Math.min(0.88, e.clientX / window.innerWidth));
  app.touchY = Math.max(0.32, Math.min(0.88, e.clientY / window.innerHeight));
});

// Hold-to-fist button in Touch Demo mode
const startHoldOrb = (e) => {
  e.preventDefault();
  app.audio.unlock();
  app.touchPressed = true;
  dom.btnHoldOrb.classList.add("pressed");
};
const endHoldOrb = () => {
  if (!app.touchPressed) return;
  app.touchPressed = false;
  dom.btnHoldOrb.classList.remove("pressed");
};
dom.btnHoldOrb.addEventListener("pointerdown", startHoldOrb);
window.addEventListener("pointerup", endHoldOrb);
window.addEventListener("pointercancel", endHoldOrb);

// Keyboard shortcuts for desktop testing (Space = hold fist, T = theme, C = clean mode)
window.addEventListener("keydown", (e) => {
  if (e.code === "Space" && app.touchMode) {
    e.preventDefault();
    app.touchPressed = true;
    dom.btnHoldOrb.classList.add("pressed");
  } else if (e.key === "t" || e.key === "T") {
    handleCycleTheme();
  } else if (e.key === "c" || e.key === "C") {
    handleToggleCleanMode();
  }
});
window.addEventListener("keyup", (e) => {
  if (e.code === "Space" && app.touchMode) {
    app.touchPressed = false;
    dom.btnHoldOrb.classList.remove("pressed");
  }
});

// Responsive resize & orientation change
const handleResize = () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  app.treeScene?.resize(w, h);
  app.opticalFx?.resize(w, h);
};
window.addEventListener("resize", handleResize);
window.addEventListener("orientationchange", () => setTimeout(handleResize, 180));

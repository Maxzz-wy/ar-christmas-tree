/**
 * Local-first + multi-CDN dynamic ES module & asset loader.
 * Ensures smooth loading on both offline/LAN setups (with ./vendor)
 * and direct CDN deployments (mainland China mirrors + global CDNs).
 */

const resolveLocal = (relPath) => new URL(relPath, import.meta.url).href;

const THREE_SOURCES = [
  resolveLocal("../vendor/three/three.module.min.js"),
  "https://cdn.jsdmirror.com/npm/three@0.170.0/build/three.module.min.js",
  "https://fastly.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js",
  "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js",
  "https://unpkg.com/three@0.170.0/build/three.module.min.js",
];

const MEDIAPIPE_BUNDLE_SOURCES = [
  {
    bundle: resolveLocal("../vendor/mediapipe/vision_bundle.mjs"),
    wasm: resolveLocal("../vendor/mediapipe/wasm"),
    label: "本地缓存",
  },
  {
    bundle: "https://cdn.jsdmirror.com/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs",
    wasm: "https://cdn.jsdmirror.com/npm/@mediapipe/tasks-vision@0.10.18/wasm",
    label: "JSDMirror",
  },
  {
    bundle: "https://fastly.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs",
    wasm: "https://fastly.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm",
    label: "Fastly jsDelivr",
  },
  {
    bundle: "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs",
    wasm: "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm",
    label: "jsDelivr",
  },
  {
    bundle: "https://unpkg.com/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs",
    wasm: "https://unpkg.com/@mediapipe/tasks-vision@0.10.18/wasm",
    label: "unpkg",
  },
];

export const HAND_MODEL_SOURCES = [
  resolveLocal("../vendor/mediapipe/hand_landmarker.task"),
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
];

async function probeUrl(url, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: "HEAD", signal: controller.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function loadThree(onStatus) {
  let lastErr = null;
  for (let i = 0; i < THREE_SOURCES.length; i++) {
    const url = THREE_SOURCES[i];
    try {
      if (i === 0) {
        const exists = await probeUrl(url, 1200);
        if (!exists) continue;
      }
      onStatus?.(i === 0 ? "正在加载本地 Three.js..." : "正在加载 3D 渲染引擎...");
      const mod = await import(/* @vite-ignore */ url);
      if (mod && mod.WebGLRenderer) return mod;
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`Three.js 加载失败，请检查网络连接或运行 download_vendor.py 缓存本地依赖。(${lastErr?.message || ""})`);
}

export async function loadMediaPipe(onStatus) {
  let lastErr = null;
  for (let i = 0; i < MEDIAPIPE_BUNDLE_SOURCES.length; i++) {
    const src = MEDIAPIPE_BUNDLE_SOURCES[i];
    try {
      if (i === 0) {
        const exists = await probeUrl(src.bundle, 1200);
        if (!exists) continue;
      }
      onStatus?.(`正在加载手势识别引擎 (${src.label})...`);
      const mod = await import(/* @vite-ignore */ src.bundle);
      if (mod && mod.FilesetResolver && mod.HandLandmarker) {
        return {
          FilesetResolver: mod.FilesetResolver,
          HandLandmarker: mod.HandLandmarker,
          wasmPath: src.wasm,
        };
      }
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`MediaPipe 手势引擎加载失败 (${lastErr?.message || "network error"})`);
}

export async function resolveHandModelUrl(onStatus) {
  // Check local model first
  if (await probeUrl(HAND_MODEL_SOURCES[0], 1200)) {
    onStatus?.("正在加载本地手势模型...");
    return HAND_MODEL_SOURCES[0];
  }
  onStatus?.("正在加载在线手势模型...");
  return HAND_MODEL_SOURCES[1];
}

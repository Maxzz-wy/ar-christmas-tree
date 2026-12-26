#!/usr/bin/env python3
"""
Optional helper script: downloads Three.js, MediaPipe Tasks Vision WASM,
and hand_landmarker.task into ./vendor/ so mobile phones on your local Wi-Fi
(or static deployments) load instantaneously with zero external CDN latency.
"""

import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VENDOR = ROOT / "vendor"

FILES = [
    (
        VENDOR / "three" / "three.module.min.js",
        [
            "https://cdn.jsdmirror.com/npm/three@0.170.0/build/three.module.min.js",
            "https://fastly.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js",
            "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js",
        ],
    ),
    (
        VENDOR / "mediapipe" / "vision_bundle.mjs",
        [
            "https://cdn.jsdmirror.com/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs",
            "https://fastly.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs",
            "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs",
        ],
    ),
    (
        VENDOR / "mediapipe" / "wasm" / "vision_wasm_internal.js",
        [
            "https://cdn.jsdmirror.com/npm/@mediapipe/tasks-vision@0.10.18/wasm/vision_wasm_internal.js",
            "https://fastly.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm/vision_wasm_internal.js",
            "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm/vision_wasm_internal.js",
        ],
    ),
    (
        VENDOR / "mediapipe" / "wasm" / "vision_wasm_internal.wasm",
        [
            "https://cdn.jsdmirror.com/npm/@mediapipe/tasks-vision@0.10.18/wasm/vision_wasm_internal.wasm",
            "https://fastly.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm/vision_wasm_internal.wasm",
            "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm/vision_wasm_internal.wasm",
        ],
    ),
    (
        VENDOR / "mediapipe" / "wasm" / "vision_wasm_nosimd_internal.js",
        [
            "https://cdn.jsdmirror.com/npm/@mediapipe/tasks-vision@0.10.18/wasm/vision_wasm_nosimd_internal.js",
            "https://fastly.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm/vision_wasm_nosimd_internal.js",
            "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm/vision_wasm_nosimd_internal.js",
        ],
    ),
    (
        VENDOR / "mediapipe" / "wasm" / "vision_wasm_nosimd_internal.wasm",
        [
            "https://cdn.jsdmirror.com/npm/@mediapipe/tasks-vision@0.10.18/wasm/vision_wasm_nosimd_internal.wasm",
            "https://fastly.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm/vision_wasm_nosimd_internal.wasm",
            "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm/vision_wasm_nosimd_internal.wasm",
        ],
    ),
    (
        VENDOR / "mediapipe" / "hand_landmarker.task",
        [
            "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
        ],
    ),
]


def download_one(dest: Path, urls: list[str]) -> bool:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 1024:
        print(f"[跳过] 已存在: {dest.relative_to(ROOT)} ({dest.stat().st_size // 1024} KB)")
        return True

    headers = {"User-Agent": "Mozilla/5.0 (AR-Christmas-Tree-Downloader)"}
    for url in urls:
        print(f"[下载] {dest.name} <- {url}")
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = resp.read()
            if len(data) < 1024:
                raise RuntimeError("downloaded file unexpectedly small")
            dest.write_bytes(data)
            print(f"[完成] {dest.relative_to(ROOT)} ({len(data) // 1024} KB)")
            return True
        except Exception as exc:
            print(f"[重试] 失败: {exc}")
    return False


def main():
    ok = True
    for dest, urls in FILES:
        if not download_one(dest, urls):
            print(f"[警告] 未能下载 {dest.name}，网页运行时将自动尝试在线 CDN。")
            ok = False

    if ok:
        print("\n所有本地离线依赖已准备就绪！现在运行 python start_mobile_ar.py 即可在手机局域网秒开。")
    else:
        print("\n部分文件下载失败（如果是 hand_landmarker.task，可能需要开启代理后重试）。")
        sys.exit(1)


if __name__ == "__main__":
    main()

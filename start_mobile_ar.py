#!/usr/bin/env python3
"""
Local HTTPS server for testing WebAR Hand-Tracked Christmas Tree on mobile phones over Wi-Fi.
Mobile browsers (iOS Safari / Android Chrome) strictly require HTTPS for camera access on LAN IPs.
"""

import argparse
import http.server
import ipaddress
import os
import re
import shutil
import socket
import ssl
import subprocess
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent
CERT_DIR = ROOT_DIR / ".certs"

VIRTUAL_ADAPTER_KEYWORDS = (
    "vpn",
    "tun",
    "tap",
    "clash",
    "mihomo",
    "wintun",
    "sing-box",
    "wireguard",
    "tailscale",
    "zerotier",
    "vethernet",
    "wsl",
    "hyper-v",
    "vmware",
    "virtualbox",
    "docker",
    "bluetooth",
    "loopback",
)


def _is_usable_lan_ip(ip_str: str) -> bool:
    try:
        ip = ipaddress.IPv4Address(ip_str)
    except ValueError:
        return False
    # Exclude loopback, link-local, VPN TUN fake-IP (198.18.0.0/15), and CGNAT (100.64.0.0/10)
    if ip.is_loopback or ip.is_link_local or ip.is_multicast:
        return False
    if ip in ipaddress.IPv4Network("198.18.0.0/15"):
        return False
    if ip in ipaddress.IPv4Network("100.64.0.0/10"):
        return False
    return ip.is_private


def get_lan_ips() -> list[str]:
    """
    Detect real LAN IPv4 addresses, skipping VPN TUN adapters (e.g. 198.18.0.1)
    and virtual interfaces (VMware / WSL / Docker).
    """
    preferred: list[str] = []
    secondary: list[str] = []

    if os.name == "nt":
        try:
            out = subprocess.check_output(["ipconfig"], text=True, errors="ignore")
            current_adapter = ""
            for raw_line in out.splitlines():
                line = raw_line.strip()
                if not raw_line.startswith(" ") and line.endswith(":"):
                    current_adapter = line.lower()
                    continue
                if "ipv4" in line.lower():
                    m = re.search(r"(\d+\.\d+\.\d+\.\d+)", line)
                    if not m:
                        continue
                    ip = m.group(1)
                    if not _is_usable_lan_ip(ip):
                        continue
                    is_virtual = any(k in current_adapter for k in VIRTUAL_ADAPTER_KEYWORDS)
                    is_wifi_or_lan = any(k in current_adapter for k in ("wlan", "wi-fi", "wifi", "无线", "以太网", "ethernet"))
                    if not is_virtual and is_wifi_or_lan and ip.startswith("192.168."):
                        if ip not in preferred:
                            preferred.insert(0, ip)
                    elif not is_virtual:
                        if ip not in preferred:
                            preferred.append(ip)
                    else:
                        if ip not in secondary:
                            secondary.append(ip)
        except Exception:
            pass

    # Cross-platform fallback via hostname lookup + UDP route trick
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if _is_usable_lan_ip(ip) and ip not in preferred and ip not in secondary:
                preferred.append(ip)
    except Exception:
        pass

    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            ip = s.getsockname()[0]
            if _is_usable_lan_ip(ip) and ip not in preferred and ip not in secondary:
                preferred.append(ip)
    except Exception:
        pass

    result = preferred + secondary
    return result or ["127.0.0.1"]


def get_lan_ip() -> str:
    return get_lan_ips()[0]


def find_openssl() -> str | None:
    found = shutil.which("openssl")
    if found:
        return found
    candidates = [
        r"C:\Program Files\Git\usr\bin\openssl.exe",
        r"C:\Program Files (x86)\Git\usr\bin\openssl.exe",
        r"C:\Program Files\OpenSSL-Win64\bin\openssl.exe",
    ]
    for path in candidates:
        if os.path.isfile(path):
            return path
    return None


def ensure_self_signed_cert(lan_ips: list[str]) -> tuple[Path, Path]:
    CERT_DIR.mkdir(exist_ok=True)
    primary = lan_ips[0]
    cert_file = CERT_DIR / f"cert-{primary}.pem"
    key_file = CERT_DIR / f"key-{primary}.pem"

    if cert_file.exists() and key_file.exists():
        return cert_file, key_file

    openssl = find_openssl()
    if not openssl:
        print("\n[错误] 未找到 OpenSSL，无法自动生成本地 HTTPS 证书。")
        print("解决方法：安装 Git for Windows（自带 OpenSSL），或直接将本文件夹部署到 Vercel / GitHub Pages。\n")
        sys.exit(1)

    san_lines = ["DNS.1 = localhost", "IP.1 = 127.0.0.1"]
    idx = 2
    for ip in lan_ips:
        if ip != "127.0.0.1":
            san_lines.append(f"IP.{idx} = {ip}")
            idx += 1

    conf_file = CERT_DIR / f"openssl-{primary}.cnf"
    conf_file.write_text(
        f"""[req]
default_bits = 2048
prompt = no
default_md = sha256
x509_extensions = v3_req
distinguished_name = dn

[dn]
CN = AR Christmas Tree Local

[v3_req]
subjectAltName = @alt_names

[alt_names]
{chr(10).join(san_lines)}
""",
        encoding="utf-8",
    )

    cmd = [
        openssl,
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-keyout",
        str(key_file),
        "-out",
        str(cert_file),
        "-days",
        "365",
        "-config",
        str(conf_file),
    ]
    print(f"[HTTPS] 正在为 {', '.join(lan_ips)} 生成本地自签名证书...")
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        print("[错误] 证书生成失败:", res.stderr)
        sys.exit(1)

    return cert_file, key_file


class ARStaticHandler(http.server.SimpleHTTPRequestHandler):
    """Static handler with strict ES Module & WASM MIME types (fixes Windows Registry quirks)."""

    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".html": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".wasm": "application/wasm",
        ".task": "application/octet-stream",
        ".svg": "image/svg+xml",
        ".png": "image/png",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT_DIR), **kwargs)

    def end_headers(self):
        # Allow fast refresh during development while keeping static assets smooth
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


def main():
    parser = argparse.ArgumentParser(description="启动手机 WebAR 圣诞树本地 HTTPS 服务器")
    parser.add_argument("--port", type=int, default=8443, help="HTTPS 端口（默认 8443）")
    parser.add_argument("--http", action="store_true", help="使用 HTTP（仅限本机 localhost 调试，手机局域网无法调用摄像头）")
    args = parser.parse_args()

    lan_ips = get_lan_ips()
    lan_ip = lan_ips[0]
    server = http.server.ThreadingHTTPServer(("0.0.0.0", args.port), ARStaticHandler)

    protocol = "http"
    if not args.http:
        cert_file, key_file = ensure_self_signed_cert(lan_ips)
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(certfile=str(cert_file), keyfile=str(key_file))
        server.socket = ctx.wrap_socket(server.socket, server_side=True)
        protocol = "https"

    vendor_ready = (ROOT_DIR / "vendor" / "mediapipe" / "hand_landmarker.task").exists()

    print("=" * 64)
    print("  AR 掌心魔法圣诞树 · 本地服务已启动")
    print("=" * 64)
    print(f"  电脑本机打开:    {protocol}://localhost:{args.port}")
    print(f"  手机同Wi-Fi打开: {protocol}://{lan_ip}:{args.port}")
    for extra_ip in lan_ips[1:]:
        print(f"  备用局域网地址:  {protocol}://{extra_ip}:{args.port}")
    print("-" * 64)
    if protocol == "https":
        print("  [手机首次访问提示]")
        print("  1. 确保手机与电脑连接同一个 Wi-Fi（如果开了 VPN，请确认开启“允许局域网”或临时关闭手机端 VPN）。")
        print("  2. 用手机自带 Safari (iPhone) 或 Chrome (Android) 打开上面的 https:// 地址（不要用微信内置浏览器）。")
        print("  3. 看到“此连接非私人连接 / 不安全”提示时：")
        print("     - iPhone Safari：点「显示详细信息」->「访问此网站」")
        print("     - Android Chrome：点「高级」->「继续前往」")
        print("  4. 如果手机一直转圈打不开：请检查 Windows 防火墙是否放行了 Python / 8443 端口。")
        print("  5. 允许浏览器访问摄像头，即可体验掌心 AR 圣诞树！")
    if not vendor_ready:
        print("-" * 64)
        print("  [可选离线加速] 如手机加载手势模型较慢，可先运行：")
        print("    python download_vendor.py")
        print("  将 Three.js 与 MediaPipe 模型提前缓存到本机，实现局域网秒开。")
    print("=" * 64)
    print("  按 Ctrl+C 停止服务\n")

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n服务已停止。")
        server.server_close()


if __name__ == "__main__":
    main()

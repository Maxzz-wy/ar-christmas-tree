@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在启动 AR 掌心魔法圣诞树 本地 HTTPS 服务...
python start_mobile_ar.py
pause

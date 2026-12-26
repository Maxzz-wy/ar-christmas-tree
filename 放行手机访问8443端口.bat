@echo off
chcp 65001 >nul
echo 正在请求管理员权限，为局域网手机访问放行 TCP 8443 端口...
powershell -NoProfile -Command "Start-Process netsh -Verb RunAs -Wait -ArgumentList 'advfirewall firewall add rule name=\"AR Christmas Tree HTTPS 8443\" dir=in action=allow protocol=TCP localport=8443 profile=any'"
echo.
echo 已完成放行！如果不想保留规则，随时可运行：
echo   netsh advfirewall firewall delete rule name="AR Christmas Tree HTTPS 8443"
pause

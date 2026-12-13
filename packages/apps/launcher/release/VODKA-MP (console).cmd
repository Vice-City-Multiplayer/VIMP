@echo off
cd /d "%~dp0"
set VMP_DESKTOP=1
set LOG_LEVEL=info
"%~dp0node\node.exe" "%~dp0app\dist\server.js"
pause

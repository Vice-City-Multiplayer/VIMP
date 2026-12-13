@echo off
rem Dedicated VODKA-MP server (no game needed). Settings in server.json.
cd /d "%~dp0"
if not exist server.json copy server.example.json server.json >nul
"%~dp0node\node.exe" "%~dp0app\src\server.js" --config server.json
pause

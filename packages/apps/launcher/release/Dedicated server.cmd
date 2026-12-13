@echo off
cd /d "%~dp0"
if not exist server.json copy server.example.json server.json >nul
set SERVER_SETTINGS=server.json
"%~dp0node\node.exe" "%~dp0server\server.js"
pause

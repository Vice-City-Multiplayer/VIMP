@echo off
rem VODKA-MP launcher with a console (to see errors).
cd /d "%~dp0"
"%~dp0node\node.exe" "%~dp0app\src\launcher\main.js"
pause

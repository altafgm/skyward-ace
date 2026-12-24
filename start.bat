@echo off
cd /d "%~dp0"
if "%PORT%"=="" set PORT=8765

echo ========================================
echo   Skyward Ace - Launcher
echo ========================================

where node >nul 2>nul
if %ERRORLEVEL%==0 (
  for /f "delims=" %%v in ('node -v') do echo Node.js found: %%v
  echo Starting HTTP + WebSocket multiplayer server on port %PORT%...
  echo Press Ctrl+C to stop.
  echo.
  node server.js
  goto :eof
)

echo ERROR: Node.js is not installed or not in PATH.
echo Download Node.js from https://nodejs.org/
pause

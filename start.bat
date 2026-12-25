@echo off
title Chatpat
cd /d "%~dp0"
where npm >nul 2>nul || (echo Node.js is missing. Install it from https://nodejs.org and try again. & pause & exit /b 1)
if not exist node_modules\next (
  echo First run: installing packages. This takes a minute or two.
  call npm install || (echo Install failed. Copy the error above to Claude. & pause & exit /b 1)
)
echo Starting Chatpat. Keep this window open while you use it.
start "" /min cmd /c "timeout /t 8 /nobreak >nul & start chrome http://localhost:3000/admin"
call npm run dev
pause

@echo off
cd /d "%~dp0"
title CBT Exam Simulator - Localhost Server
echo Starting CBT Exam Simulator on http://localhost:5173 ...
echo Press Ctrl+C to stop the server.
echo.
start "" http://localhost:5173
node node_modules/vite/bin/vite.js --port 5173
pause

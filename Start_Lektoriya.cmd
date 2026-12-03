@echo off
cd /d "%~dp0"
set PYTHONUTF8=1
"%USERPROFILE%\miniconda3\python.exe" -B server.py
if errorlevel 1 pause

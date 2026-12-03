@echo off
setlocal
cd /d "%~dp0"
set "OLLAMA_HOST=127.0.0.1:11434"
set "OLLAMA_EXE=%LOCALAPPDATA%\Programs\Ollama\ollama.exe"
if not exist "%OLLAMA_EXE%" for /f "delims=" %%i in ('where ollama.exe 2^>nul') do set "OLLAMA_EXE=%%i"
if exist "%OLLAMA_EXE%" goto model
echo Installing Ollama for local board recognition...
winget install --id Ollama.Ollama --exact --source winget
if errorlevel 1 goto failed
if not exist "%OLLAMA_EXE%" goto failed
:model
"%OLLAMA_EXE%" pull qwen2.5vl:3b
if errorlevel 1 goto failed
echo Board model ready. Return to the lecture studio.
pause
exit /b 0
:failed
echo Setup incomplete. Open Ollama for Windows, then run this file again.
pause
exit /b 1

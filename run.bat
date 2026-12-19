@echo off
REM ---------------------------------------------------------------
REM  Abdalrahman Aldessouki - portfolio
REM  Double-click this file. It sets up a virtual environment the
REM  first time, installs Flask, then starts the site and opens it.
REM ---------------------------------------------------------------
setlocal
cd /d "%~dp0"

where py >nul 2>nul
if %errorlevel%==0 (
  set "PY=py -3"
) else (
  set "PY=python"
)

if not exist ".venv\Scripts\python.exe" (
  echo Creating virtual environment...
  %PY% -m venv .venv
  if errorlevel 1 goto fail
)

echo Installing requirements...
".venv\Scripts\python.exe" -m pip install --upgrade pip --quiet
".venv\Scripts\python.exe" -m pip install -r requirements.txt --quiet
if errorlevel 1 goto fail

echo.
echo Starting on http://127.0.0.1:5000  (close this window to stop)
start "" cmd /c "timeout /t 2 >nul & start http://127.0.0.1:5000"
".venv\Scripts\python.exe" app.py
goto end

:fail
echo.
echo Setup failed. Check that Python 3.9 or newer is installed and on PATH.
echo Download: https://www.python.org/downloads/windows/
pause

:end
endlocal

@echo off
rem Starts the dashboard's local server. Browsers will not load data/snapshot.json from a double-clicked file.
rem Needs Python 3 (any recent version). Nothing is installed and nothing is sent to the internet.
cd /d "%~dp0"
where python >nul 2>nul
if %errorlevel%==0 (
  python tools\serve.py 8787
) else (
  where py >nul 2>nul
  if errorlevel 1 (
    echo Python 3 was not found. Install it from python.org or the Microsoft Store, then run this file again.
    pause
    exit /b 1
  )
  py -3 tools\serve.py 8787
)
if errorlevel 1 pause

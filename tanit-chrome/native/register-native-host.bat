@echo off
setlocal EnableExtensions
rem Register Tanit Chrome native messaging host (no npm). Double-click or run from cmd.
set "EXT=%~dp0"
set "ROOT=%EXT%..\.."
set "CLI=%ROOT%\win-x64\tanit-cli.exe"
if not exist "%CLI%" set "CLI=%ROOT%\tanit-cli.exe"
if not exist "%CLI%" (
  echo [tanit-chrome] tanit-cli.exe not found beside your Tanit install.
  echo Expected: %ROOT%\win-x64\tanit-cli.exe
  pause
  exit /b 1
)
"%CLI%" installer chrome --root "%ROOT%" %*
set "RC=%ERRORLEVEL%"
echo.
if "%RC%"=="0" (
  echo Extension folder for Load unpacked:
  echo   %EXT%
) else (
  echo Registration failed. Try: "%CLI%" installer chrome --verify --root "%ROOT%"
)
pause
exit /b %RC%

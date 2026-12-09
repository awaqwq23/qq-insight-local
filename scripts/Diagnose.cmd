@echo off
setlocal DisableDelayedExpansion
set "logdir=%LOCALAPPDATA%\QQ Insight\logs"
if not defined LOCALAPPDATA goto fallback
call :begin
if not errorlevel 1 goto check
:fallback
set "logdir=%TEMP%\QQ Insight\logs"
call :begin
if errorlevel 1 (
  echo Cannot write a diagnostic log. Check free space and folder permissions.
  pause
  exit /b 1
)
:check
set "missing="
for %%F in ("QQ Insight.exe" "resources\app.asar" "resources\core\qq-insight-core.exe" "icudtl.dat" "resources.pak" "chrome_elf.dll") do (
  if not exist "%~dp0%%~F" (
    >>"%logdir%\launcher.log" echo missing=%%~F
    set "missing=1"
  )
)
if defined missing (
  set "result=2"
  goto done
)
start "" /wait "%~dp0QQ Insight.exe"
set "result=%errorlevel%"
:done
>>"%logdir%\launcher.log" echo exit=%result%
echo Diagnostic log: "%logdir%\launcher.log"
if not "%result%"=="0" pause
exit /b %result%

:begin
if not exist "%logdir%\." mkdir "%logdir%" 2>nul
if not exist "%logdir%\." exit /b 1
(echo launcher-start %date% %time%) >"%logdir%\launcher.log" || exit /b 1
exit /b 0

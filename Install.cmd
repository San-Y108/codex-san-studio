@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
set "NODE=node"
if exist "runtime\" set "NODE=.\runtime\node.exe"
"%NODE%" ".\desktop\agent.mjs" install
set "RESULT=%ERRORLEVEL%"
popd
pause
exit /b %RESULT%

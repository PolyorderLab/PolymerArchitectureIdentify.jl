@echo off
setlocal
julia --startup-file=no --project="%~dp0.." "%~dp0pai.jl" %*
exit /b %ERRORLEVEL%

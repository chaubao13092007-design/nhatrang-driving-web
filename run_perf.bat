@echo off
title Do hieu nang GPU - Nha Trang Driving
cd /d "%~dp0"
set "DENO=deno"
where deno >nul 2>nul || set "DENO=%USERPROFILE%\.deno\bin\deno.exe"
"%DENO%" --version >nul 2>nul
if errorlevel 1 goto nodeno
echo [1/2] Do FPS tran (bo VSync)... dung bam gi, dung thu nho cua so Chrome.
"%DENO%" task perf:gpu --uncap
if errorlevel 1 goto fail
echo [2/2] Do co VSync...
"%DENO%" task perf:gpu
if errorlevel 1 goto fail
echo.
echo XONG. Ket qua: test\perf\baseline.json
pause
exit /b 0
:nodeno
echo May chua cai Deno. Cach khong can cai gi: chay run_web.bat roi mo
echo   http://127.0.0.1:8173/?perf=1
echo do xong bam nut "Sao chep" va gui ket qua.
pause
exit /b 1
:fail
echo.
echo Do KHONG thanh cong - hay chup man hinh cua so nay.
pause
exit /b 1

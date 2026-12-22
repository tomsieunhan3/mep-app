@echo off
chcp 65001 >nul
title CEME - Gui thay doi len GitHub
cd /d "%~dp0"
rem === Bam dup file nay truoc khi roi may: gui moi thay doi ma nguon len GitHub de may khac lay ve ===
where git >nul 2>nul || (echo [!] May nay chua cai Git. & pause & exit /b 1)
if not exist ".git" (echo [!] Thu muc nay chua noi voi kho GitHub. Xem HUONG-DAN-DONG-BO.md & pause & exit /b 1)
git add -A
git diff --cached --quiet
if not errorlevel 1 (echo Khong co thay doi moi. Kiem tra ban da gui het chua... & git pull --rebase --autostash & git push & pause & exit /b 0)
git status --short
echo.
set "MSG="
set /p MSG=Ghi chu ngan cho lan thay doi nay (Enter de bo qua): 
if "%MSG%"=="" set "MSG=Cap nhat tu may %COMPUTERNAME% %DATE% %TIME%"
git commit -m "%MSG%"
git pull --rebase --autostash
if errorlevel 1 (echo [!] Co xung dot voi ban tren GitHub - goi nguoi phu trach ky thuat de xu ly. & pause & exit /b 1)
git push
if errorlevel 1 (echo [!] Gui len that bai - kiem tra mang / dang nhap GitHub. & pause & exit /b 1)
echo.
echo Da gui xong. May khac chi can chay CAP-NHAT-VA-CHAY.bat.
pause

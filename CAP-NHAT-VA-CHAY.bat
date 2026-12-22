@echo off
chcp 65001 >nul
title CEME - Cap nhat ma nguon va chay app
cd /d "%~dp0"
rem === Bam dup file nay moi khi ngoi vao may (nha / cong ty): lay ban moi nhat tu GitHub roi chay app ===
where git >nul 2>nul || (echo [!] May nay chua cai Git. Tai tai https://git-scm.com/download/win roi chay lai. & pause & exit /b 1)
if not exist ".git" (echo [!] Thu muc nay chua noi voi kho GitHub. Lam theo HUONG-DAN-DONG-BO.md - phan Cai dat lan dau. & pause & exit /b 1)
echo.
echo [1/3] Lay ban moi nhat tu GitHub...
git pull --rebase --autostash
if errorlevel 1 (echo [!] Khong lay duoc ban moi - xem thong bao o tren. App van chay voi ban hien co. & pause)
cd web
if not exist ".env" if exist ".env.example" (copy ".env.example" ".env" >nul & echo [!] Da tao web\.env tu .env.example - mo ra dien API key / App ID roi chay lai. & pause & exit /b 1)
echo.
echo [2/3] Cai thu vien (chi tai them neu co thay doi)...
call npm install --no-audit --no-fund
echo.
echo [3/3] Chay app: mo http://localhost:5173  (dong cua so nay de tat)
call npm run dev

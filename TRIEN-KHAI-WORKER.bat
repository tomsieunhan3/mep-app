@echo off
rem Dua ban moi cua Worker luu file (Cloudflare R2) len mang. Chi can chay khi co thay doi trong thu muc worker.
cd /d "%~dp0worker"
if not exist node_modules (
  echo Dang cai thu vien lan dau, cho 1-2 phut...
  call npm install || goto loi
)
echo Dang trien khai Worker... Neu trinh duyet mo ra, dang nhap Cloudflare va bam Allow.
call npx wrangler deploy || goto loi
echo.
echo Xong. Mo app, vao Quan tri - Bo nho file de kiem tra.
pause
exit /b 0
:loi
echo.
echo [!] CHUA TRIEN KHAI DUOC. Chup man hinh loi o tren de kiem tra.
pause
exit /b 1

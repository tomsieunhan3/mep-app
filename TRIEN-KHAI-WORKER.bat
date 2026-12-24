@echo off
rem Dua Worker luu file (Cloudflare R2) len mang va ghi dia chi vao ma nguon. Chay lan dau, va khi thu muc worker co thay doi.
cd /d "%~dp0worker"
if not exist node_modules (
  echo Dang cai thu vien lan dau, cho 1-2 phut...
  call npm install || goto loi
)
set "WRANGLER_OUTPUT_FILE_PATH=%TEMP%\ceme-worker.json"
del "%WRANGLER_OUTPUT_FILE_PATH%" 2>nul
echo Dang trien khai Worker... Neu trinh duyet mo ra, dang nhap Cloudflare va bam Allow.
call npx wrangler deploy && goto ghi
echo.
echo Chua duoc. Thu tao kho luu file mep-files roi trien khai lai...
call npx wrangler r2 bucket create mep-files
call npx wrangler deploy || goto loi
:ghi
echo.
node ghi-dia-chi.mjs || goto loi
echo.
echo Xong phan Worker. Bay gio chay TRIEN-KHAI-WEB.bat de web dung dia chi nay.
pause
exit /b 0
:loi
echo.
echo [!] CHUA XONG. Chup man hinh loi o tren de kiem tra.
pause
exit /b 1

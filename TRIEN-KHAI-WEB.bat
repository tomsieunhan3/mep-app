@echo off
chcp 65001 >nul
title CEME - Dua ban moi len web kythuatthicongceme
cd /d "%~dp0"
rem === Build va dua app len Firebase Hosting: moi may chi can mo trang web, khong can ma nguon ===
where firebase >nul 2>nul || (echo [!] Chua cai Firebase CLI: npm install -g firebase-tools  roi  firebase login & pause & exit /b 1)
cd web
call npm run build || (echo [!] Build loi - xem thong bao o tren. & pause & exit /b 1)
cd ..
call firebase deploy --only hosting,firestore:rules --project ky-thuat-thi-cong-ceme && goto xong
echo.
echo [!] Chua dua len duoc. Thu dang nhap lai Firebase: trinh duyet se mo ra, chon tai khoan Google quan ly du an.
pause
call firebase login --reauth
call firebase deploy --only hosting,firestore:rules --project ky-thuat-thi-cong-ceme && goto xong
echo.
echo [!] CHUA TRIEN KHAI DUOC - web van la ban cu. Chup man hinh loi o tren de kiem tra.
pause
exit /b 1
:xong
echo.
echo Xong. Ai dang mo app se thay thong bao "Da co ban cap nhat moi" va bam Tai lai.
pause

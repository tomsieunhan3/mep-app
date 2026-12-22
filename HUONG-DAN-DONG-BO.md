# Đồng bộ khi chuyển máy (nhà ↔ công ty)

App có **2 thứ** cần hiểu riêng:

| | Lưu ở đâu | Đồng bộ thế nào |
|---|---|---|
| **Dữ liệu dự án** (dự án, giao việc, báo cáo, biên bản, hồ sơ…) | Firebase – project `ky-thuat-thi-cong-ceme` | **Tự động, tức thì.** Máy nào đăng nhập cũng thấy cùng dữ liệu. Mất mạng thì dùng bản lưu tạm trên máy, có mạng lại tự gửi lên. Góc dưới menu trái hiện *Đã đồng bộ · Bản … · ky-thuat-thi-cong-ceme*. |
| **Mã nguồn app** (thư mục `mep-app`) | Từng máy | Qua **GitHub** bằng 2 file bấm đúp bên dưới. |

> Điều kiện để thấy cùng dữ liệu: file `web/.env` ở mọi máy phải có **cùng** `VITE_FIREBASE_PROJECT_ID=ky-thuat-thi-cong-ceme`.

---

## Dùng hằng ngày

- **Ngồi vào máy (nhà hay công ty):** bấm đúp `CAP-NHAT-VA-CHAY.bat` → tự lấy bản mới nhất từ GitHub, cài thư viện nếu cần, mở app tại http://localhost:5173.
- **Trước khi rời máy** (nếu đã sửa mã nguồn): bấm đúp `GUI-THAY-DOI.bat` → gửi thay đổi lên GitHub.
- **Người khác chỉ cần dùng app, không sửa mã:** mở trang web đã triển khai (https://kythuatthicongceme.web.app). Khi có bản mới, app tự hiện thông báo *“Đã có bản cập nhật mới – Tải lại ngay”*. Đưa bản mới lên web bằng `TRIEN-KHAI-WEB.bat`.

File `.env` **không** gửi lên GitHub (chứa khóa) – mỗi máy giữ file `.env` của mình.

---

## Cài đặt lần đầu (làm 1 lần)

### 1. Cài Git trên cả 2 máy
Tải tại https://git-scm.com/download/win, cài mặc định. Mở *Git Bash* hoặc *Command Prompt*, khai báo tên:
```
git config --global user.name "Ten cua ban"
git config --global user.email "email@congty.vn"
```

### 2. Tạo kho riêng (private) trên GitHub
Vào https://github.com/new → đặt tên `mep-app` → chọn **Private** → *Create repository* (không tick thêm README).

### 3. Máy công ty (đang có bản mới nhất) – đưa mã lên GitHub
Mở Command Prompt trong thư mục `D:\CEME\WEBSITE\MEP-PhongKyThuat-App\mep-app`:
```
git init -b main
git add -A
git commit -m "Ban dau"
git remote add origin https://github.com/<tai-khoan>/mep-app.git
git push -u origin main
```
(Lần đầu push, Windows hiện cửa sổ đăng nhập GitHub – đăng nhập là xong.)

### 4. Máy ở nhà – nối thư mục cũ với GitHub
Mở Command Prompt trong `E:\Data\CEME\WEBSITE\MEP-PhongKyThuat-App1\mep-app`:
```
git init -b main
git remote add origin https://github.com/<tai-khoan>/mep-app.git
git fetch origin
git reset --hard origin/main
git branch --set-upstream-to=origin/main main
```
`reset --hard` thay mã ở nhà bằng bản trên GitHub (file `.env`, `node_modules` giữ nguyên vì không nằm trong Git). Sau đó bấm `CAP-NHAT-VA-CHAY.bat`.

Từ đây: **mở máy → `CAP-NHAT-VA-CHAY.bat`; sửa xong → `GUI-THAY-DOI.bat`.**

---

## Lưu ý
- Không sửa mã cùng lúc trên 2 máy rồi mới gửi – dễ xung đột. Thói quen: sửa xong máy nào gửi luôn máy đó.
- `node_modules`, `dist`, `.env` không đồng bộ (đã có trong `.gitignore`).

# App Quản lý Phòng Kỹ thuật Thi công – Cơ điện (MEP)


> **Chuyển máy (nhà ↔ công ty):** dữ liệu dự án nằm trên Firebase nên tự đồng bộ; mã nguồn đồng bộ qua GitHub bằng `CAP-NHAT-VA-CHAY.bat` / `GUI-THAY-DOI.bat` – xem [HUONG-DAN-DONG-BO.md](HUONG-DAN-DONG-BO.md).
React + Firebase (Auth, Firestore) + Cloudflare R2 (lưu file qua Worker).

```
mep-app/
├── web/                     ← Giao diện (React + Vite + Tailwind)
│   └── src/config/
│       ├── roles.ts         ← ★ Vai trò / bộ phận (thêm bộ phận ở đây)
│       └── modules.ts       ← ★ Phân hệ & các cột dữ liệu (thêm phân hệ ở đây)
├── worker/                  ← Cloudflare Worker: cổng upload/download R2 có kiểm tra quyền
├── firestore.rules          ← Bảo mật dữ liệu (đọc phân quyền động từ config/permissions)
└── firebase.json
```

## 1. Mô hình tổ chức & phân quyền

| Cấp | Vai trò | Quyền |
|---|---|---|
| Hệ thống | **Quản trị** | Toàn quyền + quản lý người dùng |
| Hệ thống | **Giám đốc dự án** | Xem/sửa mọi dự án, tạo dự án, bổ nhiệm CHT, chỉnh bảng phân quyền |
| Dự án | **Chỉ huy trưởng (CHT)** | Toàn quyền trong dự án của mình, thêm/bớt thành viên (không được bổ nhiệm CHT khác) |
| Dự án | **Thư ký Giám đốc dự án (tk), Cán bộ hồ sơ (hs)** | Cán bộ ở công ty, phụ trách nhiều dự án; phân công ở **Sơ đồ tổ chức → Khối văn phòng công ty**. Quyền mặc định ở `ROLE_DEFAULTS` (modules.ts), không xem được giá trị, không duyệt. Chấm công, nghỉ phép ở "Văn phòng công ty" (một dự án có `office: true`), Giám đốc duyệt |
| Dự án | Chỉ huy phó, KT hiện trường, Shop drawing, QS, QC, Kho | Theo bảng phân quyền (Xem / Thêm / Sửa / Xóa / Duyệt) cho từng phân hệ |

Phân hệ có sẵn: **Công việc · Nhật ký thi công · Shop drawing · RFI/Công văn · Đề xuất vật tư · Khối lượng QS · Nghiệm thu QC · Kho vật tư (tự tính tồn kho) · Tài liệu dự án**.

Quyền được kiểm tra **3 lớp**: giao diện → Firestore Rules → Worker R2. Sửa phân quyền trên trang *Phân quyền* là có hiệu lực ngay, không cần deploy lại.

## 2. Cài đặt Firebase

1. Tạo project tại https://console.firebase.google.com
2. **Authentication** → Sign-in method → bật *Email/Password* và *Google*.
3. **Firestore Database** → Create database (chế độ production, region `asia-southeast1`).
4. **Project settings → Your apps → Web app** → copy config.
5. Deploy rules:
   ```bash
   npm i -g firebase-tools
   firebase login
   firebase use --add          # chọn project
   firebase deploy --only firestore:rules
   ```

## 3. Cài đặt Cloudflare R2 + Worker

```bash
cd worker
npm install
npx wrangler login
npx wrangler r2 bucket create mep-files
```
Mở `worker/wrangler.toml`, sửa `FIREBASE_PROJECT_ID`. `ALLOWED_ORIGINS` đã điền sẵn domain `https://kythuatthicongceme.web.app` (và `.firebaseapp.com`); nếu sau này gắn tên miền riêng thì thêm vào đây, rồi:
```bash
npx wrangler deploy
```
Hoặc chỉ cần chạy `TRIEN-KHAI-WORKER.bat`: triển khai Worker và tự ghi địa chỉ `https://mep-files.<tên>.workers.dev` vào `web/src/config/workerUrl.ts` (lưu cùng Git, mọi máy dùng chung; `VITE_R2_WORKER_URL` trong `.env` nếu có thì được ưu tiên).

> Bucket R2 để **private** (không bật public access). Mọi file chỉ đọc được qua Worker sau khi kiểm tra token Firebase và quyền dự án.

## 4. Chạy giao diện

```bash
cd web
cp .env.example .env      # điền config Firebase + URL Worker
npm install
npm run dev               # http://localhost:5173
```

Deploy lên Firebase Hosting (site `kythuatthicongceme` – đã khai báo trong `firebase.json`):
```bash
firebase hosting:sites:create kythuatthicongceme   # chỉ chạy 1 lần nếu site chưa tồn tại
cd web && npm run build && cd ..
firebase deploy --only hosting
```
App sẽ chạy tại **https://kythuatthicongceme.web.app**.

> Nếu site này khác tên project Firebase, vào **Authentication → Settings → Authorized domains** thêm `kythuatthicongceme.web.app` để đăng nhập Google hoạt động.
(Hoặc Cloudflare Pages: build command `npm run build`, output `web/dist`.)

## 5. Khởi tạo lần đầu

1. Đăng ký tài khoản đầu tiên trên app.
2. Vào Firebase Console → Firestore → `users/<uid của bạn>` → sửa `role` thành `admin`.
3. Tải lại app → vào **Phân quyền** → bấm **Khởi tạo & lưu**.
4. Vào **Người dùng** để cấp vai trò *Giám đốc dự án* cho người phụ trách.
5. Giám đốc tạo dự án, chọn Chỉ huy trưởng; CHT thêm các cán bộ vào dự án theo bộ phận.

## 6. Tùy chỉnh / mở rộng

**Thêm cột vào phân hệ** – trong `web/src/config/modules.ts`, thêm 1 dòng vào `fields`:
```ts
{ key: 'contractor', label: 'Tổ đội thi công', type: 'text', table: true },
```

**Thêm phân hệ mới** – copy một khối trong `MODULES`, đổi `key`, `label`, `icon`, `fields`, `defaultPermissions`. Ví dụ *Biện pháp an toàn – HSE*:
```ts
{
  key: 'hse', label: 'An toàn lao động', description: 'Kiểm tra ATLĐ, sự cố, vi phạm',
  icon: HardHat, titleField: 'content', statusField: 'status',
  statusColors: { 'Mở': 'bg-rose-100 text-rose-700', 'Đã xử lý': 'bg-emerald-100 text-emerald-700' },
  fields: [
    { key: 'date', label: 'Ngày', type: 'date', table: true },
    { key: 'content', label: 'Nội dung', type: 'text', table: true, full: true },
    { key: 'status', label: 'Trạng thái', type: 'select', options: ['Mở', 'Đã xử lý'], table: true },
    { key: 'files', label: 'Hình ảnh', type: 'files', full: true },
  ],
  defaultPermissions: { view: ['chp','ktht','qc'], create: ['ktht','qc'], edit: ['qc'], delete: [], approve: ['chp'] },
},
```
Sau đó vào trang **Phân quyền** bấm *Lưu* một lần. Giao diện, form, bộ lọc, đính kèm file tự sinh ra – không cần viết thêm code.

**Ô Tìm mục** (trang dự án, Ctrl+K): mục con và từ khóa khai báo ở `SUBS` trong `web/src/config/guide.ts`; thêm thẻ con mới thì thêm một dòng ở đó. Màu viền và chữ xám chỉnh chung trong `web/tailwind.config.js`.

**Nhập dữ liệu kho từ Excel** (Kho → Danh mục & tổ đội → *Nhập từ file Excel*): cột nhận theo tiêu đề *Mã VT, Tên VT, Quy cách, ĐVT, KLHĐ, Ghi chú* (thêm được *Nhóm, Tồn tối thiểu, Vị trí*); sheet nhà cung cấp cần cột *Tên NCC*. Nút *Tải file mẫu* tạo file trống đúng cột (`web/src/lib/whTemplate.ts`). Quy tắc nhận cột, đuôi mã H/T/N và nhóm nằm ở `web/src/lib/whImport.ts`. Danh mục và nhà cung cấp dùng chung (`catalog`, `suppliers`), khối lượng hợp đồng theo từng dự án.

**Thêm bộ phận mới** (VD: *Cán bộ an toàn – HSE*) – thêm 1 dòng vào `PROJECT_ROLES` trong `web/src/config/roles.ts`, rồi tick quyền ở trang Phân quyền.

**Đổi màu thương hiệu** – sửa bảng màu `brand` trong `web/tailwind.config.js`.

Kiểu trường hỗ trợ: `text`, `textarea`, `number`, `currency`, `date`, `select`, `user` (chọn thành viên dự án), `files` (upload R2). Có thể thêm `computed` (cột tính toán) và `aggregate` (tổng hợp – như tồn kho).

## 6b. Menu theo bộ phận & quy trình xử lý

- Thanh bên trái: **Việc của tôi** → **Dự án đang xem** → các nhóm theo bộ phận (Của tôi, Hiện trường, Shop drawing, QS, QC, Vật tư & Kho, Hồ sơ) → Hệ thống.
  Mỗi người chỉ thấy nhóm/phân hệ mà bộ phận của mình có quyền **Xem**. Đổi nhóm của phân hệ: sửa `group` trong `modules.ts`; thêm/đổi nhóm: `GROUPS`.
- **Nút quy trình** (`actions` trong `modules.ts`): ví dụ Giao việc có *Nhận việc → Báo xong → Xác nhận xong / Yêu cầu làm lại*; Đề xuất vật tư có *Duyệt / Từ chối / Xác nhận đã cấp*; Nghiệm thu có *Đạt / Không đạt – NCR / Báo đã khắc phục*. Mỗi lần bấm được ghi vào **Lịch sử xử lý**.
- **Việc của tôi**: gom việc được giao, việc chờ xác nhận, đề xuất chờ duyệt, nghiệm thu chờ xử lý ở tất cả dự án. Thêm hộp mới: sửa mảng `BOXES` trong `pages/Dashboard.tsx`.
- Sau khi cập nhật bản này: **Phân quyền → Về mặc định → Lưu** để áp dụng quyền xem mới theo bộ phận, và chạy `firebase deploy --only firestore:rules`.

## 6c. Hiện trường: Báo cáo ngày, Tiến độ thi công, Báo cáo tuần/tháng (đợt 2)

- **Tiến độ thi công**: công việc theo hệ, tầng/zone, tổ đội, khối lượng kế hoạch (bỏ trống = theo %), ngày bắt đầu/kết thúc, tỷ trọng.
  Tình trạng tự tính: Hoàn thành / Đúng tiến độ / Chưa bắt đầu / Chậm tiến độ (thấp hơn kế hoạch quá `LAG` = 10 điểm %, sửa trong `lib/schedule.ts`) / Quá hạn.
  Xem dạng Bảng hoặc Gantt; % tiến độ chung tự ghi vào thẻ dự án.
- **Nhập MS Project** (.mpp Project 2010+ hoặc .xml): bỏ dòng tổng hợp, nhóm gần nhất → Tầng/zone, tài nguyên → Tổ đội; nhập lại cùng kế hoạch thì cập nhật, không tạo trùng. Bộ đọc `.mpp`: `web/public/vendor/mpp-reader.js` (MIT), chạy trong trình duyệt.
- **Hồ sơ tiến độ**: file Project gốc (tự lưu khi nhập) và bản tiến độ đã ký, lưu R2.
- **Báo cáo ngày**: quân số theo tổ đội, khối lượng theo công việc tiến độ, công việc trong ngày, kế hoạch ngày mai, sự việc (lỗi kỹ thuật, ATLĐ, vướng mắc, phát sinh) **bắt buộc có ảnh**. Lưu nháp → Gửi duyệt → CHT **Duyệt** (khối lượng tự cộng vào Tiến độ, không cộng trùng) hoặc **Trả lại** kèm lý do.
- **Báo cáo tuần / tháng**: tính tự động từ Tiến độ – A. đang thực hiện, B. đã hoàn thành 100%, C. kế hoạch kỳ tới. Hạng mục chậm **bắt buộc ghi lý do** trước khi gửi; CHT xác nhận hoặc trả lại. In khổ A4 ngang.
- Quyền mặc định (sửa được ở trang Phân quyền): chỉ **CHT / Giám đốc** lập & sửa tiến độ, duyệt báo cáo ngày, xác nhận báo cáo tuần; KT hiện trường lập báo cáo ngày, báo cáo tuần.
- Dữ liệu: `projects/{id}/modules/schedule|dailyReports|weeklyReports/items`.

## 6d. Kho vật tư đầy đủ (đợt 3)

Mục **Vật tư & Kho → Kho dự án**, các thẻ: Tổng quan kho · Nhập vật tư về · Bàn giao tổ đội · Hoàn trả · Hao hụt & kiểm kê · Xuất nhập tồn · Vật tư tại tổ đội · Tra cứu & thống kê · Định mức theo tầng · Hợp đồng · Danh mục & tổ đội.

- **Chỉ lưu phiếu**, mọi số liệu tự tính: Tồn = Nhập − Bàn giao + Hoàn trả − Hao hụt tại kho; Tổ đội đang giữ = Bàn giao − Hoàn trả − Hao hụt tại tổ. Số phiếu tự sinh PN-/BG-/HT-/HH-0001 theo dự án.
- **Phiếu nhập**: NCC, số phiếu giao hàng, **nghiệm thu đầu vào Đạt / Không đạt** (không đạt bắt buộc ghi vướng mắc), CO / CQ (Có · Chưa có, sẽ bổ sung · Không có); đính kèm phiếu giao hàng, CO, CQ, biên bản nghiệm thu, bản ký (R2). Phiếu thiếu biên bản / bản ký được đánh dấu.
- **Bàn giao** ghi hệ + tầng/zone → trừ vào **định mức theo tầng**. Cảnh báo khi vượt tồn kho, vượt số tổ đội đang giữ, vượt hợp đồng, vượt định mức.
- **Kiểm kê**: nhập số thực tế → app lập biên bản hao hụt (thiếu) và phiếu nhập (thừa).
- **Định mức theo tầng**: nhập theo dải "Tầng 6 - Tầng 10", "T3, T5"; mỗi tầng một số lượng hoặc chia đều tổng.
- **Hợp đồng**: so với đã nhập hoặc đã bàn giao; đỏ vượt, vàng ≥ 90%; dán từ Excel.
- **Danh mục vật tư & tổ đội dùng chung toàn công ty** (`catalog`, `teams`); dán danh mục từ Excel; tổ đội dùng chung hoặc riêng dự án; danh sách tổ đội cũng gợi ý ở Tiến độ và Báo cáo ngày.
- In phiếu khổ A4 có chỗ ký. (Đã bỏ nút xuất Excel/CSV ở các bảng danh sách.)
- Quyền: phân hệ `whDocs` (phiếu kho), `quotas` (định mức), `contracts` (hợp đồng) trong trang Phân quyền. Danh mục/tổ đội: mọi người dùng đang hoạt động được thêm/sửa, chỉ Giám đốc/Quản trị được xóa.
- Bảng "Nhập – Xuất kho" đơn giản cũ được thay bằng Kho dự án (dữ liệu cũ vẫn còn trên Firebase).

## 6e. Hồ sơ & điều hành (đợt 4)

- **Vướng mắc kỹ thuật** (Hiện trường): số tự sinh VM-001; chọn người trả lời và hạn → người được hỏi **Trả lời** → người hỏi **Đóng** hoặc **Hỏi lại**.
- **Công văn / RFI** (Hồ sơ): sổ công văn đến / đi; người xử lý **Nhận xử lý → Đã xử lý** (ghi kết quả); đính kèm bản scan.
- **Hợp đồng** (tab Hợp đồng, nhóm Tài liệu): mỗi hợp đồng / gói thầu lưu 01 Thương thảo · 02 Hợp đồng · 03 Thông báo trúng thầu · PL01 Phạm vi công việc · PL02 Dữ liệu kỹ thuật · PL04 Yêu cầu kỹ thuật & lắp đặt · PL05 Tiêu chí thí nghiệm · PL07 Tài liệu đi kèm VT-TB · PL09 Danh mục tủ điện (+ phụ lục khác) để các bộ phận xem tham khảo. **BOQ (PL03), phụ lục thanh toán (PL06) và giá trị HĐ** nằm ở phân hệ riêng `contractFinance` (ẩn khỏi menu, phân quyền ở trang Phân quyền: mặc định chỉ QS + CHT/Giám đốc) – Firestore Rules và Worker R2 đều chặn theo quyền phân hệ này. Sau khi cập nhật: Phân quyền → Lưu (PERMS_VERSION 9).
- **Bóc tách & báo cáo giá trị** (mở từ chi tiết Hợp đồng; phân hệ `boqSplit`, bảo mật – mặc định chỉ QS + CHT/Giám đốc). Chỉ để báo cáo, theo dõi; không phải quy trình lập hồ sơ thanh toán với chủ đầu tư. Nhập BOQ PL03/PL06 (.xls/.xlsx) → chia khối lượng theo khu – tầng – zone → kế hoạch → % thực hiện lũy kế theo ngày → ghi nhận các đợt thanh toán (giá trị, chủ đầu tư duyệt, đã nhận) → báo cáo theo hệ, tầng, tháng và bản in. Mã nguồn: `lib/xlsReader.ts`, `lib/boq.ts`, `components/ValueReport.tsx`, `pages/project/BoqSplitPage.tsx`.
- **Báo cáo giá trị** (menu trái, `/bao-cao-gia-tri`, chỉ hiện với người có quyền xem `boqSplit` ở ít nhất một dự án): tiến độ giá trị và thanh toán của mọi dự án. Đọc bản tổng hợp `kind = 'sum'` mà màn hình bóc tách tự ghi khi người có quyền sửa đang mở. Mã nguồn: `pages/ValueReportPage.tsx`. Sau khi cập nhật: Phân quyền → Lưu (PERMS_VERSION 12).
- **Đệ trình & trình duyệt** (QC – thay Sổ hồ sơ, giữ dữ liệu cũ): 3 nhóm – **Hồ sơ pháp lý** (trình 1 bộ, mỗi lần trình có biên bản giao nhận) · **Hồ sơ đệ trình** (vật liệu, tiêu chí thí nghiệm) · **Hồ sơ nghiệm thu** (vật liệu, lắp đặt). Nhóm **Khối lượng & thanh toán** (giai đoạn, quyết toán) nằm ở tab **Nghiệm thu & thanh toán** (cùng phần Nghiệm thu – QC); người phụ trách = người lập hồ sơ. Luồng: Đang chuẩn bị → Trình nội bộ (CHT đồng ý / trả lại) → Đã trình TVGS/CĐT → Được duyệt / Duyệt có ý kiến / Không duyệt – trình lại (tăng lần trình). Lưu ngày trình, ngày phản hồi, ý kiến, file hồ sơ và văn bản phản hồi; cảnh báo quá hạn trình / chờ phản hồi > 7 ngày; **In báo cáo tình trạng** (A4 ngang). Ở Tiến độ thi công, nút **Đề nghị nghiệm thu** tạo sẵn hồ sơ nghiệm thu lắp đặt. Sau khi cập nhật cần vào **Phân quyền → Lưu** (PERMS_VERSION 7).
- **Biên bản họp** (Hồ sơ): mỗi việc sau họp tự tạo thành **Giao việc** → theo dõi trạng thái ngay trên biên bản; việc quá hạn hiện đỏ; in biên bản.
- **Chấm công** (Của tôi): mỗi người tự chấm X / N / P / K + giờ tăng ca → Gửi duyệt → chỉ huy Duyệt / Trả lại → Giám đốc dự án **Đã nhận**. Nhân viên chỉ đọc được bảng công của mình.
- **Bảng điều hành** (menu trái, cho Giám đốc / CHT / CHP): mỗi dự án một dòng – % thực hiện so với kế hoạch, công việc chậm / quá hạn, đề xuất chờ duyệt, vướng mắc mở, bản vẽ cần sửa, hồ sơ trả lại / trễ, việc giao quá hạn, công văn quá hạn, bảng công chờ duyệt, nhân lực gần nhất. Bấm số để mở đúng phân hệ. Thêm cột: mảng `COLS` trong `pages/ControlBoard.tsx`.
- **Việc của tôi** có thêm: vướng mắc chờ tôi trả lời / đã được trả lời, công văn chờ tôi xử lý, hồ sơ chờ ký / bị trả lại, bảng công chờ duyệt / chờ nhận / bị trả lại.
- Khung chung mới (dùng được cho phân hệ tự thêm): trường `type: 'ref'` liên kết sang phân hệ khác; `autoNo` số hiệu tự sinh; `assigneeFields` / `assigneeStatuses` cho người được giao cập nhật mà không cần quyền Sửa (Firestore Rules đọc từ bảng phân quyền).

## 6f. Đề xuất vật tư & biểu mẫu in theo app Kho công trường

- **Đề xuất vật tư** (Vật tư & Kho): khung *Thông tin theo dõi* (không in) + **tờ BẢNG ĐỀ XUẤT KHỐI LƯỢNG VẬT TƯ** nhập trực tiếp (logo, Dự án, Hạng mục, Địa điểm, 8 cột, chữ ký Cán bộ đề xuất / Cán bộ QS / Chỉ Huy Trưởng / Phòng QLTC). Số đề xuất tự sinh `<mã dự án>-<nhóm hạng mục>-NN` (VD: CL-PCCC-09).
  - **Đọc từ file Excel đề xuất** (tìm cột "Tên Vật Tư", "Khối lượng đề xuất"); **Xuất Excel gửi phòng VT** (có khung, logo, A4 ngang); **In đề xuất**.
  - Quy trình: Mới lập → Gửi chỉ huy trưởng duyệt → **Duyệt và gửi phòng vật tư** / Trả lại (lý do) → theo dõi từng dòng: KL phòng VT cấp, đã về, đã bàn giao, tồn, còn thiếu → **Nhập vật tư về theo đề xuất** / **Bàn giao cho tổ đội** (phiếu tự điền phần còn lại, ghi "Theo đề xuất số …"). Tình trạng: Chờ phòng VT cấp, Đang nhập về, Đã nhập đủ, Đang bàn giao, Đã bàn giao đủ, Trễ hẹn.
  - Mã vật tư chưa có trong danh mục được thêm vào danh mục khi lưu (có thể bỏ chọn). Đính kèm bản đề xuất đã ký.
- **Phiếu kho in theo mẫu app cũ**: PHIẾU NHẬP KHO · BIÊN BẢN BÀN GIAO VẬT TƯ CHO TỔ ĐỘI · BIÊN BẢN HOÀN TRẢ VẬT TƯ · BIÊN BẢN GHI NHẬN HAO HỤT VẬT TƯ – có logo, số phiếu, dự án, địa điểm, tổ trưởng + điện thoại, hồ sơ CO/CQ, nghiệm thu, theo đề xuất số, chữ ký đúng từng loại.
- Bàn giao / hoàn trả ghi **vị trí từng dòng**; "Tầng 6 - Tầng 10" tự tách từng tầng và chia đều. Hao hụt chọn lý do: Hao hụt thi công (cắt, nối, uốn) / Hư hỏng / Mất mát / Kiểm kê thiếu / Khác.
- **Logo công ty**: điền sẵn logo CEME trên mọi biểu mẫu in và file Excel đề xuất (`web/src/assets/logoBieuMau.ts`, chuỗi base64 PNG). Muốn đổi logo thì thay chuỗi trong file này rồi build lại; không còn mục cài đặt trong app.
- Thư viện Excel: `exceljs` (chạy `npm install` trong thư mục `web` sau khi cập nhật).

## 7. Ghi chú

- Dữ liệu lưu tại `projects/{id}/modules/{phân hệ}/items/{id}` – mỗi phân hệ là 1 collection riêng, dễ xuất báo cáo/BigQuery.
- File R2 lưu theo `projects/{id}/{phân hệ}/{yyyy-mm}/{uuid}-{tên file}`.
- **Xem file trên app** (chỉ xem): bấm tên file ở mọi phân hệ → PDF, ảnh, Excel (.xls/.xlsx), Word (.doc/.docx), văn bản; DWG, MPP, ZIP… chỉ tải về. File được đọc ngay trên trình duyệt, không gửi qua dịch vụ ngoài. Mã nguồn: `components/FileViewer.tsx`, `lib/sheetHtml.ts`, `lib/docReader.ts`, `lib/ole.ts`; Word .docx dùng thư viện `docx-preview`.
- **Bảng điều hành** (`pages/ControlBoard.tsx`): số tổng, tiến độ thực hiện so với kế hoạch từng dự án, việc cần xử lý trước, nhân lực 14 ngày, bảng màu theo loại việc. Thêm loại việc = 1 dòng ở `COLS` + 1 phép tính trong `load()`.
- **Bộ phận tự thêm** (nút Bộ phận ở Sơ đồ tổ chức và Phân quyền, chỉ Giám đốc): thêm / đổi tên / xóa bộ phận văn phòng hoặc công trường, chọn quyền ban đầu theo một bộ phận có sẵn. Lưu ở `config/roles`; mã nguồn: `components/Departments.tsx`, `config/roles.ts`.
- **An toàn** (vai trò `at` Cán bộ an toàn, phân hệ `safety`): nhật ký an toàn hằng ngày gửi CHT duyệt (in A4 có logo) và tồn tại an toàn giao người khắc phục (Mở → Đã khắc phục → Đóng). Danh mục kiểm tra: mảng `CHECKS` trong `pages/project/SafetyPage.tsx`. Sau khi cập nhật: Phân quyền → Lưu (PERMS_VERSION 14).
- **Luân chuyển vật tư** (phân hệ `transfers`): kho bên giao lập → CHT bên giao duyệt → kho bên nhận xác nhận số thực nhận. Duyệt thì trừ tồn bên giao, nhận thì cộng tồn bên nhận (quy đổi từ phiếu, không lưu thêm phiếu kho). Bản gốc ở `projects/{giao}/transfers/{id}`, khi duyệt có bản cùng id ở dự án nhận; hai bản luôn ghi cùng lúc, `firestore.rules` bắt buộc giống nhau. Danh bạ dự án nhận: `config/sites`, app của Giám đốc tự cập nhật.
- **Cấp phát trang thiết bị** (phân hệ `equip`, dữ liệu `projects/{id}/equip`): đề xuất → CHT → Giám đốc duyệt, giao thư ký → biên bản bàn giao → người nhận xác nhận. Nơi không có CHT gửi thẳng Giám đốc. Mã nguồn hai phần: `lib/flows.ts`, `components/FlowUi.tsx`, `pages/project/{TransfersPage,EquipPage}.tsx`. Sau khi cập nhật **phải deploy rules** (TRIEN-KHAI-WEB.bat) và Phân quyền → Lưu (PERMS_VERSION 15).
- **Nhân lực từng hệ** (Tổng quan dự án) lấy từ Báo cáo ngày. Cán bộ hiện trường (`ktht`) bấm **Báo nhân lực** đầu giờ: tạo báo cáo ngày dạng Nháp có `crewAt`, cuối ngày viết tiếp rồi gửi duyệt. App nhắc trên mọi trang trước giờ chốt (mặc định 09:00, đổi ở Cài đặt dự án → `drAt`), thứ Hai đến thứ Bảy; có thể thêm nhắc vào lịch điện thoại. Mã nguồn: `lib/manpower.ts`, `components/Manpower.tsx`; vai trò phải báo: `REPORT_ROLES`.
- **Làm quen cho người mới**: thanh tab chỉ hiện tab chính của từng bộ phận, còn lại trong **Mục khác**; mỗi tab có hướng dẫn ngắn (hiện sẵn lần đầu, bấm Đã hiểu thì thu lại); trang Việc của tôi có thẻ Việc hằng ngày. Sửa nội dung ở `config/guide.ts` (`MAIN_TABS`, `DAILY`, `HELP`); Giám đốc đổi mục hiện sẵn của từng bộ phận ngay trong app (Mục khác → Chọn mục hiện sẵn, hoặc trang Phân quyền), lưu ở `config/tabs`; giao diện: `components/Onboard.tsx`.
- **Quản trị** (`/quan-tri`, chỉ Quản trị hệ thống): **Gửi thông báo** (mọi người / dự án / bộ phận / từng người; tin quan trọng bật cửa sổ; theo dõi ai đã đọc; cấp quyền gửi cho người khác ở `config/notify`), **Bộ nhớ file** (dung lượng R2 theo dự án, phân hệ; tìm và xóa file không còn dùng), **Hoạt động** (`presence`), **Sao lưu** (tải JSON). Mã nguồn: `lib/admin.ts`, `pages/AdminPage.tsx`, `components/Announcements.tsx`. Cần deploy rules (TRIEN-KHAI-WEB.bat) và Worker (TRIEN-KHAI-WORKER.bat).
- **Sinh nhật**: chuông báo cho mọi tài khoản (hôm nay, ngày mai, danh sách của tháng) và thẻ tổng hợp theo tháng ở Việc của tôi; tính từ ngày sinh trong hồ sơ, không hiện tuổi. Mã nguồn: `lib/birthday.ts`, `components/{BirthdayCard,BirthdayNotices}.tsx`.
- **Chấm công theo vị trí & đơn nghỉ phép** (tab Chấm công của dự án). CHT/Giám đốc đặt vị trí + bán kính, giờ làm, người nhận thông báo ở tab Cài đặt trong đó. Trong phạm vi: vào/ra ca tính ngay; ngoài phạm vi: phải có lý do, CHT duyệt. Tăng ca: ra ca quá giờ hết ca (cài đặt được giờ ca, ngưỡng, làm tròn) thì ghi nội dung, CHT duyệt và có thể giảm số giờ. Đơn nghỉ phép: CHT duyệt (đơn của CHT do Giám đốc duyệt), thông báo ở chuông trong app. Dữ liệu: `projects/{id}.att`, `projects/{id}/attendance`, `projects/{id}/leaves`; máy chủ kiểm tra lại giờ, khoảng cách, người duyệt trong `firestore.rules` → **phải deploy rules** (TRIEN-KHAI-WEB.bat đã gồm). Mã nguồn: `lib/attendance.ts`, `lib/useAttendance.ts`, `pages/project/AttendancePage.tsx`, `components/{Notices,MapView,PunchReminder}.tsx`; bản đồ dùng `leaflet` + OpenStreetMap.
- App có cache offline (Firestore persistent cache) – xem được dữ liệu khi sóng yếu ở công trường.
- Gói miễn phí: Firebase Spark (50k lượt đọc/ngày) và R2 (10 GB, không tính phí băng thông tải xuống) đủ cho phòng 20–50 người.

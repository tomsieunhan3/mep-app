/** LÀM QUEN: tab chính của từng bộ phận, việc hằng ngày và hướng dẫn ngắn ở đầu mỗi tab. Sửa nội dung ở đây. */

/**
 * Tab hiện sẵn mặc định của từng bộ phận = những mục bộ phận đó lập / sửa / duyệt theo bảng phân quyền.
 * Giám đốc đổi được trong app (Mục khác → Chọn mục hiện sẵn), lưu ở config/tabs; phần đã đổi được ưu tiên hơn danh sách này.
 */
export const MAIN_TABS: Record<string, string[]> = {
  director: ['dailyReports', 'schedule', 'weeklyReports', 'timesheets', 'equip', 'projectContracts'],
  cht: ['timesheets', 'dailyReports', 'schedule', 'weeklyReports', 'tasks', 'materialRequests', 'transfers'],
  chp: ['timesheets', 'dailyReports', 'tasks', 'materialRequests', 'shopDrawings', 'qcInspections', 'records'],
  ktht: ['timesheets', 'dailyReports', 'weeklyReports', 'materialRequests', 'qcInspections', 'tasks', 'issues'],
  sd: ['timesheets', 'shopDrawings', 'materialRequests', 'rfis', 'issues', 'tasks'],
  qs: ['timesheets', 'projectContracts', 'boq', 'records', 'whDocs', 'tasks'],
  qc: ['timesheets', 'qcInspections', 'records', 'issues', 'tasks', 'documents'],
  kho: ['timesheets', 'whDocs', 'materialRequests', 'transfers', 'equip', 'tasks'],
  at: ['timesheets', 'safety', 'dailyReports', 'issues', 'tasks', 'documents'],
  tk: ['tasks', 'equip', 'transfers', 'weeklyReports', 'meetings', 'rfis'],
  hs: ['records', 'shopDrawings', 'projectContracts', 'rfis', 'documents', 'tasks'],
};
export const MAX_TABS = 8;

/** Thẻ "Việc hằng ngày" ở trang Việc của tôi: [tab, việc cần làm, giải thích một dòng] */
export const DAILY: Record<string, [string, string, string][]> = {
  cht: [['timesheets', 'Chấm công, duyệt công', 'Vào ca, ra ca; duyệt nghỉ phép và tăng ca'], ['overview', 'Xem nhân lực hôm nay', 'Từng hệ bao nhiêu người, ai chưa báo'], ['dailyReports', 'Duyệt báo cáo ngày', 'Duyệt thì khối lượng tự vào Tiến độ'], ['tasks', 'Giao việc', 'Giao cho từng người, có hạn hoàn thành']],
  chp: [['timesheets', 'Chấm công', 'Bấm Vào ca, cuối ngày bấm Ra ca'], ['overview', 'Xem nhân lực hôm nay', 'Từng hệ bao nhiêu người, ai chưa báo'], ['tasks', 'Giao việc', 'Giao cho từng người, có hạn hoàn thành'], ['materialRequests', 'Duyệt đề xuất vật tư', 'Kiểm tra rồi gửi phòng vật tư']],
  ktht: [['timesheets', 'Chấm công', 'Bấm Vào ca, cuối ngày bấm Ra ca'], ['overview', 'Báo nhân lực đầu giờ', 'Số người từng hệ, báo trước giờ chốt'], ['dailyReports', 'Viết báo cáo ngày', 'Cuối ngày: khối lượng, vướng mắc, ảnh'], ['materialRequests', 'Đề xuất vật tư', 'Lập phiếu, gửi Chỉ huy trưởng duyệt']],
  sd: [['timesheets', 'Chấm công', 'Bấm Vào ca, cuối ngày bấm Ra ca'], ['shopDrawings', 'Cập nhật bản vẽ', 'Thêm bản vẽ, đổi revision và trạng thái'], ['issues', 'Hỏi vướng mắc', 'Chọn người trả lời và hạn'], ['tasks', 'Việc được giao', 'Nhận việc, làm xong bấm Báo xong']],
  qs: [['timesheets', 'Chấm công', 'Bấm Vào ca, cuối ngày bấm Ra ca'], ['projectContracts', 'Hợp đồng, BOQ', 'Tải hợp đồng, bóc tách, báo cáo giá trị'], ['boq', 'Khối lượng', 'Hợp đồng và thực hiện từng hạng mục'], ['tasks', 'Việc được giao', 'Nhận việc, làm xong bấm Báo xong']],
  qc: [['timesheets', 'Chấm công', 'Bấm Vào ca, cuối ngày bấm Ra ca'], ['qcInspections', 'Nghiệm thu', 'Kết luận Đạt hoặc Không đạt, kèm biên bản'], ['records', 'Hồ sơ trình duyệt', 'Lập hồ sơ, theo dõi đến khi được duyệt'], ['tasks', 'Việc được giao', 'Nhận việc, làm xong bấm Báo xong']],
  kho: [['timesheets', 'Chấm công', 'Bấm Vào ca, cuối ngày bấm Ra ca'], ['whDocs', 'Nhập kho, bàn giao', 'Vật tư vào, ra đều lập phiếu'], ['materialRequests', 'Nhập theo đề xuất', 'Mở đề xuất đã duyệt, phiếu tự điền'], ['transfers', 'Luân chuyển vật tư', 'Chuyển sang dự án khác, nhận hàng đến']],
  at: [['timesheets', 'Chấm công', 'Bấm Vào ca, cuối ngày bấm Ra ca'], ['safety', 'Viết nhật ký an toàn', 'Mỗi ngày một bản, gửi duyệt'], ['issues', 'Hỏi vướng mắc', 'Chọn người trả lời và hạn'], ['tasks', 'Việc được giao', 'Nhận việc, làm xong bấm Báo xong']],
  tk: [['equip', 'Cấp phát thiết bị', 'Lập biên bản bàn giao, chờ người nhận xác nhận'], ['transfers', 'Phiếu luân chuyển', 'Xem, in và lưu phiếu của dự án'], ['tasks', 'Giao và theo dõi việc', 'Việc Giám đốc yêu cầu'], ['meetings', 'Biên bản họp', 'Lập trên app hoặc in trống để viết tay']],
  hs: [['records', 'Hồ sơ trình duyệt', 'Lập hồ sơ, cập nhật phản hồi'], ['shopDrawings', 'Sổ bản vẽ', 'Revision, trạng thái và file'], ['projectContracts', 'Hợp đồng, phụ lục', 'Tải file vào đúng mục'], ['rfis', 'Sổ công văn', 'Công văn đến, đi, người xử lý']],
  other: [['timesheets', 'Chấm công', 'Bấm Vào ca, cuối ngày bấm Ra ca'], ['tasks', 'Việc được giao', 'Nhận việc, làm xong bấm Báo xong'], ['documents', 'Tài liệu dự án', 'Bản vẽ, tiêu chuẩn, biện pháp thi công'], ['issues', 'Hỏi vướng mắc', 'Chọn người trả lời và hạn']],
};

/** Hướng dẫn ngắn đầu tab: mục này để làm gì + các bước */
export const HELP: Record<string, { what: string; steps: string[] }> = {
  tasks: { what: 'Việc giao cho từng người, có hạn và kết quả.', steps: ['Người được giao bấm Nhận việc.', 'Làm xong bấm Báo xong, ghi kết quả.', 'Chỉ huy bấm Xác nhận xong hoặc Yêu cầu làm lại.'] },
  timesheets: { what: 'Chấm công bằng vị trí điện thoại, xin nghỉ và bảng công tháng.', steps: ['Đứng trong dự án, bấm Vào ca; cuối ngày bấm Ra ca.', 'Ở ngoài dự án thì bấm Chấm công ngoài dự án, ghi lý do để được duyệt.', 'Xin nghỉ ở mục Đơn nghỉ phép.', 'Cuối tháng vào Bảng công tháng, bấm Lấy từ chấm công rồi Gửi duyệt.'] },
  dailyReports: { what: 'Mỗi kỹ sư báo cáo hệ mình phụ trách, app tự gộp thành báo cáo chung.', steps: ['Đầu giờ: bấm Báo nhân lực ở trang Tổng quan.', 'Cuối ngày: mở lại bản đó, ghi khối lượng, vướng mắc, kế hoạch ngày mai.', 'Thêm ảnh thi công rồi bấm Gửi duyệt.', 'Chỉ huy trưởng duyệt thì khối lượng tự cộng vào Tiến độ.'] },
  safety: { what: 'Nhật ký an toàn mỗi ngày và các lỗi an toàn cần khắc phục.', steps: ['Cán bộ an toàn bấm Viết nhật ký, đánh giá đủ các mục rồi Gửi duyệt.', 'Lỗi cần người sửa thì bấm Ghi tồn tại, chọn người và hạn.', 'Người được giao sửa xong bấm Đã khắc phục.', 'Cán bộ an toàn kiểm tra rồi đóng.'] },
  schedule: { what: 'Kế hoạch và khối lượng đã làm của từng công việc.', steps: ['Chỉ huy trưởng nhập từ MS Project hoặc thêm từng công việc.', 'Khối lượng tự cập nhật khi báo cáo ngày được duyệt.', 'Xem dạng bảng hoặc biểu đồ Gantt; việc chậm được đánh dấu.'] },
  weeklyReports: { what: 'Báo cáo tuần, tháng app tự tính từ Tiến độ.', steps: ['Chọn tuần hoặc tháng.', 'Hạng mục chậm phải ghi lý do.', 'Bấm Gửi CHT xác nhận, rồi in nếu cần.'] },
  issues: { what: 'Nơi hỏi và trả lời vướng mắc kỹ thuật, không bị trôi như nhắn tin.', steps: ['Bấm Thêm mới, chọn người trả lời và hạn.', 'Người được hỏi bấm Trả lời.', 'Người hỏi bấm Đóng nếu đã rõ, hoặc Hỏi lại.'] },
  shopDrawings: { what: 'Sổ bản vẽ thi công: revision, trạng thái và file.', steps: ['Bấm Thêm mới cho từng bản vẽ, đính kèm PDF hoặc DWG.', 'Nộp tư vấn giám sát thì đổi trạng thái và ghi ngày nộp.', 'Bị yêu cầu sửa thì tăng revision, tải file mới.'] },
  boq: { what: 'Khối lượng hợp đồng và khối lượng thực hiện từng hạng mục.', steps: ['Bấm Thêm mới, nhập khối lượng hợp đồng và đơn giá.', 'Cập nhật khối lượng thực hiện theo từng đợt.'] },
  qcInspections: { what: 'Nghiệm thu công việc, vật liệu và hồ sơ khối lượng, thanh toán.', steps: ['Bấm Thêm mới cho hạng mục cần nghiệm thu.', 'QC kiểm tra, đính kèm biên bản và ảnh.', 'Bấm Đạt hoặc Không đạt – NCR.', 'Sửa xong bấm Báo đã khắc phục để kiểm tra lại.'] },
  records: { what: 'Hồ sơ pháp lý, đệ trình và nghiệm thu, từ lúc lập đến khi được duyệt.', steps: ['Chọn nhóm, bấm Thêm hồ sơ và đính kèm file.', 'Hồ sơ đệ trình, nghiệm thu: bấm Trình nội bộ để chỉ huy đồng ý.', 'Có phản hồi của tư vấn giám sát, chủ đầu tư thì cập nhật kết quả.'] },
  materialRequests: { what: 'Từ lúc xin vật tư đến khi vật tư tới tay tổ đội.', steps: ['Bấm Lập đề xuất, nhập từng dòng hoặc đọc từ file Excel.', 'Bấm Gửi chỉ huy trưởng duyệt.', 'Duyệt xong, phiếu gửi phòng vật tư.', 'Vật tư về, kho nhập và bàn giao ngay từ phiếu này.'] },
  whDocs: { what: 'Vật tư vào, ra đều lập phiếu; app tự tính tồn kho.', steps: ['Lần đầu: vào Danh mục & tổ đội, bấm Nhập từ file Excel.', 'Hàng về: Nhập vật tư về. Giao tổ đội: Bàn giao tổ đội.', 'In phiếu, lấy chữ ký rồi tải bản ký lên.', 'Xem còn bao nhiêu ở Xuất nhập tồn.'] },
  transfers: { what: 'Chuyển vật tư từ dự án này sang dự án khác.', steps: ['Kho bên giao bấm Lập phiếu luân chuyển, chọn dự án nhận.', 'Chỉ huy trưởng bên giao duyệt, tồn kho tự trừ.', 'In phiếu đi cùng hàng.', 'Kho bên nhận bấm Nhận vật tư, ghi số thực nhận.'] },
  equip: { what: 'Xin laptop, dụng cụ, đồ bảo hộ cho cán bộ.', steps: ['Bấm Đề xuất trang thiết bị, ghi lý do và người nhận.', 'Chỉ huy trưởng duyệt, rồi Giám đốc duyệt và giao thư ký.', 'Thư ký lập biên bản bàn giao.', 'Người nhận bấm Xác nhận đã nhận đủ.'] },
  rfis: { what: 'Sổ công văn đến, đi và RFI.', steps: ['Bấm Thêm mới, đính kèm bản quét, chọn người xử lý và hạn.', 'Người xử lý bấm Nhận xử lý.', 'Xong bấm Đã xử lý và ghi kết quả.'] },
  meetings: { what: 'Biên bản họp hiện trường, việc sau họp tự thành Giao việc.', steps: ['Bấm Lập biên bản họp, hoặc In biên bản trống để viết tay.', 'Ghi nội dung từng hệ và việc cần làm.', 'In, ký rồi tải bản ký lên.'] },
  projectContracts: { what: 'Hợp đồng và phụ lục kỹ thuật để các bộ phận tra cứu.', steps: ['Chọn hợp đồng, bấm tên file để xem ngay trên app.', 'QS hoặc cán bộ hồ sơ bấm Thêm hợp đồng, rồi tải từng file vào đúng mục.', 'Phần giá trị chỉ người được cấp quyền mới thấy.'] },
  documents: { what: 'Bản vẽ thiết kế, tiêu chuẩn, biện pháp thi công, hoàn công.', steps: ['Bấm tên file để xem.', 'Bấm Thêm mới, chọn danh mục và tải file lên.'] },
};

/** Mục con và từ hay dùng cho ô "Tìm mục": [tab, tham số trên địa chỉ, tên hiện ra, từ khóa thêm, điều kiện] */
export const SUBS: [string, string, string, string, ('quota' | 'contract' | 'seeAll' | 'manage')?][] = [
  ['overview', '', 'Báo nhân lực, nhân lực từng hệ', 'quân số số người công nhân'],
  ['timesheets', 'punch', 'Vào ca, ra ca', 'điểm danh chấm công tăng ca'], ['timesheets', 'leave', 'Đơn nghỉ phép', 'xin nghỉ nghỉ ốm'], ['timesheets', 'month', 'Bảng công tháng', 'lương tổng hợp công'], ['timesheets', 'track', 'Theo dõi chấm công', 'duyệt công ai chưa chấm', 'seeAll'], ['timesheets', 'set', 'Cài đặt chấm công', 'vị trí giờ vào ca bán kính', 'manage'],
  ['safety', 'log', 'Nhật ký an toàn', 'ATLĐ bảo hộ họp đầu giờ'], ['safety', 'haz', 'Tồn tại an toàn', 'lỗi vi phạm khắc phục'],
  ['whDocs', 'overview', 'Tổng quan kho', ''], ['whDocs', 'Nhập', 'Nhập vật tư về', 'nhập kho phiếu nhập CO CQ'], ['whDocs', 'Xuất', 'Bàn giao tổ đội', 'xuất kho phiếu xuất cấp vật tư'], ['whDocs', 'Hoàn trả', 'Hoàn trả vật tư', 'trả kho'], ['whDocs', 'Hao hụt', 'Hao hụt, kiểm kê kho', 'mất hỏng đếm kho'], ['whDocs', 'stock', 'Xuất nhập tồn', 'tồn kho còn bao nhiêu'], ['whDocs', 'hold', 'Vật tư tại tổ đội', 'tổ đội đang giữ'], ['whDocs', 'lookup', 'Tra cứu, thống kê kho', 'lịch sử vật tư'], ['whDocs', 'quota', 'Định mức theo tầng', 'bóc vật tư', 'quota'], ['whDocs', 'contract', 'Khối lượng vật tư hợp đồng', 'vượt hợp đồng', 'contract'], ['whDocs', 'catalog', 'Danh mục vật tư, tổ đội, nhà cung cấp', 'mã vật tư thêm tổ đội nhập dữ liệu từ file Excel NCC'],
  ['qcInspections', 'qc', 'Nghiệm thu, NCR', 'biên bản nghiệm thu không đạt'], ['qcInspections', 'pay', 'Hồ sơ khối lượng, thanh toán', 'giai đoạn quyết toán'],
  ['projectContracts', '', 'BOQ, bóc tách, báo cáo giá trị', 'phụ lục PL03 PL06 thanh toán'], ['records', '', 'Hồ sơ pháp lý, đệ trình', 'trình duyệt vật liệu TVGS'], ['schedule', '', 'MS Project, biểu đồ Gantt', 'kế hoạch khối lượng'], ['equip', '', 'Laptop, bộ đàm, đồ bảo hộ', 'cấp phát bàn giao thiết bị'], ['transfers', '', 'Chuyển vật tư sang dự án khác', 'điều chuyển'], ['documents', '', 'Bản vẽ thiết kế, biện pháp thi công', 'tiêu chuẩn hoàn công'], ['rfis', '', 'Công văn đến, đi', 'RFI văn bản'],
];

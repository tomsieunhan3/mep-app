/**
 * ==========================================================
 *  CẤU HÌNH PHÂN HỆ (MODULES)
 *  Mỗi phân hệ = 1 bảng dữ liệu trong dự án. Giao diện danh sách,
 *  form nhập liệu, lọc, đính kèm file R2... được
 *  sinh TỰ ĐỘNG từ cấu hình dưới đây.
 *
 *  ➜ Thêm phân hệ mới: copy 1 khối, đổi key/label/fields là xong.
 *  ➜ Thêm cột: thêm 1 phần tử vào `fields`.
 *  Kiểu trường hỗ trợ: text | textarea | number | currency | date |
 *                      select | user | files
 * ==========================================================
 */
import type { LucideIcon } from 'lucide-react';
import {
  FileSignature, LockKeyhole,
  UserCheck, HardHat, ListChecks, NotebookPen, ChartGantt, CalendarRange, DraftingCompass, PackagePlus, Calculator,
  Laptop, Truck, ShieldAlert, ShieldCheck, Warehouse, FolderOpen, MessageSquareWarning, HelpCircle, BookOpenCheck, Users2, CalendarCheck,
} from 'lucide-react';

export type FieldType = 'text' | 'textarea' | 'number' | 'currency' | 'date' | 'select' | 'user' | 'files' | 'ref';

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: string[];
  /** hiển thị trên bảng danh sách */
  table?: boolean;
  /** chiếm cả dòng trong form */
  full?: boolean;
  placeholder?: string;
  default?: unknown;
  /** type 'ref': liên kết tới bản ghi của phân hệ khác trong cùng dự án */
  ref?: { module: string; label: (r: Record<string, any>) => string; filter?: (r: Record<string, any>) => boolean; multi?: boolean };
  /** trường chỉ hiện trong form/chi tiết, không lưu vào tìm kiếm */
  help?: string;
}

export interface ComputedDef {
  key: string;
  label: string;
  type: 'number' | 'currency';
  fn: (r: Record<string, any>) => number;
}

export interface AggregateDef {
  label: string;
  groupBy: string[];   // các trường gom nhóm
  valueField: string;  // trường số lượng
  negativeWhen?: { field: string; values: string[] }; // VD: type = 'Xuất' thì trừ
  unitField?: string;
}

export type PermAction = 'view' | 'create' | 'edit' | 'delete' | 'approve';

/** Nhóm menu theo bộ phận (thanh bên trái). Thứ tự ở đây = thứ tự trên menu. */
export type GroupKey = 'mine' | 'field' | 'shop' | 'qs' | 'qc' | 'store' | 'docs';
export const GROUPS: { key: GroupKey; label: string; icon: LucideIcon }[] = [
  { key: 'mine', label: 'Của tôi', icon: UserCheck },
  { key: 'field', label: 'Hiện trường', icon: HardHat },
  { key: 'shop', label: 'Shop drawing', icon: DraftingCompass },
  { key: 'qs', label: 'QS – Khối lượng', icon: Calculator },
  { key: 'qc', label: 'QC – Nghiệm thu', icon: ShieldCheck },
  { key: 'store', label: 'Vật tư & Kho', icon: Warehouse },
  { key: 'docs', label: 'Hồ sơ', icon: FolderOpen },
];

/** Ngữ cảnh để quyết định nút thao tác nào hiện ra với người đang xem */
export interface ActionCtx { uid: string; isAssignee: boolean; isCreator: boolean; canEdit: boolean; canApprove: boolean }
/** Nút chuyển trạng thái (quy trình). VD: Nhận việc, Báo xong, Duyệt, Trả lại... */
export interface ActionDef {
  key: string;
  label: string;
  to: string; // trạng thái mới
  tone?: 'primary' | 'secondary' | 'danger';
  when: (r: Record<string, any>, c: ActionCtx) => boolean;
  /** yêu cầu nhập ghi chú, lưu vào trường `field` */
  note?: { field: string; label: string; required?: boolean };
}

export interface ModuleDef {
  key: string;
  label: string;
  group: GroupKey;
  /** nút quy trình hiện trong chi tiết bản ghi và trang Việc của tôi */
  actions?: ActionDef[];
  /** màn hình riêng (không dùng bảng tự sinh): tiến độ, báo cáo ngày, báo cáo tuần */
  custom?: 'schedule' | 'dailyReports' | 'weeklyReports' | 'warehouse' | 'meetings' | 'timesheets' | 'materialRequests' | 'submittals' | 'qcPay' | 'contracts' | 'safety' | 'transfers' | 'equip';
  /** không hiện thành tab riêng (dùng bên trong màn hình khác), vẫn có dòng trong bảng Phân quyền */
  hidden?: boolean;
  /** số hiệu tự sinh khi tạo mới, VD { field: 'no', prefix: 'VM-' } → VM-001 */
  autoNo?: { field: string; prefix: string; digits?: number };
  /** người được giao (trường assignee) dù không có quyền Sửa vẫn được cập nhật các trường này… */
  assigneeFields?: string[];
  /** …và chỉ được chuyển sang các trạng thái này */
  assigneeStatuses?: string[];
  description: string;
  icon: LucideIcon;
  fields: FieldDef[];
  /** trường trạng thái (select) – hiện màu & dùng cho duyệt */
  statusField?: string;
  statusColors?: Record<string, string>;
  /** các trạng thái cần quyền "Duyệt" mới được chuyển sang */
  approvalStatuses?: string[];
  computed?: ComputedDef[];
  aggregate?: AggregateDef;
  /** trường tiêu đề hiển thị khi xem chi tiết */
  titleField: string;
  defaultPermissions: Record<PermAction, string[]>;
}

const ALL = ['chp', 'ktht', 'sd', 'qs', 'qc', 'kho'];

/**
 * Quyền mặc định của các vai trò thêm sau (thư ký, cán bộ hồ sơ, cán bộ an toàn): v = Xem, c = Thêm, e = Sửa. Không có quyền Xóa, Duyệt và
 * KHÔNG xem được giá trị (boq, contractFinance, boqSplit) – Giám đốc tự tick ở trang Phân quyền nếu cần.
 */
export const ROLE_DEFAULTS: Record<'tk' | 'hs' | 'at', Record<string, string>> = {
  tk: { tasks: 'vce', dailyReports: 'v', schedule: 'v', weeklyReports: 'vce', shopDrawings: 'v', rfis: 'vce', materialRequests: 'v', qcInspections: 'v', issues: 'vc', records: 'v', meetings: 'vce', timesheets: 'vc', projectContracts: 'v', documents: 'vce', safety: 'v', transfers: 'v', equip: 'vce' },
  hs: { tasks: 'v', dailyReports: 'v', schedule: 'v', weeklyReports: 'v', shopDrawings: 'vce', rfis: 'vce', qcInspections: 'v', issues: 'vc', records: 'vce', meetings: 'v', timesheets: 'c', projectContracts: 'vce', documents: 'vce', safety: 'v', equip: 'vc' },
  at: { safety: 'vce', tasks: 'v', dailyReports: 'v', schedule: 'v', weeklyReports: 'v', rfis: 'v', issues: 'vc', meetings: 'v', timesheets: 'c', projectContracts: 'v', documents: 'vc', equip: 'vc' },
};
export const RECORD_TYPES = ['Pháp lý', 'Đệ trình vật liệu', 'Vật liệu đầu vào', 'Công việc xây dựng', 'Phát sinh', 'Thanh toán', 'Quyết toán'];
const CHECK = ['Không yêu cầu', 'Còn thiếu', 'Đã có'];
/** Danh sách hệ mặc định. Danh sách thực tế cài đặt ở trang Phân quyền (config/systems) –
 *  khi tải về, mảng SYSTEMS được cập nhật tại chỗ (xem lib/systems.ts) nên mọi ô chọn "Hệ" dùng chung. */
export const DEFAULT_SYSTEMS = ['Điện', 'Điện nhẹ (ELV)', 'Cấp thoát nước', 'HVAC – Điều hòa thông gió', 'PCCC', 'Khác'];
export const SYSTEMS: string[] = [...DEFAULT_SYSTEMS];

const C = {
  gray: 'bg-slate-100 text-slate-700',
  blue: 'bg-blue-100 text-blue-700',
  amber: 'bg-amber-100 text-amber-800',
  green: 'bg-emerald-100 text-emerald-700',
  red: 'bg-rose-100 text-rose-700',
  violet: 'bg-violet-100 text-violet-700',
};

export const MODULES: ModuleDef[] = [
  {
    key: 'tasks',
    label: 'Giao việc',
    group: 'mine',
    description: 'Giao việc cho từng người: nhận việc → báo xong → chỉ huy xác nhận hoặc yêu cầu làm lại',
    icon: ListChecks,
    titleField: 'title',
    statusField: 'status',
    statusColors: { 'Đã giao': C.gray, 'Đã nhận': C.blue, 'Đã báo xong': C.amber, 'Hoàn thành': C.green, 'Làm lại': C.red, 'Tạm dừng': C.violet },
    approvalStatuses: ['Hoàn thành'],
    fields: [
      { key: 'title', label: 'Công việc', type: 'text', required: true, table: true, full: true },
      { key: 'assignee', label: 'Người thực hiện', type: 'user', required: true, table: true },
      { key: 'priority', label: 'Ưu tiên', type: 'select', options: ['Thấp', 'Trung bình', 'Cao', 'Khẩn'], default: 'Trung bình', table: true },
      { key: 'startDate', label: 'Bắt đầu', type: 'date' },
      { key: 'dueDate', label: 'Hạn hoàn thành', type: 'date', table: true },
      { key: 'status', label: 'Trạng thái', type: 'select', options: ['Đã giao', 'Đã nhận', 'Đã báo xong', 'Hoàn thành', 'Làm lại', 'Tạm dừng'], default: 'Đã giao', table: true },
      { key: 'description', label: 'Mô tả / Yêu cầu', type: 'textarea', full: true },
      { key: 'result', label: 'Kết quả thực hiện', type: 'textarea', full: true },
      { key: 'redoReason', label: 'Lý do yêu cầu làm lại', type: 'textarea', full: true },
      { key: 'files', label: 'File đính kèm', type: 'files', full: true },
    ],
    actions: [
      { key: 'accept', label: 'Nhận việc', to: 'Đã nhận', when: (r, c) => c.isAssignee && ['Đã giao', 'Làm lại', 'Mới'].includes(r.status) },
      { key: 'done', label: 'Báo xong', to: 'Đã báo xong', when: (r, c) => c.isAssignee && ['Đã nhận', 'Đang làm'].includes(r.status),
        note: { field: 'result', label: 'Kết quả thực hiện', required: true } },
      { key: 'confirm', label: 'Xác nhận xong', to: 'Hoàn thành', when: (r, c) => c.canApprove && r.status === 'Đã báo xong' },
      { key: 'redo', label: 'Yêu cầu làm lại', to: 'Làm lại', tone: 'danger', when: (r, c) => c.canApprove && r.status === 'Đã báo xong',
        note: { field: 'redoReason', label: 'Lý do làm lại', required: true } },
    ],
    assigneeFields: ['status', 'result'],
    assigneeStatuses: ['Đã nhận', 'Đã báo xong'],
    defaultPermissions: { view: ALL, create: ['chp'], edit: ['chp'], delete: [], approve: ['chp'] },
  },
  {
    key: 'dailyReports',
    label: 'Báo cáo ngày',
    group: 'field',
    custom: 'dailyReports',
    description: 'Mỗi cán bộ kỹ thuật báo cáo hệ mình phụ trách: quân số, khối lượng theo tiến độ, vướng mắc, ảnh thi công. Tự gộp thành báo cáo ngày tổng hợp; CHT duyệt thì khối lượng ghi vào Tiến độ',
    icon: NotebookPen,
    titleField: 'date',
    statusField: 'status',
    statusColors: { 'Nháp': C.gray, 'Chờ duyệt': C.amber, 'Đã duyệt': C.green, 'Trả lại': C.red },
    approvalStatuses: ['Đã duyệt', 'Trả lại'],
    fields: [],
    defaultPermissions: { view: ['chp', 'ktht', 'qc', 'qs'], create: ['chp', 'ktht'], edit: ['chp'], delete: [], approve: [] },
  },
  {
    // hai loại bản ghi: nhật ký ngày (kind 'log') và tồn tại an toàn (kind 'haz')
    key: 'safety',
    label: 'An toàn',
    group: 'field',
    custom: 'safety',
    description: 'Cán bộ an toàn viết nhật ký an toàn hằng ngày gửi Chỉ huy trưởng duyệt; ghi tồn tại an toàn, giao người khắc phục và theo dõi đến khi đóng',
    icon: ShieldAlert,
    titleField: 'title',
    statusField: 'status',
    statusColors: { 'Nháp': C.gray, 'Chờ duyệt': C.amber, 'Đã duyệt': C.green, 'Trả lại': C.red, 'Mở': C.red, 'Đã khắc phục': C.amber, 'Đóng': C.green },
    approvalStatuses: ['Đã duyệt', 'Trả lại'],
    assigneeFields: ['status', 'result'],
    assigneeStatuses: ['Đã khắc phục'],
    fields: [],
    defaultPermissions: { view: ALL, create: ['chp'], edit: ['chp'], delete: [], approve: ['chp'] },
  },
  {
    key: 'schedule',
    label: 'Tiến độ thi công',
    group: 'field',
    custom: 'schedule',
    description: 'Kế hoạch & thực hiện theo hệ, tầng/zone, tổ đội; Gantt; nhập từ MS Project',
    icon: ChartGantt,
    titleField: 'name',
    fields: [],
    defaultPermissions: { view: ['chp', 'ktht', 'sd', 'qs', 'qc'], create: [], edit: [], delete: [], approve: [] },
  },
  {
    key: 'weeklyReports',
    label: 'Báo cáo tuần / tháng',
    group: 'field',
    custom: 'weeklyReports',
    description: 'Khối lượng trong kỳ, lũy kế, % so kế hoạch; hạng mục chậm bắt buộc ghi lý do; CHT xác nhận',
    icon: CalendarRange,
    titleField: 'from',
    statusField: 'status',
    statusColors: { 'Nháp': C.gray, 'Đã gửi': C.amber, 'Đã xác nhận': C.green },
    approvalStatuses: ['Đã xác nhận'],
    fields: [],
    defaultPermissions: { view: ['chp', 'ktht', 'sd', 'qs', 'qc'], create: ['chp', 'ktht'], edit: ['chp', 'ktht'], delete: [], approve: [] },
  },
  {
    key: 'shopDrawings',
    label: 'Shop drawing',
    group: 'shop',
    description: 'Quản lý bản vẽ thi công, revision và trạng thái phê duyệt',
    icon: DraftingCompass,
    titleField: 'title',
    statusField: 'status',
    statusColors: { 'Đang triển khai': C.gray, 'Đã nộp TVGS': C.blue, 'Yêu cầu sửa': C.red, 'Phê duyệt': C.green, 'Phê duyệt có ý kiến': C.amber },
    approvalStatuses: ['Phê duyệt', 'Phê duyệt có ý kiến'],
    fields: [
      { key: 'code', label: 'Mã bản vẽ', type: 'text', required: true, table: true },
      { key: 'title', label: 'Tên bản vẽ', type: 'text', required: true, table: true },
      { key: 'system', label: 'Hệ thống', type: 'select', options: SYSTEMS, table: true },
      { key: 'revision', label: 'Revision', type: 'text', default: 'R0', table: true },
      { key: 'submitDate', label: 'Ngày nộp', type: 'date', table: true },
      { key: 'status', label: 'Trạng thái', type: 'select', options: ['Đang triển khai', 'Đã nộp TVGS', 'Yêu cầu sửa', 'Phê duyệt', 'Phê duyệt có ý kiến'], default: 'Đang triển khai', table: true },
      { key: 'drafter', label: 'Người triển khai', type: 'user' },
      { key: 'comments', label: 'Ý kiến TVGS / Chủ đầu tư', type: 'textarea', full: true },
      { key: 'files', label: 'File bản vẽ (PDF/DWG)', type: 'files', full: true },
    ],
    defaultPermissions: { view: ['chp', 'sd', 'ktht', 'qc'], create: ['chp', 'sd'], edit: ['chp', 'sd'], delete: ['chp'], approve: ['chp'] },
  },
  {
    key: 'rfis',
    label: 'Công văn / RFI',
    group: 'docs',
    description: 'Sổ công văn đến / đi và RFI: người xử lý nhận xử lý → đã xử lý (ghi kết quả); đính kèm bản scan',
    icon: MessageSquareWarning,
    titleField: 'subject',
    statusField: 'status',
    statusColors: { 'Chờ xử lý': C.amber, 'Đang xử lý': C.blue, 'Đã xử lý': C.green, 'Đóng': C.gray, 'Đã gửi': C.blue, 'Đã trả lời': C.green, 'Quá hạn': C.red },
    fields: [
      { key: 'number', label: 'Số công văn', type: 'text', required: true, table: true },
      { key: 'direction', label: 'Loại', type: 'select', options: ['Công văn đến', 'Công văn đi', 'RFI'], default: 'Công văn đến', table: true },
      { key: 'sentDate', label: 'Ngày', type: 'date', table: true },
      { key: 'party', label: 'Nơi gửi / nhận', type: 'text', table: true },
      { key: 'subject', label: 'Trích yếu', type: 'text', required: true, table: true, full: true },
      { key: 'assignee', label: 'Người xử lý', type: 'user', table: true },
      { key: 'replyDue', label: 'Hạn xử lý', type: 'date', table: true },
      { key: 'status', label: 'Trạng thái', type: 'select', options: ['Chờ xử lý', 'Đang xử lý', 'Đã xử lý', 'Đóng'], default: 'Chờ xử lý', table: true },
      { key: 'answer', label: 'Kết quả xử lý', type: 'textarea', full: true },
      { key: 'files', label: 'Bản scan / file đính kèm', type: 'files', full: true },
    ],
    actions: [
      { key: 'take', label: 'Nhận xử lý', to: 'Đang xử lý', when: (r, c) => c.isAssignee && r.status === 'Chờ xử lý' },
      { key: 'done', label: 'Đã xử lý', to: 'Đã xử lý', when: (r, c) => (c.isAssignee || c.canEdit) && ['Chờ xử lý', 'Đang xử lý'].includes(r.status),
        note: { field: 'answer', label: 'Kết quả xử lý', required: true } },
      { key: 'close', label: 'Đóng', to: 'Đóng', tone: 'secondary', when: (r, c) => c.canEdit && r.status === 'Đã xử lý' },
    ],
    assigneeFields: ['status', 'answer'],
    assigneeStatuses: ['Đang xử lý', 'Đã xử lý'],
    defaultPermissions: { view: ['chp', 'ktht', 'sd', 'qs', 'qc'], create: ['chp', 'ktht', 'sd', 'qs'], edit: ['chp'], delete: ['chp'], approve: [] },
  },
  {
    key: 'materialRequests',
    label: 'Đề xuất vật tư',
    group: 'store',
    custom: 'materialRequests',
    description: 'Bảng đề xuất khối lượng vật tư: CBKT lập → CHT duyệt → gửi phòng vật tư → vật tư về → bàn giao tổ đội',
    icon: PackagePlus,
    titleField: 'no',
    statusField: 'status',
    statusColors: { 'Mới lập': C.gray, 'Chờ duyệt': C.amber, 'Đã gửi': C.green, 'Đã hủy': C.gray },
    approvalStatuses: ['Đã gửi'],
    fields: [],
    defaultPermissions: { view: ['chp', 'ktht', 'sd', 'qs', 'kho'], create: ['chp', 'ktht', 'sd'], edit: ['chp', 'kho'], delete: ['chp'], approve: ['chp'] },
  },
  {
    key: 'boq',
    label: 'Khối lượng – QS',
    group: 'qs',
    description: 'Khối lượng hợp đồng, khối lượng thực hiện, giá trị nghiệm thu thanh toán',
    icon: Calculator,
    titleField: 'description',
    fields: [
      { key: 'itemCode', label: 'Mã hạng mục', type: 'text', table: true },
      { key: 'description', label: 'Diễn giải', type: 'text', required: true, table: true, full: true },
      { key: 'system', label: 'Hệ thống', type: 'select', options: SYSTEMS, table: true },
      { key: 'unit', label: 'ĐVT', type: 'text', table: true },
      { key: 'contractQty', label: 'KL hợp đồng', type: 'number', table: true },
      { key: 'doneQty', label: 'KL thực hiện', type: 'number', table: true },
      { key: 'unitPrice', label: 'Đơn giá', type: 'currency', table: true },
      { key: 'period', label: 'Đợt thanh toán', type: 'text' },
      { key: 'files', label: 'Hồ sơ đính kèm', type: 'files', full: true },
    ],
    computed: [
      { key: 'doneValue', label: 'Giá trị thực hiện', type: 'currency', fn: (r) => (Number(r.doneQty) || 0) * (Number(r.unitPrice) || 0) },
      { key: 'percent', label: '% hoàn thành', type: 'number', fn: (r) => (r.contractQty ? Math.round(((Number(r.doneQty) || 0) / Number(r.contractQty)) * 1000) / 10 : 0) },
    ],
    defaultPermissions: { view: ['chp', 'qs'], create: ['qs'], edit: ['qs'], delete: ['qs'], approve: [] },
  },
  {
    key: 'qcInspections',
    label: 'Nghiệm thu & thanh toán',
    group: 'qc',
    // màn hình riêng: 2 phần – Nghiệm thu – QC (bảng dưới) + Khối lượng & thanh toán (hồ sơ nhóm 'thanhtoan' của phân hệ records)
    custom: 'qcPay',
    description: 'Nghiệm thu vật liệu, công việc, thử áp, đo cách điện, chạy thử; NCR · Hồ sơ khối lượng & thanh toán (giai đoạn, quyết toán)',
    icon: ShieldCheck,
    titleField: 'item',
    statusField: 'result',
    statusColors: { 'Chờ nghiệm thu': C.amber, 'Đạt': C.green, 'Không đạt – NCR': C.red, 'Đã khắc phục': C.blue },
    approvalStatuses: ['Đạt'],
    fields: [
      { key: 'item', label: 'Hạng mục nghiệm thu', type: 'text', required: true, table: true, full: true },
      { key: 'type', label: 'Loại', type: 'select', options: ['Vật liệu đầu vào', 'Công việc xây lắp', 'Thử áp lực', 'Đo cách điện / tiếp địa', 'Chạy thử – T&C', 'Giai đoạn'], table: true },
      { key: 'system', label: 'Hệ thống', type: 'select', options: SYSTEMS, table: true },
      { key: 'location', label: 'Vị trí', type: 'text', table: true },
      { key: 'date', label: 'Ngày nghiệm thu', type: 'date', table: true },
      { key: 'result', label: 'Kết quả', type: 'select', options: ['Chờ nghiệm thu', 'Đạt', 'Không đạt – NCR', 'Đã khắc phục'], default: 'Chờ nghiệm thu', table: true },
      { key: 'notes', label: 'Ghi chú / Nội dung NCR', type: 'textarea', full: true },
      { key: 'files', label: 'Biên bản, hình ảnh', type: 'files', full: true },
    ],
    actions: [
      { key: 'pass', label: 'Đạt', to: 'Đạt', when: (r, c) => c.canApprove && ['Chờ nghiệm thu', 'Đã khắc phục'].includes(r.result) },
      { key: 'fail', label: 'Không đạt – NCR', to: 'Không đạt – NCR', tone: 'danger', when: (r, c) => c.canApprove && ['Chờ nghiệm thu', 'Đã khắc phục'].includes(r.result),
        note: { field: 'notes', label: 'Nội dung không đạt / NCR', required: true } },
      { key: 'fixed', label: 'Báo đã khắc phục', to: 'Đã khắc phục', when: (r, c) => c.canEdit && r.result === 'Không đạt – NCR',
        note: { field: 'fixNote', label: 'Nội dung đã khắc phục' } },
    ],
    defaultPermissions: { view: ['chp', 'qc', 'ktht'], create: ['qc', 'ktht'], edit: ['qc'], delete: ['qc'], approve: ['qc', 'chp'] },
  },
  {
    key: 'whDocs',
    label: 'Kho dự án',
    group: 'store',
    custom: 'warehouse',
    description: 'Nhập kho (CO/CQ, nghiệm thu đầu vào), bàn giao tổ đội, hoàn trả, hao hụt, kiểm kê, xuất nhập tồn, tra cứu',
    icon: Warehouse,
    titleField: 'no',
    fields: [],
    defaultPermissions: { view: ['chp', 'kho', 'qs', 'ktht'], create: ['kho'], edit: ['kho'], delete: ['kho'], approve: [] },
  },
  {
    // lưu ở projects/{id}/transfers (xem lib/flows.ts), không dùng collection items
    key: 'transfers',
    label: 'Luân chuyển vật tư',
    group: 'store',
    custom: 'transfers',
    description: 'Chuyển vật tư giữa các dự án: kho lập phiếu → Chỉ huy trưởng duyệt → kho dự án nhận xác nhận; tự trừ / cộng tồn kho hai bên',
    icon: Truck,
    titleField: 'no',
    fields: [],
    defaultPermissions: { view: ['chp', 'kho', 'qs', 'ktht'], create: ['kho'], edit: ['kho'], delete: [], approve: [] },
  },
  {
    // lưu ở projects/{id}/equip (xem lib/flows.ts)
    key: 'equip',
    label: 'Cấp phát thiết bị',
    group: 'store',
    custom: 'equip',
    description: 'Đề xuất trang thiết bị cho cán bộ → Chỉ huy trưởng duyệt → Giám đốc duyệt, giao thư ký → bàn giao có biên bản → người nhận xác nhận',
    icon: Laptop,
    titleField: 'no',
    fields: [],
    defaultPermissions: { view: ALL, create: ALL, edit: [], delete: [], approve: [] },
  },
  {
    key: 'quotas',
    label: 'Kho – Định mức theo tầng',
    group: 'store',
    hidden: true,
    description: 'Định mức vật tư theo hệ và tầng / zone',
    icon: Warehouse,
    titleField: 'loc',
    fields: [],
    defaultPermissions: { view: ['chp', 'kho', 'sd', 'ktht', 'qs'], create: ['kho', 'sd'], edit: ['kho', 'sd'], delete: ['kho', 'sd'], approve: [] },
  },
  {
    key: 'contracts',
    label: 'Kho – Khối lượng hợp đồng',
    group: 'store',
    hidden: true,
    description: 'Khối lượng vật tư theo hợp đồng để đối chiếu',
    icon: Warehouse,
    titleField: 'code',
    fields: [],
    defaultPermissions: { view: ['chp', 'kho', 'qs', 'sd', 'ktht'], create: ['kho', 'qs', 'sd'], edit: ['kho', 'qs', 'sd'], delete: ['kho', 'qs'], approve: [] },
  },
  {
    key: 'issues',
    label: 'Vướng mắc kỹ thuật',
    group: 'field',
    description: 'Nêu vướng mắc, chọn người trả lời và hạn; người hỏi đóng hoặc hỏi lại',
    icon: HelpCircle,
    titleField: 'title',
    statusField: 'status',
    statusColors: { 'Mở': C.amber, 'Đã trả lời': C.blue, 'Hỏi lại': C.red, 'Đóng': C.green },
    autoNo: { field: 'no', prefix: 'VM-' },
    fields: [
      { key: 'no', label: 'Số', type: 'text', table: true, placeholder: 'Tự sinh' },
      { key: 'title', label: 'Vướng mắc', type: 'text', required: true, table: true, full: true },
      { key: 'sys', label: 'Hệ', type: 'select', options: SYSTEMS, table: true },
      { key: 'loc', label: 'Vị trí', type: 'text', table: true },
      { key: 'assignee', label: 'Người trả lời', type: 'user', required: true, table: true },
      { key: 'dueDate', label: 'Hạn trả lời', type: 'date', table: true },
      { key: 'status', label: 'Trạng thái', type: 'select', options: ['Mở', 'Đã trả lời', 'Hỏi lại', 'Đóng'], default: 'Mở', table: true },
      { key: 'content', label: 'Nội dung chi tiết', type: 'textarea', required: true, full: true },
      { key: 'answer', label: 'Trả lời', type: 'textarea', full: true },
      { key: 'reask', label: 'Nội dung hỏi lại', type: 'textarea', full: true },
      { key: 'files', label: 'Ảnh / bản vẽ đính kèm', type: 'files', full: true },
    ],
    actions: [
      { key: 'answer', label: 'Trả lời', to: 'Đã trả lời', when: (r, c) => (c.isAssignee || c.canApprove) && ['Mở', 'Hỏi lại'].includes(r.status),
        note: { field: 'answer', label: 'Nội dung trả lời', required: true } },
      { key: 'close', label: 'Đóng', to: 'Đóng', when: (r, c) => (c.isCreator || c.canApprove) && r.status === 'Đã trả lời' },
      { key: 'reask', label: 'Hỏi lại', to: 'Hỏi lại', tone: 'danger', when: (r, c) => c.isCreator && r.status === 'Đã trả lời',
        note: { field: 'reask', label: 'Nội dung hỏi lại', required: true } },
    ],
    assigneeFields: ['status', 'answer'],
    assigneeStatuses: ['Đã trả lời'],
    defaultPermissions: { view: ALL, create: ALL, edit: ['chp'], delete: ['chp'], approve: ['chp'] },
  },
  {
    // Đệ trình & trình duyệt (thay Sổ hồ sơ – giữ key 'records' để giữ dữ liệu và phân quyền cũ). Màn hình riêng: pages/project/SubmittalsPage
    key: 'records',
    label: 'Đệ trình & trình duyệt',
    group: 'qc',
    custom: 'submittals',
    description: 'Hồ sơ pháp lý · Đệ trình (vật liệu, tiêu chí thí nghiệm) · Nghiệm thu (vật liệu, lắp đặt). Theo dõi trạng thái trình duyệt, tình trạng hồ sơ và lưu file. (Khối lượng & thanh toán nằm ở tab Nghiệm thu & thanh toán)',
    icon: BookOpenCheck,
    titleField: 'name',
    statusField: 'status',
    statusColors: {},
    // chuyển sang "Đã trình TVGS/CĐT" (đồng ý trình ra ngoài) cần quyền Duyệt
    approvalStatuses: ['Đã trình TVGS/CĐT'],
    // người phụ trách hồ sơ (assignee) được tự cập nhật trạng thái / file dù không có quyền Sửa
    assigneeFields: ['status', 'intDate', 'respDate', 'comment', 'files', 'respFiles', 'rev', 'ckBB', 'ckHC', 'ckCQ', 'ckTN', 'ckNK', 'note', 'rounds', 'doneDate', 'doneFiles', 'scanFiles'],
    assigneeStatuses: ['Đang chuẩn bị', 'Trình nội bộ', 'Được duyệt', 'Duyệt có ý kiến', 'Không duyệt – trình lại', 'Đang làm', 'Đã trình duyệt', 'Comment', 'Đã điều chỉnh', 'Hoàn thành'],
    fields: [],
    defaultPermissions: { view: ['chp', 'ktht', 'sd', 'qs', 'qc', 'kho'], create: ['chp', 'ktht', 'qs', 'qc'], edit: ['chp', 'qs', 'qc'], delete: ['chp'], approve: ['chp'] },
  },
  {
    key: 'meetings',
    label: 'Biên bản họp',
    group: 'docs',
    custom: 'meetings',
    description: 'Biên bản họp hiện trường theo từng hệ: giám sát & đội trưởng ký sau mỗi phiên, thông báo chung, chủ trì ký. In bản trống để viết tay hoặc gõ trên app, tải bản ký lên để lưu',
    icon: Users2,
    titleField: 'title',
    fields: [],
    defaultPermissions: { view: ALL, create: ['chp'], edit: ['chp'], delete: ['chp'], approve: [] },
  },
  {
    key: 'timesheets',
    label: 'Chấm công',
    group: 'mine',
    custom: 'timesheets',
    description: 'Chấm công theo vị trí dự án (ngoài phạm vi phải có lý do, chỉ huy trưởng duyệt), đơn nghỉ phép, bảng công tháng gửi duyệt',
    icon: CalendarCheck,
    titleField: 'month',
    statusField: 'status',
    statusColors: { 'Nháp': C.gray, 'Chờ duyệt': C.amber, 'Đã duyệt': C.green, 'Trả lại': C.red, 'Đã nhận': C.violet },
    approvalStatuses: ['Đã duyệt', 'Trả lại', 'Đã nhận'],
    fields: [],
    defaultPermissions: { view: ['chp'], create: ALL, edit: [], delete: [], approve: ['chp'] },
  },
  {
    // Hợp đồng theo gói thầu: hồ sơ HĐ + phụ lục kỹ thuật (xem tham khảo). Màn hình riêng: pages/project/ContractsPage
    // (khóa 'contracts' là của Kho – Khối lượng hợp đồng, không dùng lại)
    key: 'projectContracts',
    label: 'Hợp đồng',
    group: 'docs',
    custom: 'contracts',
    description: 'Thương thảo, hợp đồng, thông báo trúng thầu và các phụ lục kỹ thuật (phạm vi công việc, dữ liệu kỹ thuật, yêu cầu lắp đặt, tiêu chí thí nghiệm, tài liệu đi kèm VT-TB, tủ điện…) – lưu file để các bộ phận xem tham khảo',
    icon: FileSignature,
    titleField: 'name',
    fields: [],
    defaultPermissions: { view: ALL, create: ['chp', 'qs'], edit: ['chp', 'qs'], delete: ['chp'], approve: [] },
  },
  {
    // BOQ, phụ lục thanh toán, giá trị HĐ – tách phân hệ riêng để khóa quyền (Firestore + R2). Hiển thị trong màn hình Hợp đồng.
    key: 'contractFinance',
    label: 'Hợp đồng – BOQ & thanh toán (bảo mật)',
    group: 'docs',
    hidden: true,
    description: 'BOQ, phụ lục thanh toán và giá trị hợp đồng – chỉ người được phân quyền mới xem được chi tiết giá trị',
    icon: LockKeyhole,
    titleField: 'contractId',
    fields: [],
    defaultPermissions: { view: ['qs'], create: ['qs'], edit: ['qs'], delete: [], approve: [] },
  },
  {
    // Bóc tách BOQ theo khu/tầng/zone, kế hoạch & theo dõi thanh toán – mở từ màn hình Hợp đồng (pages/project/BoqSplitPage)
    key: 'boqSplit',
    label: 'Hợp đồng – Bóc tách & báo cáo giá trị (bảo mật)',
    group: 'docs',
    hidden: true,
    description: 'Chia giá trị BOQ theo khu – tầng – zone để báo cáo tiến độ và quá trình thanh toán. Xem = xem báo cáo, giá trị (gồm trang Báo cáo giá trị); Thêm / Sửa = bóc tách và cập nhật số liệu',
    icon: LockKeyhole,
    titleField: 'contractId',
    fields: [],
    defaultPermissions: { view: ['qs'], create: ['qs'], edit: ['qs'], delete: ['qs'], approve: [] },
  },
  {
    key: 'documents',
    label: 'Tài liệu dự án',
    group: 'docs',
    description: 'Bản vẽ thiết kế, tiêu chuẩn, biện pháp thi công, hồ sơ hoàn công (hợp đồng & phụ lục: tab Hợp đồng)',
    icon: FolderOpen,
    titleField: 'name',
    fields: [
      { key: 'name', label: 'Tên tài liệu', type: 'text', required: true, table: true, full: true },
      { key: 'category', label: 'Danh mục', type: 'select', options: ['Hợp đồng', 'Bản vẽ thiết kế', 'Biện pháp thi công', 'Tiêu chuẩn – Catalogue', 'Hồ sơ hoàn công', 'Khác'], table: true },
      { key: 'version', label: 'Phiên bản', type: 'text', table: true },
      { key: 'description', label: 'Ghi chú', type: 'textarea', full: true },
      { key: 'files', label: 'File', type: 'files', full: true, required: true },
    ],
    defaultPermissions: { view: ALL, create: ALL, edit: ['chp'], delete: ['chp'], approve: [] },
  },
];

export const getModule = (key: string) => MODULES.find((m) => m.key === key);

export const PERM_ACTIONS: { key: PermAction; label: string }[] = [
  { key: 'view', label: 'Xem' },
  { key: 'create', label: 'Thêm' },
  { key: 'edit', label: 'Sửa' },
  { key: 'delete', label: 'Xóa' },
  { key: 'approve', label: 'Duyệt' },
];

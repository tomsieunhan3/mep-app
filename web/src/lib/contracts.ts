/**
 * HỢP ĐỒNG (theo gói thầu) – 2 phân hệ tách quyền:
 *  - 'projectContracts' : hồ sơ hợp đồng + phụ lục kỹ thuật → các bộ phận liên quan xem tham khảo
 *  - 'contractFinance'  : BOQ, phụ lục thanh toán, giá trị hợp đồng → chỉ người được phân quyền
 *    (file lưu dưới đường dẫn projects/<id>/contractFinance/... nên Worker R2 cũng chặn theo quyền phân hệ này)
 * Mỗi hợp đồng có 1 bản ghi tài chính cùng id (contractFinance/items/<contractId>).
 */
import type { FileRef, ItemRecord } from './types';

export type Slot = { key: string; code: string; label: string; hint?: string };

/** Hồ sơ hợp đồng & phụ lục kỹ thuật – xem tham khảo */
export const DOC_SLOTS: Slot[] = [
  { key: 'tt', code: '01', label: 'Thương thảo hợp đồng', hint: 'Biên bản thương thảo, ý kiến CĐT' },
  { key: 'hd', code: '02', label: 'Hợp đồng', hint: 'Hợp đồng cung cấp & lắp đặt đã ký' },
  { key: 'tb', code: '03', label: 'Thông báo trúng thầu / phê duyệt', hint: 'Thông tin phê duyệt trúng thầu' },
  { key: 'pl01', code: 'PL01', label: 'Phạm vi công việc' },
  { key: 'pl02', code: 'PL02', label: 'Dữ liệu kỹ thuật' },
  { key: 'pl04', code: 'PL04', label: 'Yêu cầu kỹ thuật và lắp đặt' },
  { key: 'pl05', code: 'PL05', label: 'Tiêu chí thí nghiệm' },
  { key: 'pl07', code: 'PL07', label: 'Danh mục tài liệu đi kèm vật tư, thiết bị' },
  { key: 'pl09', code: 'PL09', label: 'Danh mục chi tiết tủ điện' },
];

/** BOQ & phụ lục thanh toán – bảo mật */
export const FIN_SLOTS: Slot[] = [
  { key: 'pl03', code: 'PL03', label: 'BOQ', hint: 'Bảng khối lượng & đơn giá' },
  { key: 'pl06', code: 'PL06', label: 'Phụ lục thanh toán', hint: 'BOQ – phụ lục thanh toán' },
];

/** phụ lục bổ sung (PL08, PL10…) do người dùng tự thêm */
export type ExtraDoc = { id: string; code: string; label: string; files: FileRef[] };

export type Contract = ItemRecord & {
  name: string; pkg?: string; sys?: string; partner?: string; contractNo?: string; signDate?: string; note?: string;
  docs?: Record<string, FileRef[]>; extra?: ExtraDoc[];
};
export type ContractFin = ItemRecord & {
  contractId: string; value?: number; vat?: string; note?: string;
  docs?: Record<string, FileRef[]>; extra?: ExtraDoc[];
};

export const docCount = (docs?: Record<string, FileRef[]>, extra?: ExtraDoc[]) =>
  Object.values(docs ?? {}).filter((x) => x?.length).length + (extra ?? []).filter((x) => x.files?.length).length;

/**
 * ==========================================================
 *  CẤU HÌNH VAI TRÒ (ROLES)
 *  - Vai trò hệ thống (global): admin / director (Giám đốc dự án) / member
 *  - Vai trò trong dự án: chỉ huy trưởng, chỉ huy phó, các bộ phận...
 *  Thêm bộ phận mới: dùng nút "Bộ phận" ở Sơ đồ tổ chức / Phân quyền (lưu ở config/roles), không cần sửa mã.
 *  BASE_ROLES là các bộ phận có sẵn của app.
 * ==========================================================
 */

export type GlobalRole = 'admin' | 'director' | 'member';

export const GLOBAL_ROLES: { key: GlobalRole; label: string; desc: string }[] = [
  { key: 'admin', label: 'Quản trị hệ thống', desc: 'Toàn quyền, quản lý người dùng & phân quyền' },
  { key: 'director', label: 'Giám đốc dự án', desc: 'Đứng đầu phòng, xem & quản lý tất cả dự án' },
  { key: 'member', label: 'Nhân viên', desc: 'Chỉ truy cập các dự án được phân công' },
];

/** Mã vai trò trong dự án. 'cht' (Chỉ huy trưởng) luôn có toàn quyền trong dự án của mình. */
export type ProjectRole = string;

export interface ProjectRoleDef {
  key: ProjectRole;
  label: string;
  short: string;
  color: string; // class tailwind cho badge
  order: number;
  /** làm việc tại văn phòng công ty, phụ trách linh hoạt nhiều dự án */
  office?: boolean;
  /** bộ phận do Giám đốc tự thêm */
  custom?: boolean;
}

const BASE_ROLES: ProjectRoleDef[] = [
  { key: 'cht', label: 'Chỉ huy trưởng', short: 'CHT', color: 'bg-indigo-100 text-indigo-700', order: 1 },
  { key: 'chp', label: 'Chỉ huy phó', short: 'CHP', color: 'bg-violet-100 text-violet-700', order: 2 },
  { key: 'ktht', label: 'Cán bộ kỹ thuật hiện trường', short: 'KTHT', color: 'bg-sky-100 text-sky-700', order: 3 },
  { key: 'sd', label: 'Cán bộ Shop drawing', short: 'SD', color: 'bg-cyan-100 text-cyan-700', order: 4 },
  { key: 'qs', label: 'Cán bộ QS', short: 'QS', color: 'bg-amber-100 text-amber-700', order: 5 },
  { key: 'qc', label: 'Cán bộ QC', short: 'QC', color: 'bg-emerald-100 text-emerald-700', order: 6 },
  { key: 'kho', label: 'Cán bộ kho', short: 'KHO', color: 'bg-orange-100 text-orange-700', order: 7 },
  { key: 'at', label: 'Cán bộ an toàn', short: 'AT', color: 'bg-lime-100 text-lime-800', order: 8 },
  { key: 'tk', label: 'Thư ký Giám đốc dự án', short: 'TK', color: 'bg-pink-100 text-pink-700', order: 30, office: true },
  { key: 'hs', label: 'Cán bộ hồ sơ', short: 'HS', color: 'bg-teal-100 text-teal-700', order: 31, office: true },
];

/** Danh sách dùng chung toàn app = có sẵn + tự thêm. Cập nhật TẠI CHỖ khi config/roles thay đổi (AuthContext). */
export const PROJECT_ROLES: ProjectRoleDef[] = [...BASE_ROLES];
export type CustomRole = { key: string; label: string; short: string; office: boolean };
const COLORS = ['bg-fuchsia-100 text-fuchsia-700', 'bg-yellow-100 text-yellow-800', 'bg-blue-100 text-blue-700', 'bg-rose-100 text-rose-700', 'bg-stone-200 text-stone-700', 'bg-green-100 text-green-800'];
export function applyCustomRoles(list?: unknown): CustomRole[] {
  const xs = (Array.isArray(list) ? list : []).filter((r) => r?.key && r?.label && !BASE_ROLES.some((b) => b.key === r.key)) as CustomRole[];
  PROJECT_ROLES.splice(0, PROJECT_ROLES.length, ...[...BASE_ROLES, ...xs.map((r, i) => ({ ...r, short: r.short || r.label.slice(0, 3).toUpperCase(), color: COLORS[i % COLORS.length], order: (r.office ? 40 : 20) + i / 100, custom: true }))].sort((a, b) => a.order - b.order));
  return xs;
}

export const MANAGER_ROLE = 'cht';

export const roleDef = (key?: string | null) => PROJECT_ROLES.find((r) => r.key === key);
export const isOfficeRole = (key?: string | null) => !!roleDef(key)?.office;
export const roleLabel = (key?: string | null) => roleDef(key)?.label ?? key ?? '';
export const globalRoleLabel = (key?: string | null) => GLOBAL_ROLES.find((r) => r.key === key)?.label ?? '';

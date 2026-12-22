/**
 * ==========================================================
 *  CẤU HÌNH VAI TRÒ (ROLES)
 *  - Vai trò hệ thống (global): admin / director (Giám đốc dự án) / member
 *  - Vai trò trong dự án: chỉ huy trưởng, chỉ huy phó, các bộ phận...
 *  Muốn thêm bộ phận mới: thêm 1 dòng vào PROJECT_ROLES là xong
 *  (sau đó vào trang "Phân quyền" để tick quyền cho bộ phận đó).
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
}

export const PROJECT_ROLES: ProjectRoleDef[] = [
  { key: 'cht', label: 'Chỉ huy trưởng', short: 'CHT', color: 'bg-indigo-100 text-indigo-700', order: 1 },
  { key: 'chp', label: 'Chỉ huy phó', short: 'CHP', color: 'bg-violet-100 text-violet-700', order: 2 },
  { key: 'ktht', label: 'Cán bộ kỹ thuật hiện trường', short: 'KTHT', color: 'bg-sky-100 text-sky-700', order: 3 },
  { key: 'sd', label: 'Cán bộ Shop drawing', short: 'SD', color: 'bg-cyan-100 text-cyan-700', order: 4 },
  { key: 'qs', label: 'Cán bộ QS', short: 'QS', color: 'bg-amber-100 text-amber-700', order: 5 },
  { key: 'qc', label: 'Cán bộ QC', short: 'QC', color: 'bg-emerald-100 text-emerald-700', order: 6 },
  { key: 'kho', label: 'Cán bộ kho', short: 'KHO', color: 'bg-orange-100 text-orange-700', order: 7 },
];

export const MANAGER_ROLE = 'cht';

export const roleDef = (key?: string | null) => PROJECT_ROLES.find((r) => r.key === key);
export const roleLabel = (key?: string | null) => roleDef(key)?.label ?? key ?? '';
export const globalRoleLabel = (key?: string | null) => GLOBAL_ROLES.find((r) => r.key === key)?.label ?? '';

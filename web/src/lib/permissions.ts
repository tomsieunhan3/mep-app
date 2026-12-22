import { MODULES, type PermAction } from '../config/modules';
import { MANAGER_ROLE } from '../config/roles';
import type { PermMap, Project, UserProfile } from './types';

/** Tăng số này mỗi khi đổi quyền mặc định trong modules.ts → app nhắc Giám đốc áp dụng */
export const PERMS_VERSION = 12; // 7: Đệ trình & trình duyệt (records); 8: luồng hồ sơ pháp lý; 9: Hợp đồng + BOQ & thanh toán (bảo mật); 11: Bóc tách & báo cáo giá trị (boqSplit); 12: Hợp đồng tách khóa riêng (projectContracts)

export function defaultPermissions(): PermMap {
  const map: PermMap = {};
  for (const m of MODULES) {
    map[m.key] = { ...m.defaultPermissions, approvalStatuses: m.approvalStatuses ?? [] };
  }
  return map;
}

/** Gộp cấu hình lưu trên Firestore với mặc định (để module mới thêm vẫn có quyền mặc định) */
export function mergePermissions(saved?: PermMap | null, version = 0): PermMap {
  const def = defaultPermissions();
  if (!saved) return def;
  // bản 9–11: tab Hợp đồng dùng trùng khóa 'contracts' với Kho → quyền mặc định của Kho bị ghi đè; trả lại mặc định của Kho
  if (version >= 9 && version < 12 && [...(saved.contracts?.create ?? [])].sort().join() === 'chp,qs') saved = { ...saved, contracts: def.contracts };
  for (const k of Object.keys(def)) {
    if (saved[k]) def[k] = { ...def[k], ...saved[k], approvalStatuses: def[k].approvalStatuses };
  }
  return def;
}

export const isDirector = (p?: UserProfile | null) => !!p && (p.role === 'admin' || p.role === 'director');
export const isAdmin = (p?: UserProfile | null) => !!p && p.role === 'admin';

export function projectRoleOf(profile: UserProfile | null, project?: Project | null) {
  if (!profile || !project) return null;
  return project.members?.[profile.uid] ?? null;
}

export function canManageProject(profile: UserProfile | null, project?: Project | null) {
  return isDirector(profile) || projectRoleOf(profile, project) === MANAGER_ROLE;
}

export function can(profile: UserProfile | null, project: Project | null | undefined, perms: PermMap, moduleKey: string, action: PermAction) {
  if (!profile || !project) return false;
  if (isDirector(profile)) return true;
  const role = projectRoleOf(profile, project);
  if (!role) return false;
  if (role === MANAGER_ROLE) return true;
  return (perms[moduleKey]?.[action] ?? []).includes(role);
}

/** Phân hệ người dùng được thấy trong dự án (đã bật + có quyền xem) */
export function visibleModules(profile: UserProfile | null, project: Project | null | undefined, perms: PermMap) {
  if (!project) return [];
  return MODULES.filter((m) => !m.hidden && moduleEnabled(project, m.key) && can(profile, project, perms, m.key, 'view'));
}

/** Các phân hệ có từ bản đầu (khi dự án còn lưu danh sách "modules" đang bật) */
const LEGACY = ['tasks', 'dailyLogs', 'shopDrawings', 'rfis', 'materialRequests', 'boq', 'qcInspections', 'inventory', 'documents'];
/** Phân hệ có bật cho dự án không. Phân hệ mới thêm sau luôn bật, trừ khi bị tắt trong Cài đặt dự án. */
export function moduleEnabled(project: Project, key: string) {
  if (project.modulesOff?.includes(key)) return false;
  if (project.modules && LEGACY.includes(key)) return project.modules.includes(key);
  return true;
}

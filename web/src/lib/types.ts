import type { GlobalRole, ProjectRole } from '../config/roles';
import type { PermAction } from '../config/modules';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  title?: string;
  photoURL?: string | null;
  zalo?: string;
  /** ngày sinh YYYY-MM-DD */
  dob?: string;
  note?: string;
  role: GlobalRole;
  active: boolean;
}

export type ProjectStatus = 'planning' | 'active' | 'paused' | 'done';

export interface Project {
  id: string;
  name: string;
  code: string;
  client?: string;
  location?: string;
  description?: string;
  status: ProjectStatus;
  progress?: number;
  startDate?: string;
  endDate?: string;
  members: Record<string, ProjectRole>;
  memberIds: string[];
  modules?: string[]; // (cũ) danh sách phân hệ đang bật
  modulesOff?: string[]; // phân hệ bị tắt cho dự án này
  /** cài đặt chấm công theo vị trí (xem lib/attendance.ts) */
  att?: Record<string, any>;
  /** giờ chốt báo nhân lực đầu ngày, mặc định 09:00 */
  drAt?: string;
  /** khối văn phòng công ty: dùng như một dự án để chấm công, nghỉ phép, giao việc; không tính là công trình */
  office?: boolean;
}

export interface FileRef { key: string; name: string; size: number; type: string }

export type ItemRecord = Record<string, any> & {
  id: string;
  createdBy: string;
  createdAt?: any;
  updatedAt?: any;
  updatedBy?: string;
};

export type ModulePerm = Record<PermAction, string[]>;
export type PermMap = Record<string, ModulePerm & { approvalStatuses?: string[]; statusField?: string; assigneeFields?: string[]; assigneeStatuses?: string[] }>;

export const PROJECT_STATUS: Record<ProjectStatus, { label: string; color: string }> = {
  planning: { label: 'Chuẩn bị', color: 'bg-slate-100 text-slate-700' },
  active: { label: 'Đang thi công', color: 'bg-emerald-100 text-emerald-700' },
  paused: { label: 'Tạm dừng', color: 'bg-amber-100 text-amber-800' },
  done: { label: 'Hoàn thành', color: 'bg-blue-100 text-blue-700' },
};

import { DEFAULT_SYSTEMS, SYSTEMS } from '../config/modules';

/** Áp danh sách hệ (từ config/systems) vào mảng SYSTEMS dùng chung – cập nhật tại chỗ để mọi ô chọn "Hệ" thấy ngay */
export function applySystems(list?: unknown) {
  const clean = Array.isArray(list) ? [...new Set(list.map((x) => String(x ?? '').trim()).filter(Boolean))] : [];
  SYSTEMS.splice(0, SYSTEMS.length, ...(clean.length ? clean : DEFAULT_SYSTEMS));
  return [...SYSTEMS];
}

/**
 * ĐỆ TRÌNH & TRÌNH DUYỆT (QC / QS) – lưu ở phân hệ 'records' (thay Sổ hồ sơ cũ, giữ nguyên dữ liệu)
 * 4 nhóm: Pháp lý · Đệ trình (vật liệu, tiêu chí thí nghiệm) · Nghiệm thu (vật liệu, lắp đặt) · Khối lượng & thanh toán (giai đoạn, quyết toán)
 * Luồng: Đang chuẩn bị → Trình nội bộ (CHT kiểm) → Đã trình TVGS/CĐT → Được duyệt / Duyệt có ý kiến / Không duyệt – trình lại
 */
import type { FileRef, ItemRecord } from './types';

export type GroupKey = 'phaply' | 'detrinh' | 'nghiemthu' | 'thanhtoan';
export const SUB_GROUPS: { key: GroupKey; label: string; short: string; prefix: string; subs: string[] }[] = [
  { key: 'phaply', label: 'Hồ sơ pháp lý', short: 'Pháp lý', prefix: 'PL-', subs: [] },
  { key: 'detrinh', label: 'Hồ sơ đệ trình', short: 'Đệ trình', prefix: 'DT-', subs: ['Vật liệu', 'Tiêu chí thí nghiệm'] },
  { key: 'nghiemthu', label: 'Hồ sơ nghiệm thu', short: 'Nghiệm thu', prefix: 'NT-', subs: ['Vật liệu', 'Lắp đặt'] },
  { key: 'thanhtoan', label: 'Khối lượng & thanh toán', short: 'KL & thanh toán', prefix: 'TT-', subs: ['Giai đoạn', 'Quyết toán'] },
];
export const grpDef = (k?: string) => SUB_GROUPS.find((g) => g.key === k) ?? SUB_GROUPS[0];

export const ST = {
  prep: 'Đang chuẩn bị',
  internal: 'Trình nội bộ',
  submitted: 'Đã trình TVGS/CĐT',
  ok: 'Được duyệt',
  okNote: 'Duyệt có ý kiến',
  rejected: 'Không duyệt – trình lại',
} as const;
export const STATUSES: string[] = Object.values(ST);

/** Hồ sơ pháp lý: trình 1 bộ, luồng riêng – mỗi lần trình có biên bản giao nhận; hoàn thành có biên bản xác nhận hoàn thành */
export const LG = { doing: 'Đang làm', sub: 'Đã trình duyệt', cmt: 'Comment', fixed: 'Đã điều chỉnh', done: 'Hoàn thành' } as const;
export const LEGAL_STATUSES: string[] = Object.values(LG);
export const statusesOf = (g?: string) => (g === 'phaply' ? LEGAL_STATUSES : STATUSES);
/** một lần trình duyệt hồ sơ pháp lý */
export type Round = { n: number; subDate: string; handover: FileRef[]; cmtDate?: string; comment?: string; cmtFiles?: FileRef[]; fixDate?: string; fixNote?: string };

export const FINAL: string[] = [ST.ok, ST.okNote, LG.done];
export const ST_COLOR: Record<string, string> = {
  [ST.prep]: 'bg-slate-100 text-slate-700',
  [ST.internal]: 'bg-amber-100 text-amber-800',
  [ST.submitted]: 'bg-blue-100 text-blue-700',
  [ST.ok]: 'bg-emerald-100 text-emerald-700',
  [ST.okNote]: 'bg-teal-100 text-teal-700',
  [ST.rejected]: 'bg-rose-100 text-rose-700',
  [LG.doing]: 'bg-slate-100 text-slate-700',
  [LG.sub]: 'bg-blue-100 text-blue-700',
  [LG.cmt]: 'bg-amber-100 text-amber-800',
  [LG.fixed]: 'bg-violet-100 text-violet-700',
  [LG.done]: 'bg-emerald-100 text-emerald-700',
};
export const SUBMIT_TO = ['TVGS', 'CĐT', 'TVGS + CĐT', 'Tổng thầu', 'Cơ quan nhà nước'];
/** tình trạng hồ sơ nghiệm thu (giữ từ Sổ hồ sơ cũ) */
export const CHECK = ['Không yêu cầu', 'Còn thiếu', 'Đã có'];
export const CHECKS: { key: string; label: string }[] = [
  { key: 'ckBB', label: 'Biên bản nghiệm thu' }, { key: 'ckHC', label: 'Bản vẽ hoàn công' }, { key: 'ckCQ', label: 'CO / CQ' },
  { key: 'ckTN', label: 'Kết quả thí nghiệm' }, { key: 'ckNK', label: 'Nhật ký thi công' },
];

export type Sub = ItemRecord & {
  grp: GroupKey; sub?: string; no?: string; name: string; sys?: string; loc?: string; to?: string; rev?: number;
  assignee?: string; due?: string; intDate?: string; subDate?: string; respDate?: string; status: string;
  comment?: string; back?: string; note?: string; files?: FileRef[]; respFiles?: FileRef[];
  period?: string; value?: number; apprValue?: number;
  task?: string; qty?: number; unit?: string; ckBB?: string; ckHC?: string; ckCQ?: string; ckTN?: string; ckNK?: string;
  history?: { at: string; by: string; action: string; note?: string }[];
  rounds?: Round[]; doneDate?: string; doneFiles?: FileRef[]; scanFiles?: FileRef[]; // hồ sơ pháp lý
  cat?: string; // Sổ hồ sơ cũ
};

/** Quy đổi bản ghi Sổ hồ sơ cũ (cat + trạng thái cũ) sang nhóm / trạng thái mới – chỉ để hiển thị, không ghi đè */
const OLD_CAT: Record<string, [GroupKey, string]> = {
  'Pháp lý': ['phaply', ''], 'Đệ trình vật liệu': ['detrinh', 'Vật liệu'], 'Vật liệu đầu vào': ['nghiemthu', 'Vật liệu'],
  'Công việc xây dựng': ['nghiemthu', 'Lắp đặt'], 'Phát sinh': ['thanhtoan', 'Phát sinh'], 'Thanh toán': ['thanhtoan', 'Giai đoạn'], 'Quyết toán': ['thanhtoan', 'Quyết toán'],
};
const OLD_ST: Record<string, string> = { 'Chưa làm': ST.prep, 'Đang làm': ST.prep, 'Trình ký': ST.internal, 'Đã ký': ST.ok, 'Trả lại': ST.rejected };
export function normalize(r: any): Sub {
  const x = { ...r } as Sub;
  if (!x.grp) { const [g, s] = OLD_CAT[r.cat] ?? ['phaply', '']; x.grp = g; x.sub = x.sub ?? s; }
  if (!STATUSES.includes(x.status) && !LEGAL_STATUSES.includes(x.status)) x.status = OLD_ST[r.status] ?? ST.prep;
  if (x.grp === 'phaply' && !LEGAL_STATUSES.includes(x.status)) {
    x.status = ({ [ST.submitted]: LG.sub, [ST.ok]: LG.done, [ST.okNote]: LG.done, [ST.rejected]: LG.cmt } as Record<string, string>)[x.status] ?? LG.doing;
  }
  return x;
}

const DAY = 864e5;
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
/** quá hạn: chưa trình mà quá hạn / đang chờ phản hồi quá lâu */
export const lastRound = (r: Sub) => r.rounds?.[r.rounds.length - 1];
/** nhãn trạng thái hiển thị: hồ sơ pháp lý kèm số lần */
export function stLabel(r: Sub) {
  const n = r.rounds?.length ?? 0;
  if (r.grp === 'phaply' && n) {
    if (r.status === LG.sub) return `Đã trình duyệt lần ${n}`;
    if (r.status === LG.cmt) return `Comment lần ${n}`;
    if (r.status === LG.fixed) return `Đã điều chỉnh lần ${n}`;
  }
  return r.status;
}
/** ngày trình / ngày phản hồi gần nhất (pháp lý lấy theo lần trình cuối) */
export const subDateOf = (r: Sub) => (r.grp === 'phaply' ? lastRound(r)?.subDate : r.subDate);
export const respDateOf = (r: Sub) => (r.grp === 'phaply' ? r.doneDate || lastRound(r)?.cmtDate : r.respDate);
/** nhóm trạng thái chung để báo cáo tổng hợp */
export const PHASES = ['Đang làm / chuẩn bị', 'Đã trình – chờ phản hồi', 'Có ý kiến / trình lại', 'Đã duyệt / hoàn thành'];
export function phaseOf(r: Sub) {
  if (FINAL.includes(r.status)) return 3;
  if (r.status === ST.submitted || r.status === LG.sub) return 1;
  if (r.status === ST.rejected || r.status === LG.cmt) return 2;
  return 0;
}

export function lateInfo(r: Sub, today: string, waitDays = 7): string | null {
  if (r.grp === 'phaply') {
    if ([LG.doing, LG.cmt, LG.fixed].includes(r.status as any) && r.due && r.due < today) return `Quá hạn trình ${daysBetween(r.due, today)} ngày`;
    const sd = lastRound(r)?.subDate;
    if (r.status === LG.sub && sd && daysBetween(sd, today) > waitDays) return `Chờ phản hồi ${daysBetween(sd, today)} ngày`;
    return null;
  }
  if ([ST.prep, ST.internal, ST.rejected].includes(r.status as any) && r.due && r.due < today) return `Quá hạn trình ${daysBetween(r.due, today)} ngày`;
  if (r.status === ST.submitted && r.subDate && daysBetween(r.subDate, today) > waitDays) return `Chờ phản hồi ${daysBetween(r.subDate, today)} ngày`;
  return null;
}
export const revLabel = (r: Sub) => (r.grp === 'phaply' ? (r.rounds?.length ? `Lần ${r.rounds.length}` : '—') : `Lần ${(r.rev ?? 0) + 1}`);

/**
 * CHẤM CÔNG THEO VỊ TRÍ & ĐƠN NGHỈ PHÉP
 *  projects/{pid}.att                     cài đặt: vị trí + bán kính, giờ làm, người nhận thông báo (CHT / Giám đốc sửa)
 *  projects/{pid}/attendance/{uid_ngày}   một người – một ngày: ci (vào ca), co (ra ca). kind 'site' = trong phạm vi, 'off' = ngoài dự án (phải có lý do, chờ duyệt)
 *  projects/{pid}/leaves/{id}             đơn nghỉ phép
 * Quy tắc máy chủ (firestore.rules) tự kiểm tra lại: giờ chấm là giờ máy chủ, khoảng cách tới vị trí, ai được duyệt.
 * Tăng ca: ra ca quá giờ hết ca → ot {mins, reason} + otStatus chờ duyệt (tách khỏi status của lượt chấm); người duyệt được giảm số giờ (otMins).
 * notify = người được thông báo; unread = người chưa xem (bấm "Đã xem" thì bỏ tên khỏi unread).
 */
import { GeoPoint, collection } from 'firebase/firestore';
import { db } from './firebase';
import { MANAGER_ROLE } from '../config/roles';
import { isDirector } from './permissions';
import { addDays } from './schedule';
import type { Project, UserProfile } from './types';

export type Site = { name: string; pt: GeoPoint; r: number };
export type AttConfig = {
  sites: Record<string, Site>; inAt: string; outAt: string; grace: number; full: number; half: number; maxAcc: number;
  notify: { roles: string[]; dirs: string[] | null; leave: boolean; off: boolean; ot: boolean };
  /** tăng ca: bắt đầu tính khi quá giờ hết ca từ `min` phút, làm tròn xuống theo `round` phút */
  ot: { on: boolean; min: number; round: number };
};
export const DEFAULT_ATT: AttConfig = { sites: {}, inAt: '07:30', outAt: '17:00', grace: 10, full: 7, half: 3.5, maxAcc: 200, notify: { roles: ['chp'], dirs: null, leave: true, off: false, ot: false }, ot: { on: true, min: 30, round: 30 } };
export const attOf = (p: Project): AttConfig => { const a = (p.att ?? {}) as Partial<AttConfig>; return { ...DEFAULT_ATT, ...a, notify: { ...DEFAULT_ATT.notify, ...a.notify }, ot: { ...DEFAULT_ATT.ot, ...a.ot } }; };

export type Punch = { at: any; pt: GeoPoint; acc: number; kind: 'site' | 'off'; site?: string; siteName?: string; dist?: number; reason?: string; place?: string; /** chấm bằng vị trí mạng: sai số quá lớn nên phải duyệt */ net?: boolean };
export const whereOf = (p: Punch) => (p.kind === 'site' ? p.siteName : p.net ? 'Vị trí mạng' : 'Ngoài dự án');
type Flow = { id: string; createdBy: string; projectId: string; status: string; notify: string[]; unread: string[]; decidedBy?: string; decidedAt?: any; decideNote?: string; createdAt?: any };
export type Att = Flow & { date: string; month: string; ci: Punch; co?: Punch; ot?: { mins: number; reason: string }; otStatus?: string; otMins?: number; otBy?: string; otAt?: any; otNote?: string };
export type Leave = Flow & { type: string; from: string; to: string; half: '' | 'Sáng' | 'Chiều'; days: number; reason: string; handover: string };

export const S = { ok: 'Hợp lệ', wait: 'Chờ duyệt', yes: 'Đã duyệt', no: 'Từ chối', cancel: 'Đã hủy' } as const;
export const S_COLOR: Record<string, string> = { 'Hợp lệ': 'bg-emerald-100 text-emerald-700', 'Chờ duyệt': 'bg-amber-100 text-amber-800', 'Đã duyệt': 'bg-blue-100 text-blue-700', 'Từ chối': 'bg-rose-100 text-rose-700', 'Đã hủy': 'bg-slate-100 text-slate-500' };
export const LEAVE_TYPES = ['Nghỉ phép năm', 'Nghỉ ốm', 'Việc gia đình', 'Nghỉ không lương', 'Khác'];

export const attCol = (pid: string) => collection(db, 'projects', pid, 'attendance');
export const leaveCol = (pid: string) => collection(db, 'projects', pid, 'leaves');

// ---------- vị trí ----------
export function distance(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const R = 6371008, k = Math.PI / 180, dA = (b.latitude - a.latitude) * k, dO = (b.longitude - a.longitude) * k;
  const h = Math.sin(dA / 2) ** 2 + Math.cos(a.latitude * k) * Math.cos(b.latitude * k) * Math.sin(dO / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** vị trí của dự án gần nhất (ưu tiên vị trí đang đứng trong phạm vi) */
export function nearest(cfg: AttConfig, pt: { latitude: number; longitude: number }) {
  return Object.entries(cfg.sites).map(([id, s]) => { const dist = distance(pt, s.pt); return { id, name: s.name, r: s.r, dist, inside: dist <= s.r }; })
    .sort((a, b) => +b.inside - +a.inside || (a.dist - a.r) - (b.dist - b.r))[0];
}
export const fmtDist = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m)} m`);
/** đọc tọa độ từ "21.02, 105.85" hoặc link Google Maps đầy đủ */
export function parseCoord(s: string): [number, number] | null {
  const m = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) ?? s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) ?? s.match(/(-?\d{1,2}\.\d+)\s*(?:,|%2C|\s)\s*(-?\d{1,3}\.\d+)/i);
  if (!m) return null; const a = +m[1], b = +m[2];
  return Math.abs(a) <= 90 && Math.abs(b) <= 180 ? [a, b] : null;
}

export type Place = { name: string; detail: string; lat: number; lng: number };
/** tìm địa chỉ / tên công trình tại Việt Nam (OpenStreetMap Nominatim – miễn phí, chỉ gọi khi bấm Tìm) */
export async function searchPlace(q: string): Promise<Place[]> {
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=vn&accept-language=vi&q=${encodeURIComponent(q)}`);
  if (!r.ok) throw new Error('Dịch vụ tìm địa chỉ đang bận, thử lại sau ít phút');
  return ((await r.json()) as any[]).map((x) => { const [a, ...b] = String(x.display_name).split(', '); return { name: x.name || a, detail: b.join(', '), lat: +x.lat, lng: +x.lon }; });
}

// ---------- giờ công ----------
export const toDate = (t: any): Date | null => (t?.toDate ? t.toDate() : t instanceof Date ? t : null);
export const hm = (t: any) => { const d = toDate(t); return d ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : ''; };
const mins = (s: string) => +s.slice(0, 2) * 60 + +s.slice(3, 5);
export const hours = (a?: Att) => { const i = toDate(a?.ci?.at), o = toDate(a?.co?.at); return i && o ? Math.max(0, (+o - +i) / 36e5) : 0; };
export const fmtHours = (h: number) => (h ? `${Math.floor(h + 1e-6)}g${String(Math.round((h % 1) * 60) % 60).padStart(2, '0')}` : '');
/** ghi chú đi muộn / về sớm so với giờ làm (chỉ để theo dõi) */
export function flags(a: Att, c: AttConfig) {
  const out: string[] = [], i = toDate(a.ci?.at), o = toDate(a.co?.at);
  if (i) { const l = i.getHours() * 60 + i.getMinutes() - mins(c.inAt); if (l > c.grace) out.push(`Muộn ${l} phút`); }
  if (o) { const e = mins(c.outAt) - (o.getHours() * 60 + o.getMinutes()); if (e > c.grace && o.toDateString() === i?.toDateString()) out.push(`Sớm ${e} phút`); }
  return out;
}
/** ký hiệu công của một ngày: X đủ, N nửa, '' chưa đủ giờ / chưa duyệt / bị từ chối */
export const codeOf = (a: Att | undefined, c: AttConfig) => { if (!a || ![S.ok, S.yes].includes(a.status as any)) return ''; const h = hours(a); return h >= c.full ? 'X' : h >= c.half ? 'N' : ''; };
/** số phút tăng ca nếu ra ca lúc `now`: tính từ giờ hết ca của ngày `date` (hoặc từ lúc vào ca nếu vào sau giờ hết ca) */
export function otMinutes(date: string, ciAt: any, c: AttConfig, now: Date) {
  if (!c.ot.on) return 0;
  const m = Math.floor((+now - Math.max(+new Date(`${date}T${c.outAt}:00`), +(toDate(ciAt) ?? 0))) / 6e4);
  return m >= c.ot.min ? Math.floor(m / c.ot.round) * c.ot.round : 0;
}
/** số phút tăng ca được tính công: đã duyệt, và lượt chấm của ngày đó hợp lệ */
export const otDone = (a?: Att) => (a?.otStatus === S.yes && ([S.ok, S.yes] as string[]).includes(a.status) ? a.otMins ?? a.ot?.mins ?? 0 : 0);
export const otHours = (mins: number) => String(Math.round((mins / 60) * 100) / 100).replace('.', ',');
const sunday = (d: string) => new Date(`${d}T00:00:00`).getDay() === 0;
/** số ngày nghỉ, không tính Chủ nhật */
export function leaveDays(from: string, to: string, half: string) { if (!from || !to || from > to) return 0; let n = 0; for (let d = from, i = 0; d <= to && i < 400; d = addDays(d, 1), i++) if (!sunday(d)) n++; return half && from === to ? n * 0.5 : n; }
export const leaveOn = (ls: Leave[], uid: string, d: string) => ls.find((l) => l.createdBy === uid && l.from <= d && d <= l.to && l.status === S.yes);
export const leaveCode = (l: Leave) => (l.half ? 'N' : l.type === 'Nghỉ không lương' ? 'KL' : 'P');
/** bảng công cả tháng của một người, ghép từ chấm công và đơn nghỉ đã duyệt */
export function monthCodes(uid: string, month: string, atts: Att[], leaves: Leave[], c: AttConfig) {
  const o: Record<string, string> = {};
  for (let i = 1; i <= new Date(+month.slice(0, 4), +month.slice(5, 7), 0).getDate(); i++) {
    const d = `${month}-${String(i).padStart(2, '0')}`, l = leaveOn(leaves, uid, d), k = codeOf(atts.find((a) => a.createdBy === uid && a.date === d), c);
    const v = k === 'X' ? 'X' : l && !sunday(d) ? leaveCode(l) : k; if (v) o[i] = v;
  }
  return o;
}

// ---------- người duyệt & người nhận thông báo ----------
/** đơn của người này do ai duyệt: Chỉ huy trưởng; nếu chính là CHT hoặc dự án chưa có CHT → Giám đốc */
export const byDirector = (p: Project, creator: string) => !Object.entries(p.members ?? {}).some(([u, r]) => r === MANAGER_ROLE && u !== creator);
export const canDecide = (me: UserProfile | null, p: Project, creator: string) => !!me && (isDirector(me) || (p.members?.[me.uid] === MANAGER_ROLE && creator !== me.uid));
export const approverLabel = (p: Project, creator: string) => (byDirector(p, creator) ? 'Giám đốc dự án' : 'Chỉ huy trưởng');
export function receivers(p: Project, users: UserProfile[], creator: string, kind: 'leave' | 'off' | 'ot') {
  const n = attOf(p).notify; if (!n[kind]) return [];
  const a = Object.entries(p.members ?? {}).filter(([, r]) => n.roles.includes(r)).map(([u]) => u);
  const b = users.filter((u) => u.role === 'director' && u.active !== false && (!n.dirs || n.dirs.includes(u.uid))).map((u) => u.uid);
  return [...new Set([...a, ...b])].filter((u) => u !== creator);
}
export const errText = (e: any) => (e?.code === 'permission-denied' ? 'Máy chủ từ chối: kiểm tra vị trí, ngày giờ trên máy, hoặc bạn không có quyền' : e?.message ?? 'Có lỗi');

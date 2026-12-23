/**
 * NHÂN LỰC TỪNG HỆ – lấy từ Báo cáo ngày (không lưu riêng).
 * Đầu giờ cán bộ hiện trường "Báo nhân lực": tạo báo cáo ngày ở dạng Nháp có `crewAt` (giờ báo); cuối ngày viết tiếp công việc, ảnh rồi gửi duyệt chính bản đó.
 */
import { useEffect, useState } from 'react';
import { addDoc, arrayUnion, doc, onSnapshot, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { itemsCol } from './hooks';
import { moduleEnabled } from './permissions';
import { addDays, todayStr } from './schedule';
import type { ItemRecord, Project } from './types';
import { useQuery } from './useAttendance';

const MOD = 'dailyReports';
export type Crew = { team: string; n: number | string };
/** off = hôm đó hệ này không thi công */
export type DayRep = ItemRecord & { date: string; sys?: string; area?: string; crew?: Crew[]; labor?: number; status: string; crewAt?: string; off?: boolean };
/** vai trò phải báo nhân lực đầu giờ */
export const REPORT_ROLES = ['ktht'];
export const DEFAULT_DUE = '09:00';
export const dueOf = (p: Project) => p.drAt || DEFAULT_DUE;
/** bản nháp thường chưa tính; nháp đã "Báo nhân lực" thì tính */
export const counted = (r: Record<string, any>) => r.status !== 'Nháp' || !!r.crewAt;
export const mins = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + (m || 0); };
export const nowMins = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
export const isWorkday = (d: string) => new Date(`${d}T00:00:00`).getDay() !== 0; // Chủ nhật không nhắc

export function useTick(ms = 20000) { const [, f] = useState(0); useEffect(() => { const t = setInterval(() => f((n) => n + 1), ms); return () => clearInterval(t); }, [ms]); }
/** báo cáo của mọi hệ trong 8 ngày gần nhất */
export function useWeekReports(pid: string) {
  const d = todayStr(), days = Array.from({ length: 8 }, (_, i) => addDays(d, i - 7));
  return { days, reps: useQuery<DayRep>(() => query(itemsCol(pid, MOD), where('date', 'in', days)), [pid, d]) };
}
/** dự án mà tôi là cán bộ hiện trường và hôm nay chưa báo nhân lực */
export function useManpowerDue(projects: Project[] | null) {
  const { profile } = useAuth(), me = profile?.uid ?? '', d = todayStr();
  const [m, setM] = useState<Record<string, boolean>>({}); useTick();
  const mine = (projects ?? []).filter((p) => !p.office && p.status === 'active' && REPORT_ROLES.includes(p.members?.[me] ?? '') && moduleEnabled(p, MOD));
  useEffect(() => {
    setM({}); const off = mine.map((p) => onSnapshot(query(itemsCol(p.id, MOD), where('createdBy', '==', me), where('date', '==', d)), (s) => setM((o) => ({ ...o, [p.id]: s.docs.some((x) => counted(x.data())) })), () => {}));
    return () => off.forEach((f) => f());
  }, [mine.map((p) => p.id).join(), me, d]);
  return isWorkday(d) ? mine.filter((p) => m[p.id] === false) : [];
}

export type Entry = { sys: string; team: string; n: string };
/** Ghi nhân lực hôm nay: mỗi hệ một báo cáo ngày. Báo cáo đã gửi duyệt thì không sửa ở đây. */
export async function saveManpower(p: Project, uid: string, reps: DayRep[], rows: { sys: string; crew: { team: string; n: number }[]; off: boolean }[]) {
  const d = todayStr(), at = new Date().toISOString(), locked: string[] = [];
  for (const r of rows) {
    const old = reps.find((x) => x.date === d && x.createdBy === uid && x.sys === r.sys && !x.area) ?? reps.find((x) => x.date === d && x.createdBy === uid && x.sys === r.sys);
    if (old && !['Nháp', 'Trả lại'].includes(old.status)) { locked.push(r.sys); continue; }
    const v = { crew: r.crew, labor: r.crew.reduce((s, c) => s + c.n, 0), off: r.off, crewAt: old?.crewAt ?? at }, h = { at, by: uid, action: old?.crewAt ? 'Sửa nhân lực' : 'Báo nhân lực', note: '' };
    if (old) await updateDoc(doc(itemsCol(p.id, MOD), old.id), { ...v, updatedAt: serverTimestamp(), updatedBy: uid, history: arrayUnion(h) });
    else await addDoc(itemsCol(p.id, MOD), { ...v, date: d, sys: r.sys, area: '', weather: 'Nắng', qty: [], work: '', next: '', issues: [], photos: [], accMat: [], accWork: [], status: 'Nháp', back: '', applied: false, history: [h], projectId: p.id, module: MOD, createdBy: uid, createdAt: serverTimestamp() });
  }
  return locked;
}

// ---------- nhắc bằng lịch điện thoại (đổ chuông cả khi không mở app) ----------
const TXT = 'Báo nhân lực công trường (CEME)', RULE = 'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR,SA', P2 = (n: number) => String(n).padStart(2, '0');
const slot = (due: string) => { const m = Math.max(0, mins(due) - 30), f = (x: number) => `${P2(Math.floor(x / 60))}${P2(x % 60)}00`; let d = addDays(todayStr(), 1); if (!isWorkday(d)) d = addDays(d, 1); d = d.replace(/-/g, ''); return [`${d}T${f(m)}`, `${d}T${f(m + 15)}`]; };
export const googleCal = (due: string) => { const [a, b] = slot(due); return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: TXT, dates: `${a}/${b}`, ctz: 'Asia/Ho_Chi_Minh', recur: RULE, details: `Báo số người từng hệ trước ${due}: ${location.origin}` })}`; };
export function downloadIcs(due: string) {
  const [a, b] = slot(due), s = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CEME//Bao nhan luc//VI', 'BEGIN:VEVENT', 'UID:bao-nhan-luc@ceme', `DTSTAMP:${a}`, `DTSTART:${a}`, `DTEND:${b}`, RULE, `SUMMARY:${TXT}`, `URL:${location.origin}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0M', `DESCRIPTION:${TXT}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const el = document.createElement('a'); el.href = URL.createObjectURL(new Blob([s], { type: 'text/calendar;charset=utf-8' })); el.download = 'nhac-bao-nhan-luc.ics'; el.click(); setTimeout(() => URL.revokeObjectURL(el.href), 5000);
}

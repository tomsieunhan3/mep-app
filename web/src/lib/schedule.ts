/**
 * Tính toán TIẾN ĐỘ THI CÔNG (chuyển từ tiendo.js của app Kho công trường)
 * Một công việc: { sys, name, loc, team, unit, qty, start, end, w, logs:[{id,date,qty,by,note,src}] }
 * Lũy kế, %, tình trạng, báo cáo tuần/tháng đều TÍNH RA, không lưu.
 */
import type { ItemRecord } from './types';

/** chậm hơn kế hoạch quá 10 điểm % thì báo "Chậm tiến độ" */
export const LAG = 10;

export type SchedLog = { id: string; date: string; qty: number; by: string; note?: string; src?: string };
export type SchedTask = ItemRecord & {
  sys?: string; name: string; loc?: string; team?: string; unit?: string; qty?: number;
  start: string; end: string; w?: number | null; note?: string; msp?: number; mspSrc?: string; logs?: SchedLog[];
};
export type SchedState = 'done' | 'ok' | 'wait' | 'late' | 'over';

export const STATE: Record<SchedState, { label: string; color: string; bar: string }> = {
  over: { label: 'Quá hạn', color: 'bg-rose-100 text-rose-700', bar: 'bg-rose-500' },
  late: { label: 'Chậm tiến độ', color: 'bg-amber-100 text-amber-800', bar: 'bg-amber-500' },
  ok: { label: 'Đúng tiến độ', color: 'bg-emerald-100 text-emerald-700', bar: 'bg-emerald-500' },
  wait: { label: 'Chưa bắt đầu', color: 'bg-slate-100 text-slate-600', bar: 'bg-slate-400' },
  done: { label: 'Hoàn thành', color: 'bg-blue-100 text-blue-700', bar: 'bg-blue-500' },
};
export const STATE_ORDER: SchedState[] = ['over', 'late', 'ok', 'wait', 'done'];

export const todayStr = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
export const r1 = (x: number) => Math.round(x * 10) / 10;
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export const taskCmp = (a: SchedTask, b: SchedTask) =>
  (a.sys || '').localeCompare(b.sys || '', 'vi') || (a.start || '').localeCompare(b.start || '') || (a.name || '').localeCompare(b.name || '', 'vi');

/** khối lượng đã làm trong khoảng [from, to] (bỏ trống = không giới hạn) */
export const doneQty = (t: SchedTask, to?: string, from?: string) =>
  (t.logs || []).reduce((s, l) => s + ((!from || l.date >= from) && (!to || l.date <= to) ? +l.qty || 0 : 0), 0);
export const pctDone = (t: SchedTask, to?: string) => {
  const q = +(t.qty ?? 0);
  return q > 0 ? Math.max(0, Math.min(100, (doneQty(t, to) / q) * 100)) : 0;
};
/** % kế hoạch chia đều theo ngày */
export const pctPlan = (t: SchedTask, d: string) => {
  if (!t.start || !t.end || d < t.start) return 0;
  if (d >= t.end) return 100;
  return ((days(t.start, d) + 1) / (days(t.start, t.end) + 1)) * 100;
};
export const weight = (t: SchedTask) => (+(t.w ?? 0) > 0 ? +(t.w as number) : Math.max(1, days(t.start, t.end) + 1));

export function finishDate(t: SchedTask) {
  let s = 0;
  const q = +(t.qty ?? 0);
  for (const l of [...(t.logs || [])].sort((a, b) => a.date.localeCompare(b.date))) {
    s += +l.qty || 0;
    if (q > 0 && s >= q - 1e-9) return l.date;
  }
  return '';
}

export function state(t: SchedTask, d = todayStr()): SchedState {
  const p = pctDone(t, d);
  if (p >= 100 - 1e-9) return 'done';
  if (d > t.end) return 'over';
  if (pctPlan(t, addDays(d, -1)) - p > LAG) return 'late';
  if (doneQty(t, d) <= 0) return 'wait';
  return 'ok';
}

const dm = (s: string) => { const [y, m, dd] = s.split('-'); return `${dd}/${m}/${y}`; };
export function stateNote(t: SchedTask, d = todayStr()) {
  const s = state(t, d);
  if (s === 'done') { const f = finishDate(t), n = f ? days(t.end, f) : 0; return n > 0 ? `Xong ${dm(f)}, trễ ${n} ngày` : f ? `Xong ${dm(f)}` : ''; }
  if (s === 'over') return `Quá hạn ${days(t.end, d)} ngày`;
  if (d < t.start) return `Bắt đầu sau ${days(d, t.start)} ngày`;
  return `Còn ${days(d, t.end)} ngày`;
}

/** % chung của dự án (bình quân theo tỷ trọng) */
export function summary(ts: SchedTask[], d = todayStr()) {
  let W = 0, a = 0, p = 0;
  const n: Record<SchedState, number> = { done: 0, ok: 0, wait: 0, late: 0, over: 0 };
  ts.forEach((t) => { const w = weight(t); W += w; a += w * pctDone(t, d); p += w * pctPlan(t, d); n[state(t, d)]++; });
  return { n, act: W ? a / W : 0, plan: W ? p / W : 0, total: ts.length };
}

/** khoảng ngày của kỳ báo cáo: tuần (T2–CN) hoặc tháng */
export function periodRange(pt: 'week' | 'month', dt: string): [string, string] {
  const d = new Date(dt + 'T00:00:00Z');
  const f = (x: Date) => x.toISOString().slice(0, 10);
  if (pt === 'month') return [f(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))), f(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)))];
  const wd = (d.getUTCDay() + 6) % 7, m = new Date(d.getTime() - wd * 864e5);
  return [f(m), f(new Date(m.getTime() + 6 * 864e5))];
}

export type ReportRow = { t: SchedTask; per: number; cum: number; p: number; pl: number; st: SchedState; notes: string };

/** Số liệu báo cáo tuần / tháng */
export function periodReport(all: SchedTask[], pt: 'week' | 'month', date: string) {
  const [from, to] = periodRange(pt, date);
  const today = todayStr();
  const d = to < today ? to : today;
  const ts = [...all].sort(taskCmp);
  const rows: ReportRow[] = ts
    .filter((t) => doneQty(t, to, from) > 0 || (t.start <= to && t.end >= from) || (t.start <= to && pctDone(t, to) < 100))
    .map((t) => ({
      t, per: doneQty(t, to, from), cum: doneQty(t, to), p: pctDone(t, d), pl: pctPlan(t, d), st: state(t, d),
      notes: (t.logs || []).filter((l) => l.date >= from && l.date <= to && l.note).map((l) => l.note).join('; '),
    }));
  const [nf, nt] = periodRange(pt, addDays(to, 1));
  const next = ts.filter((t) => pctDone(t, d) < 100 && t.start <= nt)
    .map((t) => ({ t, left: Math.max(0, (+(t.qty ?? 0)) - doneQty(t, d)), late: t.end < d, soon: t.end < nf }));
  const sum = summary(ts, d), prev = summary(ts, addDays(from, -1));
  const fin = ts.filter((t) => { const f = finishDate(t); return f && f >= from && f <= to; }).length;
  const act = rows.filter((r) => r.st !== 'done');
  const done = ts.filter((t) => pctDone(t, to) >= 100 - 1e-9)
    .map((t) => { const f = finishDate(t); return { t, fin: f, inPeriod: !!f && f >= from && f <= to }; })
    .sort((a, b) => String(b.fin).localeCompare(String(a.fin)));
  return { from, to, d, rows, act, done, next, nf, nt, sum, prev, fin };
}
/** hạng mục chậm kế hoạch → bắt buộc ghi lý do trước khi gửi báo cáo tuần */
export const isBehind = (r: ReportRow) => r.st !== 'done' && r.p < r.pl - 0.5;

export function reportLine(D: ReturnType<typeof periodReport>) {
  const diff = D.sum.act - D.sum.plan;
  return `Tiến độ chung đến ${dm(D.d)}: thực hiện ${r1(D.sum.act)}% / kế hoạch ${r1(D.sum.plan)}% (${diff >= 0 ? 'vượt' : 'chậm'} ${r1(Math.abs(diff))} điểm %). `
    + `Trong kỳ tăng ${r1(Math.max(0, D.sum.act - D.prev.act))} điểm %, hoàn thành ${D.fin} công việc. `
    + `Hiện có ${D.sum.n.late} công việc chậm tiến độ, ${D.sum.n.over} quá hạn, ${D.sum.n.done}/${D.sum.total} đã hoàn thành.`;
}

// ---------------- MS Project (.mpp / .xml) ----------------
export type MspRow = { uid: number; name: string; parent: number; summary: boolean; start: string; end: string; pct: number; team: string };

function loadReader(): Promise<any> {
  const w = window as any;
  if (w.MppReader) return Promise.resolve(w.MppReader);
  return new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = '/vendor/mpp-reader.js';
    s.onload = () => (w.MppReader ? ok(w.MppReader) : no(new Error('lib')));
    s.onerror = () => no(new Error('lib'));
    document.head.appendChild(s);
  });
}

export async function parseMsProject(file: File): Promise<{ rows: MspRow[]; title: string }> {
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext === 'xml') {
    const doc = new DOMParser().parseFromString(await file.text(), 'application/xml');
    const g = (n: Element, k: string) => n.getElementsByTagName(k)[0]?.textContent?.trim() ?? '';
    if (!doc.getElementsByTagName('Project').length || doc.getElementsByTagName('parsererror').length) throw new Error('xml');
    const R: Record<string, string> = {};
    [...doc.getElementsByTagName('Resource')].forEach((r) => (R[g(r, 'UID')] = g(r, 'Name')));
    const A: Record<string, string[]> = {};
    [...doc.getElementsByTagName('Assignment')].forEach((a) => { const n = R[g(a, 'ResourceUID')]; if (n) (A[g(a, 'TaskUID')] ??= []).push(n); });
    const out: MspRow[] = [], stack: number[] = [];
    [...doc.getElementsByTagName('Task')].forEach((t) => {
      const id = +g(t, 'UID'), lv = +g(t, 'OutlineLevel') || 0, nm = g(t, 'Name');
      if (!id || !lv || !nm || g(t, 'IsNull') === '1') return;
      stack.length = lv - 1;
      const parent = stack[lv - 2] || 0;
      stack[lv - 1] = id;
      out.push({ uid: id, name: nm, parent, summary: g(t, 'Summary') === '1', start: g(t, 'Start').slice(0, 10), end: g(t, 'Finish').slice(0, 10), pct: +g(t, 'PercentComplete') || 0, team: (A[String(id)] || []).join(', ') });
    });
    const pr = doc.getElementsByTagName('Project')[0];
    const ti = [...pr.children].find((x) => x.tagName === 'Title');
    return { rows: out, title: ti?.textContent?.trim() ?? '' };
  }
  if (ext !== 'mpp') throw new Error('type');
  const L = await loadReader();
  let p: any;
  try { p = L.readProject(new Uint8Array(await file.arrayBuffer())); } catch { throw new Error('mpp'); }
  const R: Record<string, string> = {};
  (p.resources || []).forEach((r: any) => (R[r.uid] = r.name));
  const A: Record<string, string[]> = {};
  (p.assignments || []).forEach((a: any) => { const n = R[a.resourceUid]; if (n) (A[a.taskUid] ??= []).push(n); });
  const par = new Set((p.tasks || []).map((t: any) => t.parentUid).filter(Boolean));
  const d = (x: any) => (x instanceof Date && !isNaN(+x) ? x.toISOString().slice(0, 10) : '');
  const rows = (p.tasks || []).filter((t: any) => t.uid && t.name).map((t: any) => ({
    uid: t.uid, name: String(t.name).trim(), parent: t.parentUid || 0, summary: par.has(t.uid),
    start: d(t.start), end: d(t.finish), pct: +t.percentComplete || 0, team: (A[t.uid] || []).join(', '),
  }));
  return { rows, title: String(p.title || '').trim() };
}

/**
 * BÓC TÁCH GIÁ TRỊ HỢP ĐỒNG THEO KHU → TẦNG → ZONE ĐỂ BÁO CÁO, THEO DÕI tiến độ và quá trình thanh toán
 * (không phải quy trình lập hồ sơ thanh toán với chủ đầu tư).
 * Phân hệ 'boqSplit' (bảo mật). Mỗi hợp đồng có các bản ghi (cùng contractId, khác kind). "Ô" = "<vị trí>|<hệ>".
 *  boq   : BOQ đang dùng + cây vị trí                      id = <hđ>
 *  lines : các dòng BOQ (chia khối, chuỗi JSON)            id = <hđ>_L_<ver>_<i>
 *  alloc : khối lượng đã chia của từng dòng, theo nhóm     id = <hđ>_A_<nhóm>   { a: { [mã dòng]: "vịtrí:KL;…" } }
 *  plan  : kế hoạch từng ô                                 id = <hđ>_P          { p: { [ô]: "từ;đến" } }
 *  prog  : % thực hiện lũy kế từng ô theo ngày cập nhật    id = <hđ>_G          { g: { [ô]: "ngày:%;ngày:%" } }
 *  pay   : một đợt thanh toán                              { c: "ô:%;…" (phần % của đợt), amt, apprValue, paidValue… }
 *  sum   : số liệu tổng hợp cho trang Báo cáo giá trị      id = <hđ>_S          (app tự ghi lại khi số liệu đổi)
 *
 * GIÁ TRỊ tính theo tỷ lệ khối lượng × thành tiền của dòng trong hợp đồng → chia hết 100% thì cộng lại đúng từng đồng.
 */
import type { Cell, Sheet } from './xlsReader';

export type Line = {
  k: string; area: string; sys: string; g: string; gn: string; loc?: string; code?: string; desc: string; spec?: string; model?: string; brand?: string;
  unit: string; qty: number; pm: number; pl: number; m: number; l: number; bs?: boolean; note?: string;
};
export type LocNode = { id: string; name: string; w?: number; zones?: { id: string; name: string; w?: number }[] };
export type Area = { id: string; name: string; floors: LocNode[] };
export type QMap = Record<string, number>;
export type Loc = { id: string; name: string; short: string; area: string; kind: 'area' | 'floor' | 'zone'; floor?: string; w: number; leaf: boolean };

export const clean = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();
export const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
export const sysKey = (s: string) => hash(clean(s).toLowerCase());
export const amount = (x: Line) => x.m + x.l;
export const round = (n: number, d = 3) => Math.round((n + Number.EPSILON) * 10 ** d) / 10 ** d;
export const EPS = 5e-4;

// ===================== ĐỌC BOQ =====================
export type Check = { sheet: string; name: string; file: number; sum: number };
export type Parsed = { lines: Line[]; checks: Check[]; skipped: string[]; total: number };
const ROMAN = /^(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)$/;
const isLoc = (s: string) => /^(tầng|hầm|tum|mái)(\s|$)/i.test(s);
const num = (v: Cell | undefined) => (typeof v === 'number' && isFinite(v) ? v : 0);

export function parseBoq(sheets: Sheet[]): Parsed {
  const lines: Line[] = [], checks: Check[] = [], skipped: string[] = [], seen = new Map<string, number>();
  let fileTotal: number | null = null;
  for (const sh of sheets) {
    const hr = sh.rows.findIndex((r) => r.some((c) => /^stt$/i.test(clean(c))) && r.some((c) => /mô tả/i.test(clean(c))));
    const H = hr >= 0 ? sh.rows[hr].map((c) => clean(c).toLowerCase()) : [];
    const find = (re: RegExp, from = 0) => H.findIndex((x, i) => i >= from && re.test(x ?? ''));
    const cS = find(/^stt$/), cD = find(/mô tả/), cU = find(/^(đvt|đơn vị)/), cQ = find(/khối lượng/, Math.max(cU, 0)), cP = find(/đơn giá/), cA = find(/thành tiền/);
    if ([cS, cD, cU, cQ, cP, cA].some((x) => x < 0)) {
      const t = sh.rows.find((r) => r.some((c) => /^tổng cộng/i.test(clean(c))));
      const n = t?.filter((c): c is number => typeof c === 'number').pop();
      if (n) fileTotal = n; else skipped.push(sh.name);
      continue;
    }
    const cSpec = find(/quy cách/), cModel = find(/mã hiệu/), cBrand = find(/thương hiệu/), cN = find(/ghi chú/, cA);
    const coded = cS >= 3 && sh.rows.slice(hr + 1).some((r) => clean(r[cS - 1]) && num(r[cA + 2]));
    let sys = '', g = '', gn = '', topG = '', topN = '', loc = '', sec: Check | null = null, sheetSum = 0;
    for (const r of sh.rows.slice(hr + 1)) {
      const raw = r[cS], stt = typeof raw === 'number' ? String(round(raw, 2)) : clean(raw);
      const desc = clean(r[cD]), unit = clean(r[cU]), code = coded ? clean(r[cS - 1]) : '';
      if (!desc) continue;
      if (/^tổng cộng/i.test(desc)) { checks.push({ sheet: sh.name, name: 'Tổng cộng sheet', file: num(r[cA + 2]), sum: sheetSum }); break; }
      if (ROMAN.test(stt)) {
        sys = desc; g = ''; gn = ''; topG = ''; topN = ''; loc = '';
        sec = { sheet: sh.name, name: desc, file: num(r[cA + 2]), sum: 0 }; checks.push(sec); continue;
      }
      const item = !!unit && unit.toLowerCase() !== 'tầng' && typeof r[cQ] === 'number' && (!coded || !!code);
      if (stt && !item) {
        loc = '';
        if (/^\d+$/.test(stt)) { topG = stt; topN = desc; g = stt; gn = desc; } else { g = stt; gn = topN && stt.startsWith(topG + '.') ? `${topN} › ${desc}` : desc; }
        continue;
      }
      if (!item) { if (isLoc(desc)) loc = desc; continue; }
      const rawArea = coded ? clean(r[cS - 3]) : sh.name, area = rawArea.replace(/-(bs|hm)$/i, '') || sh.name;
      const x: Line = {
        k: '', area, sys: sys || 'Chưa phân hệ', g: stt || g, gn: stt ? desc : gn || sys, desc, unit, qty: num(r[cQ]),
        pm: num(r[cP]), pl: num(r[cP + 1]), m: num(r[cA]), l: num(r[cA + 1]),
      };
      if (loc) x.loc = loc;
      if (code) x.code = code;
      if (cSpec >= 0 && typeof r[cSpec] === 'string' && clean(r[cSpec]) !== desc) x.spec = clean(r[cSpec]).slice(0, 300);
      if (cModel >= 0 && typeof r[cModel] === 'string') x.model = clean(r[cModel]);
      if (cBrand >= 0 && typeof r[cBrand] === 'string') x.brand = clean(r[cBrand]);
      if (coded && (/-bs$/i.test(rawArea) || /-bs$/i.test(clean(r[cS - 2])))) x.bs = true;
      if (cN >= 0 && clean(r[cN])) x.note = clean(r[cN]);
      // mã dòng theo NỘI DUNG (không theo số thứ tự dòng) → nhập lại phụ lục điều chỉnh vẫn giữ phần đã chia
      const base = hash([area, x.sys, x.gn, loc, code, desc, x.model ?? ''].join('|').toLowerCase()), n = seen.get(base) ?? 0;
      seen.set(base, n + 1); x.k = `L${base}${n ? '_' + n : ''}`;
      lines.push(x);
      const v = num(r[cA + 2]); sheetSum += v; if (sec) sec.sum += v;
      if (Math.abs(v - amount(x)) > 2) checks.push({ sheet: sh.name, name: `Dòng "${desc.slice(0, 50)}": vật tư + nhân công ≠ tổng`, file: v, sum: amount(x) });
    }
  }
  const total = lines.reduce((s, x) => s + amount(x), 0);
  if (fileTotal !== null) checks.push({ sheet: 'Bảng tổng hợp', name: 'Tổng cộng hợp đồng (chưa VAT)', file: fileTotal, sum: total });
  return { lines, checks, skipped, total };
}
/** lệch do làm tròn trong Excel (vài trăm đồng) được bỏ qua */
export const checkOk = (c: Check) => Math.abs(c.file - c.sum) <= 1000;

/** nhóm bóc tách = khu + hệ + hạng mục (mỗi nhóm lưu 1 bản ghi alloc) */
export const groupKey = (x: Line) => hash([x.area, sysKey(x.sys), x.gn].join('|'));

// ===================== VỊ TRÍ =====================
/** "Tầng 5-8; 11-27; 30-45" → ['T5'…]; "Tầng hầm 1" / "Tầng hầm B1" → ['B1'] */
export function floorsOf(label: string, onlyBasement = false): string[] {
  const s = clean(label).toLowerCase(), out: string[] = [];
  const add = (x: string) => { if (!out.includes(x)) out.push(x); };
  const basement = onlyBasement || /hầm/.test(s);
  if (/kttm/.test(s)) { add('KT'); add('Mái'); }
  if (/kỹ thuật/.test(s)) add('KT');
  if (/tum/.test(s)) add('Tum');
  if (/mái/.test(s)) add('Mái');
  for (const m of s.matchAll(/([bt])?(\d+)\s*(?:[-–]\s*[bt]?(\d+))?/g)) {
    const a = +m[2], b = Math.min(m[3] ? +m[3] : a, a + 150), pre = m[1] ? m[1].toUpperCase() : basement ? 'B' : 'T';
    for (let i = a; i <= b; i++) add(pre + i);
  }
  return out;
}
const floorRank = (n: string) => (/^B\d+$/.test(n) ? -+n.slice(1) : /^T\d+$/.test(n) ? +n.slice(1) : ({ KT: 1000, Tum: 1001, Mái: 1002 } as Record<string, number>)[n] ?? 999);

/** cây vị trí gợi ý từ nhãn tầng có trong BOQ (T1…Tmax cho đủ, không sót tầng). Có cây cũ thì chỉ BỔ SUNG khu / tầng còn thiếu. Mã vị trí ngắn: khu "2", tầng "2T45", zone "2T45z1" */
export function suggestTree(lines: Line[], old: Area[] = []): Area[] {
  const tree: Area[] = old.map((a) => ({ ...a, floors: [...a.floors] }));
  for (const name of new Set(lines.map((x) => x.area))) {
    const fs = new Set(lines.filter((x) => x.area === name && x.loc).flatMap((x) => floorsOf(x.loc!)));
    for (const p of ['B', 'T']) { const mx = Math.max(0, ...[...fs].filter((f) => new RegExp(`^${p}\\d+$`).test(f)).map((f) => +f.slice(1))); for (let i = 1; i <= mx; i++) fs.add(p + i); }
    let a = tree.find((t) => t.name === name);
    if (!a) { a = { id: String(Math.max(0, ...tree.map((t) => +t.id)) + 1), name, floors: [] }; tree.push(a); }
    const miss = [...fs].filter((f) => !a!.floors.some((x) => x.name === f));
    if (miss.length) a.floors = [...a.floors, ...miss.map((f) => ({ id: `${a!.id}${f.replace('Mái', 'Mai')}`, name: f }))].sort((x, y) => floorRank(x.name) - floorRank(y.name));
  }
  return tree;
}
export function flatten(tree: Area[]): Loc[] {
  return tree.flatMap((a) => [
    { id: a.id, name: `${a.name} – chung`, short: 'Chung', area: a.name, kind: 'area' as const, w: 0, leaf: true },
    ...a.floors.flatMap((f) => [
      { id: f.id, name: `${a.name} – ${f.name}`, short: f.name, area: a.name, kind: 'floor' as const, w: f.w ?? 0, leaf: !f.zones?.length },
      ...(f.zones ?? []).map((z) => ({ id: z.id, name: `${a.name} – ${f.name} – ${z.name}`, short: `${f.name}.${z.name}`, area: a.name, kind: 'zone' as const, floor: f.id, w: z.w ?? 0, leaf: true })),
    ]),
  ]);
}

// ===================== KHỐI LƯỢNG =====================
export const enc = (m: QMap) => Object.entries(m).filter(([, q]) => Math.abs(q) > 1e-9).map(([k, q]) => `${k}:${round(q, 8)}`).join(';');
export const dec = (s?: string): QMap => { const o: QMap = {}; if (s) for (const p of s.split(';')) { const i = p.lastIndexOf(':'); if (i > 0) o[p.slice(0, i)] = Number(p.slice(i + 1)) || 0; } return o; };
export const sumQ = (m?: QMap) => { let s = 0; for (const k in m) s += m[k]; return s; };

const WHOLE = /^(cái|bộ|tủ|bình|hộp|bể|chiếc|quả|con|đầu)$/i;
/** chia qty theo hệ số; vật tư đếm được (cái, bộ, tủ…) chia thành số nguyên; tổng luôn đúng bằng qty */
export function splitQty(qty: number, targets: { id: string; w: number }[], unit: string): QMap {
  const W = targets.reduce((s, t) => s + t.w, 0), out: QMap = {};
  if (!(qty > 0) || !(W > 0)) return out;
  const step = WHOLE.test(unit) && Math.abs(qty - Math.round(qty)) < 1e-9 ? 1 : 0.01;
  const N = Math.floor(qty / step + 1e-6), part = targets.map((t, i) => { const e = (N * t.w) / W; return { id: t.id, n: Math.floor(e + 1e-9), f: e - Math.floor(e + 1e-9), i }; });
  let left = N - part.reduce((s, p) => s + p.n, 0);
  for (const p of [...part].sort((a, b) => b.f - a.f || a.i - b.i)) { if (left <= 0) break; if (p.f > 1e-9) { p.n++; left--; } }
  part.forEach((p) => { if (p.n) out[p.id] = round(p.n * step, 4); });
  const rest = round(qty - sumQ(out), 8);
  if (Math.abs(rest) > 1e-9) { const big = part.reduce((a, p) => (p.n > a.n ? p : a), part[0]); out[big.id] = round((out[big.id] ?? 0) + rest, 8); }
  return out;
}
/** chia theo nhãn tầng ghi sẵn trong BOQ; null = nhãn không có / không khớp cây vị trí */
export function splitByLabel(x: Line, tree: Area[]): QMap | null {
  if (!x.loc || !x.qty) return null;
  const a = tree.find((t) => t.name === x.area), want = floorsOf(x.loc);
  const fs = want.map((n) => a?.floors.find((f) => f.name.toLowerCase() === n.toLowerCase()));
  if (!want.length || fs.some((f) => !f)) return null;
  const targets = fs.flatMap((f) => (f!.zones?.length ? f!.zones.map((z) => ({ id: z.id, w: (z.w || 1) / f!.zones!.reduce((s, y) => s + (y.w || 1), 0) })) : [{ id: f!.id, w: 1 }]));
  return splitQty(x.qty, targets, x.unit);
}

/** giá trị của khối lượng q thuộc dòng x (vật tư, nhân công) */
export const valM = (x: Line, q: number) => (x.qty ? (x.m * q) / x.qty : 0);
export const valL = (x: Line, q: number) => (x.qty ? (x.l * q) / x.qty : 0);

// ===================== KẾ HOẠCH – THỰC HIỆN – THANH TOÁN =====================
export type Pay = { id: string; no: number; name: string; date: string; c?: string; amt?: number; apprValue?: number; paidValue?: number; paidDate?: string; note?: string; createdBy: string };
export const cellKey = (loc: string, sys: string) => `${loc}|${sysKey(sys)}`;
/** giá trị hợp đồng của từng ô vị trí × hệ */
export function cellValues(lines: Line[], alloc: Record<string, QMap>) {
  const out: QMap = {};
  for (const x of lines) { const a = alloc[x.k]; for (const id in a) { const k = cellKey(id, x.sys); out[k] = (out[k] ?? 0) + valM(x, a[id]) + valL(x, a[id]); } }
  return out;
}
/** % thực hiện lũy kế của ô tại ngày d (lần cập nhật gần nhất không sau d) */
export function doneAt(series: string | undefined, d: string) { let best = '', v = 0; const m = dec(series); for (const t in m) if (t <= d && t > best) { best = t; v = m[t]; } return v; }
export const setDone = (series: string | undefined, d: string, v: number) => Object.entries({ ...dec(series), [d]: v }).sort(([a], [b]) => a.localeCompare(b)).map(([t, n]) => `${t}:${round(n, 2)}`).join(';');
export const payPct = (pays: Pay[]) => { const o: QMap = {}; pays.forEach((p) => { const m = dec(p.c); for (const k in m) o[k] = (o[k] ?? 0) + m[k]; }); return o; };
/** giá trị một đợt: theo % từng ô; chưa phân theo tầng thì lấy số nhập tay */
export const payAmount = (p: Pick<Pay, 'c' | 'amt'>, cv: QMap) => { const m = dec(p.c); let s = 0; for (const k in m) s += ((cv[k] ?? 0) * m[k]) / 100; return s || Number(p.amt) || 0; };

export type MonthRow = { m: string; k: number; d: number; p: number; r: number };
export type Sum = {
  name: string; contractNo: string; total: number; split: number; planned: number; plan: number; done: number; pay: number; appr: number; recv: number; asOf: string; progDate: string;
  sys: { area: string; sys: string; v: number; d: number; p: number }[]; months: MonthRow[]; pays: { name: string; date: string; v: number; appr: number; recv: number; note: string }[];
};
/** số liệu báo cáo của một hợp đồng tính đến ngày td. months: LŨY KẾ cuối mỗi tháng (kế hoạch, thực hiện, thanh toán, đã nhận) */
export function report(x: { lines: Line[]; alloc: Record<string, QMap>; plan: Record<string, string>; prog: Record<string, string>; pays: Pay[] }, name: string, contractNo: string, td: string): Sum {
  const cv = cellValues(x.lines, x.alloc), keys = Object.keys(cv), pp = payPct(x.pays);
  const okPlan = keys.filter((k) => /^\d.*;\d/.test(x.plan[k] ?? ''));
  const planV = (d: string) => okPlan.reduce((s, k) => s + cv[k] * planPct(x.plan[k], d), 0), doneV = (d: string) => keys.reduce((s, k) => s + (cv[k] * doneAt(x.prog[k], d)) / 100, 0);
  const pays = [...x.pays].sort((a, b) => a.date.localeCompare(b.date) || a.no - b.no).map((p) => ({ name: p.name, date: p.date, v: payAmount(p, cv), appr: Number(p.apprValue) || 0, recv: Number(p.paidValue) || 0, rd: p.paidDate || p.date, note: p.note ?? '' }));
  const progDates = keys.flatMap((k) => Object.keys(dec(x.prog[k]))).filter((d) => d <= td).sort();
  const ds = [...okPlan.flatMap((k) => x.plan[k].split(';')), ...progDates, ...pays.flatMap((p) => [p.date, p.rd])].filter(Boolean).sort();
  const months_ = ds.length ? months(ds[0], ds[ds.length - 1] > td ? ds[ds.length - 1] : td) : [];
  const sys = new Map<string, Sum['sys'][number]>();
  for (const l of x.lines) {
    const id = `${l.area}|${l.sys}`, o = sys.get(id) ?? { area: l.area, sys: l.sys, v: 0, d: 0, p: 0 }, a = x.alloc[l.k]; o.v += amount(l);
    for (const q in a) { const k = cellKey(q, l.sys), v = valM(l, a[q]) + valL(l, a[q]); o.d += (v * doneAt(x.prog[k], td)) / 100; o.p += (v * (pp[k] ?? 0)) / 100; }
    sys.set(id, o);
  }
  const tot = (f: (p: (typeof pays)[number]) => number) => pays.reduce((s, p) => s + f(p), 0), R = Math.round;
  return {
    name, contractNo, asOf: td, progDate: progDates[progDates.length - 1] ?? '', total: R(x.lines.reduce((s, l) => s + amount(l), 0)), split: R(keys.reduce((s, k) => s + cv[k], 0)),
    planned: R(okPlan.reduce((s, k) => s + cv[k], 0)), plan: R(planV(td)), done: R(doneV(td)), pay: R(tot((p) => p.v)), appr: R(tot((p) => p.appr)), recv: R(tot((p) => p.recv)),
    sys: [...sys.values()].map((o) => ({ ...o, v: R(o.v), d: R(o.d), p: R(o.p) })),
    months: months_.map((m) => { const e = monthEnd(m), n = e < td ? e : td; return { m, k: R(planV(e)), d: R(doneV(n)), p: R(pays.filter((p) => p.date <= e).reduce((s, p) => s + p.v, 0)), r: R(pays.filter((p) => p.rd <= e).reduce((s, p) => s + p.recv, 0)) }; }),
    pays: pays.map(({ rd, ...p }) => ({ ...p, v: R(p.v) })),
  };
}
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
/** tình trạng: so giá trị đã thực hiện với kế hoạch đến nay (dưới 90% là chậm, trên 110% là vượt) */
export function status(s: Pick<Sum, 'plan' | 'done' | 'planned' | 'total'>): [string, string] {
  if (s.total && s.done >= s.total * 0.9995) return ['Hoàn thành', 'bg-emerald-100 text-emerald-700'];
  if (!s.planned) return ['Chưa có kế hoạch', 'bg-slate-100 text-slate-600'];
  if (!s.plan) return s.done ? ['Vượt kế hoạch', 'bg-emerald-100 text-emerald-700'] : ['Chưa đến kế hoạch', 'bg-slate-100 text-slate-600'];
  const r = s.done / s.plan;
  return r < 0.9 ? [`Chậm: đạt ${Math.floor(r * 100)}% kế hoạch`, 'bg-rose-100 text-rose-700'] : r > 1.1 ? ['Vượt kế hoạch', 'bg-emerald-100 text-emerald-700'] : ['Đúng kế hoạch', 'bg-blue-100 text-blue-700'];
}
const D = 864e5;
/** % kế hoạch tính đến hết ngày d (chia đều theo ngày) */
export function planPct(range: string | undefined, d: string) {
  const [s, e] = (range ?? '').split(';');
  if (!s || !e || d < s) return 0;
  if (d >= e) return 1;
  return (Math.round((Date.parse(d) - Date.parse(s)) / D) + 1) / (Math.round((Date.parse(e) - Date.parse(s)) / D) + 1);
}
export const monthEnd = (ym: string) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
export function months(from: string, to: string) {
  const out: string[] = []; let [y, m] = from.split('-').map(Number);
  while (out.length < 120) { const s = `${y}-${String(m).padStart(2, '0')}`; if (s > to.slice(0, 7)) break; out.push(s); if (++m > 12) { m = 1; y++; } }
  return out;
}

/** số nhập tay / dán từ Excel kiểu Việt Nam: 1.234,5 · 1234,5 · 1234.5 */
export function parseNum(t: string): number | null {
  let s = t.replace(/[\s₫đ%]/g, '');
  if (!s || s === '-') return 0;
  if (/^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '');
  else if (s.includes(',') && s.lastIndexOf('.') > s.lastIndexOf(',')) s = s.replace(/,/g, '');
  const n = Number(s.replace(',', '.'));
  return isFinite(n) ? n : null;
}
export const fmtQ = (n?: number) => (n ? String(round(n, 4)).replace('.', ',') : '');
/** triệu / tỷ cho bảng nhiều cột */
export const fmtTr = (n: number) => (Math.abs(n) < 500 ? '' : new Intl.NumberFormat('vi-VN', { maximumFractionDigits: Math.abs(n) < 1e8 ? 1 : 0 }).format(n / 1e6));

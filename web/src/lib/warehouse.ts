/**
 * KHO VẬT TƯ – tính toán (chuyển từ index.html app Kho công trường)
 * Chỉ lưu PHIẾU; tồn kho, vật tư ở tổ đội, hao hụt, định mức... đều TÍNH RA nên luôn khớp.
 */
import type { FileRef, ItemRecord } from './types';

export type DocType = 'Nhập' | 'Xuất' | 'Hoàn trả' | 'Hao hụt' | 'Nhận chuyển' | 'Chuyển đi';
export const DOC_TYPES: Record<DocType, { pre: string; label: string; title: string; color: string; who: string }> = {
  'Nhập': { pre: 'PN', label: 'Nhập kho', title: 'PHIẾU NHẬP KHO', color: 'bg-emerald-100 text-emerald-700', who: 'Nhà cung cấp' },
  'Xuất': { pre: 'BG', label: 'Bàn giao tổ đội', title: 'BIÊN BẢN BÀN GIAO VẬT TƯ CHO TỔ ĐỘI', color: 'bg-blue-100 text-blue-700', who: 'Tổ đội nhận' },
  'Hoàn trả': { pre: 'HT', label: 'Hoàn trả', title: 'PHIẾU HOÀN TRẢ VẬT TƯ VỀ KHO', color: 'bg-violet-100 text-violet-700', who: 'Tổ đội trả' },
  'Hao hụt': { pre: 'HH', label: 'Hao hụt', title: 'BIÊN BẢN HAO HỤT VẬT TƯ', color: 'bg-rose-100 text-rose-700', who: 'Tổ đội / tại kho' },
  // quy đổi từ phiếu Luân chuyển vật tư, không lập trực tiếp ở Kho
  'Nhận chuyển': { pre: 'LC', label: 'Nhận luân chuyển', title: '', color: 'bg-teal-100 text-teal-800', who: 'Dự án giao' },
  'Chuyển đi': { pre: 'LC', label: 'Luân chuyển đi', title: '', color: 'bg-cyan-100 text-cyan-800', who: 'Dự án nhận' },
};

export type Line = { code: string; qty: number; note?: string; loc?: string };
export type FileGroups = Partial<Record<'dn' | 'co' | 'cq' | 'bb' | 'sign', FileRef[]>>;
export const FILE_GROUPS: { key: keyof FileGroups; label: string; only?: DocType }[] = [
  { key: 'dn', label: 'Phiếu giao hàng NCC', only: 'Nhập' },
  { key: 'co', label: 'CO', only: 'Nhập' },
  { key: 'cq', label: 'CQ', only: 'Nhập' },
  { key: 'bb', label: 'Biên bản nghiệm thu vật tư đầu vào', only: 'Nhập' },
  { key: 'sign', label: 'Bản cứng đã ký' },
];
export const CO_OPTS = ['Có', 'Chưa có, sẽ bổ sung', 'Không có'];

export type WhDoc = ItemRecord & {
  no: string; type: DocType; date: string; team?: string; sup?: string; dn?: string; req?: string;
  sys?: string; loc?: string; reason?: string; note?: string; lines: Line[];
  insp?: 'Đạt' | 'Không đạt'; inspNote?: string; co?: string; cq?: string; files?: FileGroups;
};
export type CatItem = { id: string; code: string; name: string; spec?: string; unit?: string; group?: string; min?: number; loc?: string; /** khu vực lấy từ đề mục file Excel: Tầng hầm › Sprinkler › Thiết bị */ area?: string };
export type Supplier = { id: string; name: string; items?: string; phone?: string };
export type Team = { id: string; name: string; leader?: string; phone?: string; proj?: string };
export type Quota = ItemRecord & { sys: string; loc: string; code: string; qty: number; note?: string };
export type Contract = ItemRecord & { code: string; qty: number; note?: string };

export const ITEM_GROUPS = ['Ống & phụ kiện', 'Van & thiết bị', 'Dây & cáp điện', 'Máng & thang cáp', 'Thiết bị điện', 'Thiết bị chữa cháy', 'Thiết bị báo cháy', 'Ống gió & phụ kiện', 'Vật tư phụ', 'Khác'];

const inRange = (d: string, from?: string, to?: string) => (!from || d >= from) && (!to || d <= to);

export type Move = { 'Nhập': number; 'Xuất': number; 'Hoàn trả': number; 'Hao hụt': number; 'HH tổ': number; 'Nhận chuyển': number; 'Chuyển đi': number };
const zero = (): Move => ({ 'Nhập': 0, 'Xuất': 0, 'Hoàn trả': 0, 'Hao hụt': 0, 'HH tổ': 0, 'Nhận chuyển': 0, 'Chuyển đi': 0 });

/** Phát sinh theo mã vật tư trong khoảng ngày */
export function moves(docs: WhDoc[], from?: string, to?: string) {
  const m: Record<string, Move> = {};
  for (const d of docs) {
    if (!inRange(d.date, from, to)) continue;
    for (const l of d.lines ?? []) {
      const k = d.type === 'Hao hụt' && d.team ? 'HH tổ' : d.type;
      (m[l.code] ??= zero())[k] += +l.qty || 0;
    }
  }
  return m;
}
export const stockFromMove = (x?: Move) => (x ? x['Nhập'] - x['Xuất'] + x['Hoàn trả'] - x['Hao hụt'] + x['Nhận chuyển'] - x['Chuyển đi'] : 0);
/** Tồn kho đến ngày `to` */
export function stock(docs: WhDoc[], to?: string) {
  const m = moves(docs, undefined, to), r: Record<string, number> = {};
  for (const c in m) r[c] = stockFromMove(m[c]);
  return r;
}
/** Vật tư đang nằm ở từng tổ đội: bàn giao − hoàn trả − hao hụt tại tổ */
export function holdings(docs: WhDoc[]) {
  const h: Record<string, Record<string, number>> = {};
  for (const d of docs) {
    if (d.type === 'Nhập' || !d.team) continue;
    const sign = d.type === 'Xuất' ? 1 : -1;
    for (const l of d.lines ?? []) { const o = (h[d.team] ??= {}); o[l.code] = (o[l.code] ?? 0) + sign * (+l.qty || 0); }
  }
  return h;
}
export function stockState(min: number | undefined, q: number) {
  if (q <= 0) return { label: 'Hết hàng', color: 'bg-rose-100 text-rose-700' };
  if (q < (+(min ?? 0) || 0)) return { label: 'Dưới định mức', color: 'bg-amber-100 text-amber-800' };
  return { label: 'Đủ hàng', color: 'bg-emerald-100 text-emerald-700' };
}
export function nextNo(docs: WhDoc[], type: DocType) {
  const p = DOC_TYPES[type].pre + '-';
  let n = 0;
  docs.forEach((d) => { if (d.no?.startsWith(p)) n = Math.max(n, parseInt(d.no.slice(p.length)) || 0); });
  return p + String(n + 1).padStart(4, '0');
}
export const missingSign = (d: WhDoc) => !(d.files?.sign?.length);
export const missingInsp = (d: WhDoc) => d.type === 'Nhập' && !(d.files?.bb?.length);

/** "Tầng 6 - Tầng 10", "T3, T5", "Hầm 1 - Hầm 3" → danh sách tầng / zone */
export function expandLocs(s: string): string[] {
  const out: string[] = [];
  for (const raw of s.split(/[,;]/).map((x) => x.trim()).filter(Boolean)) {
    const m = raw.match(/^(.*?)(\d+)\s*[-–]\s*(?:(.*?)(\d+))$/);
    if (m && (!m[3] || m[3].trim() === m[1].trim() || !m[3].trim())) {
      const a = +m[2], b = +m[4];
      if (b >= a && b - a <= 200) { for (let i = a; i <= b; i++) out.push(`${m[1]}${i}`.trim()); continue; }
    }
    out.push(raw);
  }
  return [...new Set(out)];
}

/** Định mức theo tầng: định mức / đã giao (bàn giao − hoàn trả có ghi vị trí) / còn lại */
export function quotaTable(quotas: Quota[], docs: WhDoc[]) {
  const key = (loc: string, sys: string, code: string) => `${loc}||${sys}||${code}`;
  const rows = new Map<string, { loc: string; sys: string; code: string; quota: number; given: number }>();
  for (const q of quotas) {
    const k = key(q.loc, q.sys, q.code);
    const r = rows.get(k) ?? { loc: q.loc, sys: q.sys, code: q.code, quota: 0, given: 0 };
    r.quota += +q.qty || 0; rows.set(k, r);
  }
  for (const d of docs) {
    if (d.type !== 'Xuất' && d.type !== 'Hoàn trả') continue;
    for (const l of d.lines ?? []) {
      const loc = l.loc || d.loc;
      if (!loc) continue;
      const k = key(loc, d.sys ?? '', l.code);
      const r = rows.get(k) ?? { loc, sys: d.sys ?? '', code: l.code, quota: 0, given: 0 };
      r.given += (d.type === 'Xuất' ? 1 : -1) * (+l.qty || 0); rows.set(k, r);
    }
  }
  return [...rows.values()];
}

/** So sánh khối lượng hợp đồng với đã nhập / đã bàn giao */
export const CT_WARN = 90;
export function contractRows(contracts: Contract[], docs: WhDoc[], basis: 'Nhập' | 'Xuất') {
  const m = moves(docs);
  return contracts.map((c) => {
    const used = basis === 'Nhập' ? (m[c.code]?.['Nhập'] ?? 0) : (m[c.code]?.['Xuất'] ?? 0) - (m[c.code]?.['Hoàn trả'] ?? 0);
    const pct = c.qty > 0 ? (used / c.qty) * 100 : 0;
    const st = pct > 100 + 1e-9 ? 'over' : pct >= CT_WARN ? 'warn' : 'ok';
    return { c, used, pct, st: st as 'over' | 'warn' | 'ok' };
  });
}
export const CT_STATE = {
  over: { label: 'Vượt hợp đồng', color: 'bg-rose-100 text-rose-700', bar: 'bg-rose-500' },
  warn: { label: `Gần hết (≥${CT_WARN}%)`, color: 'bg-amber-100 text-amber-800', bar: 'bg-amber-500' },
  ok: { label: 'Trong hợp đồng', color: 'bg-emerald-100 text-emerald-700', bar: 'bg-emerald-500' },
};

/** Bỏ dấu để tìm kiếm */
export const unacc = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
export const textMatch = (hay: string, q: string) => { const h = unacc(hay); return unacc(q).split(/\s+/).filter(Boolean).every((w) => h.includes(w)); };

/** Đọc bảng dán từ Excel (tab) hoặc CSV */
export function parseTable(text: string): string[][] {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
  const sep = lines.some((l) => l.includes('\t')) ? '\t' : ',';
  return lines.map((l) => {
    if (sep === '\t') return l.split('\t').map((x) => x.trim());
    const out: string[] = []; let cur = '', q = false;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === ',') { out.push(cur.trim()); cur = ''; } else cur += ch;
    }
    out.push(cur.trim());
    return out;
  });
}

/**
 * NHẬP DỮ LIỆU KHO TỪ EXCEL (mẫu "QLVT – DATA" của cán bộ kho)
 *  - Sheet vật tư:      STT · Mã VT · Tên VT · Quy cách / Thông số · ĐVT · KLHĐ · ghi chú
 *  - Sheet nhà cung cấp: STT · Tên NCC · Tên vật tư
 * Dòng có mã = vật tư; dòng chỉ có tên = đề mục (hệ › hạng mục › tầng), không nhập nhưng dùng để ghi khu vực.
 * Đuôi mã: H = tầng hầm, T = tầng nổi, N = kho tự thêm, không có trong hợp đồng.
 */
import { unacc, type CatItem, type Contract } from './warehouse';

export type Cell = string | number;
export type RawSheet = { name: string; rows: Cell[][]; formula: Set<string> };
export type Field = 'code' | 'name' | 'spec' | 'unit' | 'qty' | 'note' | 'group' | 'min' | 'loc';
export type ColMap = Partial<Record<Field, number>>;
export const FIELDS: { key: Field; label: string; need?: boolean; re: RegExp }[] = [
  { key: 'code', label: 'Mã vật tư', need: true, re: /^ma( so)?( vt| vat tu| hang| vat lieu)?$/ },
  { key: 'name', label: 'Tên vật tư', need: true, re: /^ten( vt| vat tu| hang| vat lieu)?( |$)|^mo ta|^dien giai|^noi dung/ },
  { key: 'spec', label: 'Quy cách', re: /quy cach|thong so|ma hieu/ },
  { key: 'unit', label: 'Đơn vị tính', re: /^dvt|don vi/ },
  { key: 'qty', label: 'Khối lượng hợp đồng', re: /klhd|kl hd|khoi luong/ },
  { key: 'note', label: 'Ghi chú', re: /ghi chu/ },
  { key: 'group', label: 'Nhóm', re: /^nhom/ },
  { key: 'min', label: 'Tồn tối thiểu', re: /toi thieu/ },
  { key: 'loc', label: 'Vị trí trong kho', re: /^vi tri/ },
];
export const colName = (i: number) => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));
const str = (v: Cell | undefined) => String(v ?? '').trim();
const key = (s: string) => unacc(s).replace(/\s+/g, ' ').trim();

export async function readBook(file: File): Promise<RawSheet[]> {
  const ExcelJS = (await import('exceljs')).default, wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const val = (v: any): Cell => {
    if (v === null || v === undefined || typeof v === 'boolean') return '';
    if (typeof v === 'number') return v;
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if (typeof v !== 'object') return String(v);
    if ('richText' in v) return v.richText.map((x: any) => x.text).join('');
    if ('formula' in v || 'sharedFormula' in v) return v.result?.error ? '' : val(v.result);
    return 'text' in v ? val(v.text) : '';
  };
  return wb.worksheets.map((ws) => {
    const rows: Cell[][] = [], formula = new Set<string>();
    ws.eachRow({ includeEmpty: false }, (r, rn) => { const a: Cell[] = []; r.eachCell({ includeEmpty: false }, (c, cn) => { a[cn - 1] = val(c.value); const f = c.value as any; if (f && typeof f === 'object' && ('formula' in f || 'sharedFormula' in f)) formula.add(`${rn - 1}:${cn - 1}`); }); rows[rn - 1] = a; });
    for (let i = 0; i < rows.length; i++) rows[i] = Array.from(rows[i] ?? [], (x) => x ?? '');
    return { name: ws.name, rows, formula };
  });
}

/** Tự nhận dòng tiêu đề và cột; người dùng chỉnh lại được trên màn hình */
export function detectItems(s: RawSheet): { head: number; map: ColMap } | null {
  for (let i = 0; i < Math.min(20, s.rows.length); i++) {
    const h = s.rows[i].map((c) => key(str(c))), map: ColMap = {}, used = new Set<number>();
    for (const f of FIELDS) { const c = h.findIndex((x, j) => x && !used.has(j) && f.re.test(x)); if (c >= 0) { map[f.key] = c; used.add(c); } }
    if (map.code !== undefined && map.name !== undefined) return { head: i, map };
  }
  return null;
}
export function readSuppliers(s: RawSheet): { name: string; items: string }[] | null {
  for (let i = 0; i < Math.min(20, s.rows.length); i++) {
    const h = s.rows[i].map((c) => key(str(c))), n = h.findIndex((x) => /^(ten )?(ncc|nha cung cap)$/.test(x));
    if (n < 0) continue;
    const it = h.findIndex((x) => /vat tu|mat hang/.test(x)), m = new Map<string, { name: string; items: string }>();
    for (const r of s.rows.slice(i + 1)) { const name = str(r[n]).replace(/\s+/g, ' '), items = it >= 0 ? str(r[it]) : ''; if (!name) continue; const o = m.get(key(name)); if (!o) m.set(key(name), { name, items }); else if (items && !o.items.includes(items)) o.items = [o.items, items].filter(Boolean).join(', '); }
    return [...m.values()];
  }
  return null;
}

/** 3.928,1 · 3928,1 · 3928.1 → 3928.1 */
export function toNum(v: Cell | undefined): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = str(v).replace(/\s/g, ''); if (!s) return null;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) || /^-?\d+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, '');
  const n = Number(s); return Number.isFinite(n) ? n : null;
}

const SYS: [RegExp, string][] = [[/^EX(IT)?-/, 'Đèn thoát hiểm'], [/^KHI-/, 'Chữa cháy khí'], [/^BC-/, 'Báo cháy'], [/^CC-/, 'Chữa cháy']];
export const PARTS: Record<string, string> = { H: 'Tầng hầm', T: 'Tầng nổi', N: 'Ngoài hợp đồng' };
const isLot = (u: string) => u === 'lô' || u === 'gói';
/** Nhóm suy từ mã, tên (file mẫu không có cột nhóm) */
export function guessGroup(code: string, name: string) {
  const c = `${code}-`, n = key(name);
  if (/^vat tu (phu|va phu kien)|^phu kien va vat tu phu/.test(n) || /-(VTP|THEPV)-/.test(c)) return /^day |^cap /.test(n) && !/day (dai|day|thit|dai)/.test(n) ? 'Dây & cáp điện' : 'Vật tư phụ';
  if (/-(CAP)-/.test(c) || /^(cap|day) /.test(n)) return 'Dây & cáp điện';
  if (/^ong gio/.test(n)) return 'Ống gió & phụ kiện';
  if (/^(mang|thang) cap/.test(n)) return 'Máng & thang cáp';
  if (/-BOM-/.test(c)) return 'Van & thiết bị';
  if (/-DEN-/.test(c)) return 'Thiết bị điện';
  if (/-(DP|PTCC|CCL)-/.test(c) || /^KHI-(BS-)?KHI-/.test(c) || /chua chay|dau phun|chong chay lan/.test(n)) return 'Thiết bị chữa cháy';
  if (/-(VAN|BN|CVK)-/.test(c) || /^(van|y loc|may bom|dong ho ap luc)/.test(n)) return 'Van & thiết bị';
  if (/^BC-(BS-)?BC-/.test(c)) return 'Thiết bị báo cháy';
  if (/-(OT|PK|OLD)-/.test(c) || /^(ong|te|cut|con|kep|bich|mang song) /.test(n)) return 'Ống & phụ kiện';
  if (/-TD-/.test(c) || /^(den|tu dien)/.test(n)) return 'Thiết bị điện';
  return 'Khác';
}

export type ImpRow = {
  line: number; code: string; name: string; spec: string; unit: string; qty: number | null; note: string; group: string; min?: number; loc?: string;
  sys: string; part: string; area: string; lot: boolean; formula: boolean;
  /** new: mã mới · upd: có khác biệt · same: giống hệt · diff: mã đã có nhưng là vật tư khác · moved: vật tư đã có ở mã khác · dup: trùng mã trong file */
  st: 'new' | 'upd' | 'same' | 'diff' | 'moved' | 'dup'; why: string; old?: CatItem; oldQty?: number;
};
const LEVEL = (s: string) => (s === s.toUpperCase() && /[A-ZÀ-Ỹ]{3}/.test(s) ? 0 : /^(he |he thong|khu vuc|phan he thong|truc )/.test(key(s)) ? 1 : /^(tang|ham|zone|khu|block)/.test(key(s)) ? 3 : 2);

export function parseItems(s: RawSheet, head: number, map: ColMap) {
  const rows: ImpRow[] = [], path: string[] = [], seen = new Set<string>(); let heads = 0;
  const g = (r: Cell[], f: Field) => (map[f] === undefined ? '' : r[map[f]!] ?? '');
  s.rows.slice(head + 1).forEach((r, i) => {
    const code = str(g(r, 'code')).toUpperCase().replace(/\s+/g, ''), full = str(g(r, 'name')), line = head + 2 + i;
    if (!full) return;
    if (!code) { heads++; if (/^(tong cong|mo ta cong viec)/.test(key(full))) return; const l = LEVEL(full); path.length = Math.min(path.length, l); path[l] = full; return; }
    // tên nhiều dòng (tủ chữa cháy…): dòng đầu là tên, phần còn lại đưa vào quy cách
    const nl = full.split(/\r?\n/).map((x) => x.trim()).filter(Boolean), sp = str(g(r, 'spec')), spec = [sp === '0' ? '' : sp.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).join('; '), ...nl.slice(1).map((x) => x.replace(/^-\s*/, ''))].filter(Boolean).join('; ');
    const name = nl[0].replace(/\s+/g, ' ').replace(/[:\s]+$/, ''), unit = str(g(r, 'unit')).toLowerCase(), pk = code.match(/\d([HTN])$/)?.[1] ?? '', min = toNum(g(r, 'min'));
    const area = pk === 'N' ? '' : [PARTS[pk], ...path.slice(1)].filter((x, j, a) => x && a.indexOf(x) === j).map((x) => x!.trim()).join(' › ');
    rows.push({ line, code, name, spec, unit, qty: toNum(g(r, 'qty')), note: str(g(r, 'note')), group: str(g(r, 'group')) || guessGroup(code, name), ...(min !== null ? { min } : {}), ...(str(g(r, 'loc')) ? { loc: str(g(r, 'loc')) } : {}),
      sys: SYS.find(([re]) => re.test(code))?.[1] ?? (path[0] || 'Khác'), part: PARTS[pk] ?? 'Khác', area, lot: isLot(unit), formula: map.code !== undefined && s.formula.has(`${line - 1}:${map.code}`), st: seen.has(code) ? 'dup' : 'new', why: seen.has(code) ? 'Trùng mã với dòng trên trong file' : '' });
    seen.add(code);
  });
  return { rows, heads };
}

const nk = (s?: string) => key(s ?? '').replace(/[^a-z0-9]+/g, '');
export const stem = (c: string) => c.replace(/\d+(?=[A-Z]*$)/, '#');
/** Đối chiếu với danh mục và khối lượng hợp đồng đang có trong app */
export function compare(rows: ImpRow[], catalog: CatItem[], contracts: Contract[]) {
  const by = new Map(catalog.map((c) => [c.code, c])), ct = new Map(contracts.map((c) => [c.code, c.qty])), inFile = new Map(rows.map((r) => [r.code, nk(r.name)]));
  // bỏ qua mã vẫn đúng vật tư đó trong file (cùng tên cáp ở hầm B1, B2 là hai mã thật)
  const same = new Map(catalog.filter((c) => inFile.get(c.code) !== nk(c.name)).map((c) => [`${stem(c.code)}|${nk(c.name)}|${nk(c.spec)}|${nk(c.unit)}`, c.code]));
  return rows.map((r): ImpRow => {
    if (r.st === 'dup') return r;
    const old = by.get(r.code), oldQty = ct.get(r.code), x = { ...r, old, oldQty };
    if (!old) { const m = same.get(`${stem(r.code)}|${nk(r.name)}|${nk(r.spec)}|${nk(r.unit)}`); return m ? { ...x, st: 'moved', why: `Vật tư này đang có mã ${m}` } : { ...x, st: 'new', why: '' }; }
    if (nk(old.name) !== nk(r.name)) return { ...x, st: 'diff', why: `Trong app mã này là: ${old.name}` };
    const ch = Object.keys(patchOf(x)); return { ...x, st: ch.length ? 'upd' : 'same', why: ch.length ? `Đổi ${ch.map((k) => ({ name: 'tên', spec: 'quy cách', unit: 'ĐVT', area: 'khu vực', min: 'tồn tối thiểu', loc: 'vị trí', group: 'nhóm' })[k] ?? k).join(', ')}` : '' };
  });
}
/** Chỉ ghi phần khác; ô trống trong file không xóa dữ liệu đang có, nhóm đã chọn trong app được giữ nguyên */
export function patchOf(r: ImpRow): Record<string, string | number> {
  const o = r.old, p: Record<string, string | number> = {}, put = (k: 'name' | 'spec' | 'unit' | 'area' | 'min' | 'loc', v?: string | number) => { if (v !== undefined && v !== '' && v !== (o?.[k] ?? '')) p[k] = v; };
  put('name', r.name); put('spec', r.spec); put('unit', r.unit); put('area', r.area); put('min', r.min); put('loc', r.loc);
  if (!o?.group) p.group = r.group;
  return p;
}

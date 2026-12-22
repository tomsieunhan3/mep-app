/**
 * Đọc file Excel ngay trên trình duyệt (không gửi file đi đâu): .xls (Excel 97–2003, BIFF8) tự đọc, .xlsx dùng exceljs.
 * Trả về từng sheet dạng bảng giá trị; ô công thức lấy kết quả đã tính sẵn trong file.
 */
import { oleFile } from './ole';

export type Cell = string | number | null;
/** look: định dạng để XEM (chỉ có khi đọc .xls): ô gộp [r1,r2,c1,c2], độ rộng cột (px), kiểu từng ô */
export type Look = { merges: number[][]; widths: number[]; hidden: Set<number>; style: (r: number, c: number) => { bold?: boolean; fmt?: string; align?: number; mid?: boolean; wrap?: boolean; size?: number } | undefined };
export type Sheet = { name: string; rows: Cell[][]; look?: Look };

export async function readWorkbook(file: File): Promise<Sheet[]> {
  const buf = await file.arrayBuffer();
  const b = new Uint8Array(buf);
  if (b[0] === 0xd0 && b[1] === 0xcf) return readXls(b);
  if (b[0] === 0x50 && b[1] === 0x4b) return readXlsx(buf);
  throw new Error('File không phải Excel (.xls / .xlsx)');
}

async function readXlsx(buf: ArrayBuffer): Promise<Sheet[]> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  return wb.worksheets.map((ws) => {
    const rows: Cell[][] = [];
    ws.eachRow({ includeEmpty: false }, (row, r) => {
      const out: Cell[] = [];
      row.eachCell({ includeEmpty: false }, (c, col) => {
        if (c.isMerged && c.master.address !== c.address) return; // ô gộp: chỉ lấy ô đầu (giống .xls)
        let v: any = c.value;
        if (v && typeof v === 'object') {
          if ('result' in v || 'formula' in v || 'sharedFormula' in v) v = v.result ?? null;
          else if ('richText' in v) v = v.richText.map((x: any) => x.text).join('');
          else if ('text' in v) v = v.text;
          else v = null;
          if (v && typeof v === 'object') v = null;
        }
        out[col - 1] = typeof v === 'number' || typeof v === 'string' ? v : v == null ? null : String(v);
      });
      rows[r - 1] = out;
    });
    return { name: ws.name, rows: fill(rows) };
  });
}
const fill = (rows: Cell[][]) => Array.from({ length: rows.length }, (_, i) => Array.from(rows[i] ?? [], (x) => x ?? null));

// ---------------- .xls ----------------
function workbookStream(b: Uint8Array): Uint8Array {
  const w = oleFile(b)('Workbook');
  if (!w) throw new Error('Không đọc được file .xls này (bản quá cũ). Hãy mở bằng Excel và lưu lại dạng .xlsx');
  return w;
}

function readXls(file: Uint8Array): Sheet[] {
  const b = workbookStream(file);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u16 = (o: number) => dv.getUint16(o, true), u32 = (o: number) => dv.getUint32(o, true);
  const chars = (o: number, n: number, wide: boolean) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(wide ? u16(o + i * 2) : b[o + i]); return s; };
  const rk = (o: number) => {
    const x = u32(o);
    let v: number;
    if (x & 2) v = dv.getInt32(o, true) >> 2;
    else { const t = new DataView(new ArrayBuffer(8)); t.setUint32(4, (x & 0xfffffffc) >>> 0, true); v = t.getFloat64(0, true); }
    return x & 1 ? v / 100 : v;
  };
  const meta: { name: string; pos: number }[] = [];
  let sst: string[] = [];
  const fonts: { bold: boolean; size: number }[] = [], fmts: Record<number, string> = {}, xfs: { bold: boolean; fmt?: string; align: number; mid: boolean; wrap: boolean; size?: number }[] = [], xfRaw: number[][] = [];
  // ----- phần chung -----
  for (let o = 0; o + 4 <= b.length;) {
    const id = u16(o), len = u16(o + 2), p = o + 4;
    if (id === 0x809 && o === 0 && u16(p) !== 0x600) throw new Error('File .xls bản quá cũ. Hãy mở bằng Excel và lưu lại dạng .xlsx');
    if (id === 0x2f) throw new Error('File Excel có đặt mật khẩu – bỏ mật khẩu rồi thử lại');
    if (id === 0x85 && b[p + 5] === 0) meta.push({ pos: u32(p), name: chars(p + 8, b[p + 6], !!(b[p + 7] & 1)) });
    if (id === 0x31) fonts.push({ bold: u16(p + 6) >= 700, size: u16(p) / 20 });
    if (id === 0x41e) fmts[u16(p)] = chars(p + 5, u16(p + 2), !!(b[p + 4] & 1));
    if (id === 0xe0) xfRaw.push([u16(p), u16(p + 2), b[p + 6]]);
    if (id === 0xfc) {
      const segs: [number, number][] = [[p, p + len]];
      let q = p + len;
      while (q + 4 <= b.length && u16(q) === 0x3c) { segs.push([q + 4, q + 4 + u16(q + 2)]); q += 4 + u16(q + 2); }
      sst = readSst(segs);
    }
    if (id === 0x0a) break;
    o = p + len;
  }
  const BUILTIN: Record<number, string> = { 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 14: 'dd/mm/yyyy', 15: 'dd/mm/yyyy', 16: 'dd/mm', 17: 'mm/yyyy', 22: 'dd/mm/yyyy hh:mm', 37: '#,##0', 38: '#,##0', 39: '#,##0.00', 40: '#,##0.00', 41: '#,##0', 42: '#,##0', 43: '#,##0.00', 44: '#,##0.00' };
  xfRaw.forEach(([f, n, al]) => xfs.push({ bold: !!fonts[f > 3 ? f - 1 : f]?.bold, size: fonts[f > 3 ? f - 1 : f]?.size, wrap: !!(al & 8), fmt: fmts[n] ?? BUILTIN[n], align: al & 7, mid: ((al >> 4) & 7) === 1 }));
  function readSst(segs: [number, number][]) {
    let si = 0, o = segs[0][0] + 8;
    const total = u32(segs[0][0] + 4), out: string[] = [];
    const roll = () => { while (si < segs.length - 1 && o >= segs[si][1]) { o = segs[si + 1][0] + (o - segs[si][1]); si++; } };
    for (let k = 0; k < total; k++) {
      roll();
      let n = u16(o); const fl = b[o + 2]; o += 3;
      let runs = 0, ext = 0, wide = !!(fl & 1), s = '';
      if (fl & 8) { runs = u16(o); o += 2; }
      if (fl & 4) { ext = u32(o); o += 4; }
      while (n > 0) {
        if (o >= segs[si][1]) { if (si >= segs.length - 1) break; si++; o = segs[si][0]; wide = !!(b[o] & 1); o++; } // chuỗi vắt qua khối: có thêm 1 byte cờ
        const m = Math.min(n, Math.floor((segs[si][1] - o) / (wide ? 2 : 1)));
        if (m <= 0) { o = segs[si][1]; continue; }
        s += chars(o, m, wide); o += m * (wide ? 2 : 1); n -= m;
      }
      o += runs * 4 + ext;
      out.push(s);
    }
    return out;
  }
  // ----- từng sheet -----
  return meta.map(({ name, pos }) => {
    const rows: Cell[][] = [], xf = new Map<number, number>(), merges: number[][] = [], widths: number[] = [], hidden = new Set<number>();
    const set = (r: number, c: number, v: Cell) => { (rows[r] ??= [])[c] = v; };
    const mark = (r: number, c: number, x: number) => xf.set(r * 256 + c, x);
    let depth = 0, wait: [number, number] | null = null;
    for (let o = pos; o + 4 <= b.length;) {
      const id = u16(o), len = u16(o + 2), p = o + 4;
      if (id === 0x809) depth++;
      else if (id === 0x0a) { if (--depth <= 0) break; }
      else if (depth === 1) {
        if (id === 0xfd || id === 0x203 || id === 0x27e || id === 0x204 || id === 0x06) mark(u16(p), u16(p + 2), u16(p + 4));
        else if (id === 0xbd) for (let i = 0; i * 6 + 6 <= len - 6; i++) mark(u16(p), u16(p + 2) + i, u16(p + 4 + i * 6));
        else if (id === 0xe5) for (let i = 0; i < u16(p); i++) merges.push([0, 2, 4, 6].map((k) => u16(p + 2 + i * 8 + k)));
        else if (id === 0x7d) for (let c = u16(p); c <= Math.min(255, u16(p + 2)); c++) { widths[c] = Math.round((u16(p + 4) / 256) * 7 + 5); if (u16(p + 8) & 1) hidden.add(c); }
        if (id === 0xfd) set(u16(p), u16(p + 2), sst[u32(p + 6)] ?? '');
        else if (id === 0x203) set(u16(p), u16(p + 2), dv.getFloat64(p + 6, true));
        else if (id === 0x27e) set(u16(p), u16(p + 2), rk(p + 6));
        else if (id === 0xbd) { const r = u16(p), c = u16(p + 2); for (let i = 0; i * 6 + 6 <= len - 6; i++) set(r, c + i, rk(p + 4 + i * 6 + 2)); }
        else if (id === 0x204) set(u16(p), u16(p + 2), chars(p + 9, u16(p + 6), !!(b[p + 8] & 1)));
        else if (id === 0x06) {
          if (u16(p + 12) !== 0xffff) set(u16(p), u16(p + 2), dv.getFloat64(p + 6, true));
          else if (b[p + 6] === 0) wait = [u16(p), u16(p + 2)];
        } else if (id === 0x207 && wait) { set(wait[0], wait[1], chars(p + 3, u16(p), !!(b[p + 2] & 1))); wait = null; }
      }
      o = p + len;
    }
    return { name, rows: fill(rows), look: { merges, widths, hidden, style: (r, c) => xfs[xf.get(r * 256 + c) ?? -1] } };
  });
}

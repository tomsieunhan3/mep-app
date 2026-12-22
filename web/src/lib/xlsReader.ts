/**
 * Đọc file Excel ngay trên trình duyệt (không gửi file đi đâu): .xls (Excel 97–2003, BIFF8) tự đọc, .xlsx dùng exceljs.
 * Trả về từng sheet dạng bảng giá trị; ô công thức lấy kết quả đã tính sẵn trong file.
 */
export type Cell = string | number | null;
export type Sheet = { name: string; rows: Cell[][] };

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
/** lấy luồng "Workbook" trong file OLE */
function workbookStream(b: Uint8Array): Uint8Array {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u32 = (o: number) => dv.getUint32(o, true), u16 = (o: number) => dv.getUint16(o, true);
  const ss = 1 << u16(30), ms = 1 << u16(32), cutoff = u32(56), per = ss / 4;
  const END = 0xfffffffa; // mã đặc biệt từ đây trở lên
  const at = (s: number) => (s + 1) * ss;
  const max = Math.ceil(b.length / ss);
  const fatSecs: number[] = [];
  for (let i = 0; i < 109; i++) { const s = u32(76 + i * 4); if (s < END) fatSecs.push(s); }
  for (let s = u32(68), n = 0; s < END && n < max; n++) {
    for (let i = 0; i < per - 1; i++) { const x = u32(at(s) + i * 4); if (x < END) fatSecs.push(x); }
    s = u32(at(s) + (per - 1) * 4);
  }
  const next = (s: number) => { const f = fatSecs[Math.floor(s / per)]; return f === undefined ? 0xffffffff : u32(at(f) + (s % per) * 4); };
  const chain = (start: number) => {
    const secs: number[] = [];
    for (let s = start; s < END; s = next(s)) { if (secs.length > max) throw new Error('File Excel bị lỗi cấu trúc'); secs.push(s); }
    const out = new Uint8Array(secs.length * ss);
    secs.forEach((x, i) => out.set(b.subarray(at(x), at(x) + ss), i * ss));
    return out;
  };
  const dir = chain(u32(48)), dd = new DataView(dir.buffer);
  let root: { start: number; size: number } | null = null, wb: { start: number; size: number } | null = null;
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const nl = dd.getUint16(o + 64, true), type = dir[o + 66];
    if (!type || nl < 2) continue;
    let name = '';
    for (let i = 0; i < nl - 2; i += 2) name += String.fromCharCode(dd.getUint16(o + i, true));
    const e = { start: dd.getUint32(o + 116, true), size: dd.getUint32(o + 120, true) };
    if (type === 5) root = e;
    else if (/^workbook$/i.test(name)) wb = e;
  }
  if (!wb) throw new Error('Không đọc được file .xls này (bản quá cũ). Hãy mở bằng Excel và lưu lại dạng .xlsx');
  if (wb.size >= cutoff || !root) return chain(wb.start).subarray(0, wb.size);
  const mini = chain(root.start), mf = chain(u32(60)), md = new DataView(mf.buffer), out = new Uint8Array(Math.ceil(wb.size / ms) * ms);
  for (let s = wb.start, i = 0; s < END && i * ms < wb.size; s = md.getUint32(s * 4, true), i++) out.set(mini.subarray(s * ms, s * ms + ms), i * ms);
  return out.subarray(0, wb.size);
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
  // ----- phần chung -----
  for (let o = 0; o + 4 <= b.length;) {
    const id = u16(o), len = u16(o + 2), p = o + 4;
    if (id === 0x809 && o === 0 && u16(p) !== 0x600) throw new Error('File .xls bản quá cũ. Hãy mở bằng Excel và lưu lại dạng .xlsx');
    if (id === 0x2f) throw new Error('File Excel có đặt mật khẩu – bỏ mật khẩu rồi thử lại');
    if (id === 0x85 && b[p + 5] === 0) meta.push({ pos: u32(p), name: chars(p + 8, b[p + 6], !!(b[p + 7] & 1)) });
    if (id === 0xfc) {
      const segs: [number, number][] = [[p, p + len]];
      let q = p + len;
      while (q + 4 <= b.length && u16(q) === 0x3c) { segs.push([q + 4, q + 4 + u16(q + 2)]); q += 4 + u16(q + 2); }
      sst = readSst(segs);
    }
    if (id === 0x0a) break;
    o = p + len;
  }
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
    const rows: Cell[][] = [];
    const set = (r: number, c: number, v: Cell) => { (rows[r] ??= [])[c] = v; };
    let depth = 0, wait: [number, number] | null = null;
    for (let o = pos; o + 4 <= b.length;) {
      const id = u16(o), len = u16(o + 2), p = o + 4;
      if (id === 0x809) depth++;
      else if (id === 0x0a) { if (--depth <= 0) break; }
      else if (depth === 1) {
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
    return { name, rows: fill(rows) };
  });
}

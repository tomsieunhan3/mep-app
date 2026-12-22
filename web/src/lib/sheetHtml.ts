/** Dựng bảng HTML để XEM file Excel (.xls / .xlsx): ô gộp, độ rộng cột, đậm, màu nền, căn lề, định dạng số – ngày. Mọi nội dung đã mã hóa ký tự. */
import { readWorkbook, type Cell } from './xlsReader';

export type SheetView = { name: string; html: string; note: string; zoom: number };
type V = { v: any; fmt?: string; css?: string; rich?: string; wrap?: boolean; fill?: boolean; px?: number; al?: string };
const MAX = 3000;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const colName = (i: number) => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const p2 = (n: number) => String(n).padStart(2, '0');

export function fmtCell(v: any, fmt?: string): string {
  if (v === null || v === undefined) return '';
  const parts = (fmt ?? '').split(';');
  if (v === 0 && parts.length > 2 && !/[0#]/.test(parts[2].replace(/"[^"]*"/g, ''))) return parts[2].includes('-') ? '-' : ''; // kiểu kế toán: số 0 hiện "-"
  const f = parts[0].replace(/"[^"]*"|\\.|\[[^\]]*\]|_.|\*./g, '');
  const isDate = /[dy]|m{3,}|h:|:mm/i.test(f) && !/general/i.test(f);
  if (v instanceof Date || (typeof v === 'number' && isDate)) {
    const d = v instanceof Date ? v : new Date(Math.round((v - 25569) * 864e5)); if (isNaN(+d)) return String(v);
    const day = /[dy]/i.test(f) || !isDate ? (/d/i.test(f) || !isDate ? `${p2(d.getUTCDate())}/` : '') + `${p2(d.getUTCMonth() + 1)}` + (/y/i.test(f) || !isDate ? `/${d.getUTCFullYear()}` : '') : '';
    return [day, /h/i.test(f) ? `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}` : ''].filter(Boolean).join(' ');
  }
  if (typeof v !== 'number') return typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v);
  if (fmt && !/[0#?@]|general/i.test(parts[0])) return parts[0].replace(/["\\]|_.|\*./g, '').trim(); // định dạng chỉ có chữ cố định, VD "-"
  const dec = f.match(/\.([0#?]+)/)?.[1], min = dec ? dec.replace(/[^0]/g, '').length : 0;
  if (f.includes('%')) return (v * 100).toLocaleString('vi-VN', { minimumFractionDigits: min, maximumFractionDigits: dec?.length ?? 0 }) + '%';
  if (/[0#]/.test(f)) return v.toLocaleString('vi-VN', { minimumFractionDigits: min, maximumFractionDigits: dec?.length ?? 0, useGrouping: f.includes(',') });
  return v.toLocaleString('vi-VN', { maximumFractionDigits: 6, useGrouping: false });
}

function build(name: string, rows: number, cols: number, at: (r: number, c: number) => V | undefined, merges: number[][], width: (c: number) => number, hideC: (c: number) => boolean, hideR: (r: number) => boolean, zoom = 1): SheetView {
  let R = 0, C = 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const x = at(r, c)?.v; if (x !== undefined && x !== null && x !== '') { R = Math.max(R, r + 1); C = Math.max(C, c + 1); } }
  merges.forEach(([r1, r2, c1, c2]) => { if (r1 < R && c1 < C) { R = Math.max(R, Math.min(rows, r2 + 1)); C = Math.max(C, Math.min(cols, c2 + 1)); } });
  const cut = R > MAX; R = Math.min(R, MAX);
  const vc: number[] = []; for (let c = 0; c < C; c++) if (!hideC(c)) vc.push(c);
  const vr: number[] = []; for (let r = 0; r < R; r++) if (!hideR(r)) vr.push(r);
  const head = new Map<string, [number, number]>(), skip = new Set<string>();
  for (const [r1, r2, c1, c2] of merges) {
    if (r1 >= R || c1 >= C) continue;
    const rs = vr.filter((r) => r >= r1 && r <= r2), cs = vc.filter((c) => c >= c1 && c <= c2); if (!rs.length || !cs.length) continue;
    rs.forEach((r) => cs.forEach((c) => skip.add(`${r},${c}`))); skip.delete(`${rs[0]},${cs[0]}`); head.set(`${rs[0]},${cs[0]}`, [rs.length, cs.length]);
    if (rs[0] !== r1 || cs[0] !== c1) moved.set(`${rs[0]},${cs[0]}`, [r1, c1]);
  }
  const vw = (c: number) => Math.max(24, Math.min(600, width(c)));
  const body = vr.map((r) => { let eat = 0; return `<tr><th>${r + 1}</th>${vc.map((c, ci) => {
    if (eat > 0) { eat--; return ''; }
    const k = `${r},${c}`; if (skip.has(k)) return '';
    const [mr, mc] = moved.get(k) ?? [r, c], x = at(mr, mc), h = head.get(k), num = typeof x?.v === 'number', txt = fmtCell(x?.v, x?.fmt);
    // chữ dài không bật xuống dòng: tràn sang các ô trống bên phải như Excel
    let over = 0;
    if (!h && !num && txt && !x?.wrap && !txt.includes('\n') && (!x?.al || x.al === 'left')) {
      const need = txt.length * (x?.px ?? 13) * 0.56 + 10; let have = vw(c);
      while (have < need && ci + over + 1 < vc.length) { const n = vc[ci + over + 1], y = at(r, n), kn = `${r},${n}`; if (skip.has(kn) || head.has(kn) || y?.fill || (y?.v !== undefined && y.v !== null && y.v !== '')) break; have += vw(n); over++; }
      eat = over;
    }
    return `<td${over ? ` colspan="${over + 1}"` : ''}${h ? `${h[0] > 1 ? ` rowspan="${h[0]}"` : ''}${h[1] > 1 ? ` colspan="${h[1]}"` : ''}` : ''}${num || x?.css ? ` style="${num ? 'text-align:right;white-space:nowrap;' : ''}${x?.css ?? ''}"` : ''}>${(x?.rich ?? esc(txt)).replace(/\n/g, '<br>')}</td>`;
  }).join('')}</tr>`; }).join('');
  moved.clear();
  const w = vc.map(vw);
  const note = [cut && `Chỉ hiện ${MAX} dòng đầu, tải về để xem hết.`, (vr.length < R || vc.length < C) && 'File có dòng / cột đang ẩn, không hiện ở đây.'].filter(Boolean).join(' ');
  return { name, note, zoom, html: R ? `<table class="xl" style="width:${w.reduce((a, b) => a + b, 40)}px"><colgroup><col style="width:40px">${w.map((x) => `<col style="width:${x}px">`).join('')}</colgroup><thead><tr><th></th>${vc.map((c) => `<th>${colName(c)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>` : '<p class="empty">Sheet trống</p>' };
}
const moved = new Map<string, [number, number]>();
const AL = ['', 'left', 'center', 'right', 'left', 'justify', 'center'];
const THEME = ['FFFFFF', '000000', 'E7E6E6', '44546A', '4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47'];
const color = (c: any) => {
  if (!c) return '';
  if (typeof c.argb === 'string' && /^[0-9a-f]{8}$/i.test(c.argb)) return `#${c.argb.slice(2)}`;
  if (c.theme === undefined || !THEME[c.theme]) return '';
  const t = c.tint ?? 0; return '#' + [0, 2, 4].map((i) => { const v = parseInt(THEME[c.theme].slice(i, i + 2), 16); return Math.round(t < 0 ? v * (1 + t) : v + (255 - v) * t).toString(16).padStart(2, '0'); }).join('');
};

export async function sheetsToHtml(blob: Blob): Promise<SheetView[]> {
  const buf = await blob.arrayBuffer(), b = new Uint8Array(buf);
  if (b[0] !== 0x50) {
    return (await readWorkbook(new File([buf], 'a.xls'))).map(({ name, rows, look }) => {
      const cols = rows.reduce((m, r) => Math.max(m, r.length), 0);
      return build(name, rows.length, cols, (r, c) => { const v: Cell | undefined = rows[r]?.[c]; if (v === null || v === undefined) return undefined; const s = look?.style(r, c); return { v, fmt: s?.fmt, wrap: s?.wrap, px: (s?.size ?? 10) * 1.333, al: AL[s?.align ?? 0], css: `${s?.size && s.size !== 10 ? `font-size:${s.size}pt;` : ''}${s?.bold ? 'font-weight:700;' : ''}${s?.align ? `text-align:${AL[s.align]};` : ''}${s?.mid ? 'vertical-align:middle;' : ''}` }; },
        look?.merges ?? [], (c) => look?.widths[c] ?? 70, (c) => !!look?.hidden.has(c), () => false);
    });
  }
  const ExcelJS = (await import('exceljs')).default, wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  return wb.worksheets.filter((w) => w.state === 'visible').map((ws) => {
    const merges = ((ws.model as any).merges ?? []).map((m: string) => { const [a, z = a] = m.split(':'), q = (s: string) => { const x = s.match(/([A-Z]+)(\d+)/)!; return [+x[2] - 1, [...x[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1]; }; const [r1, c1] = q(a), [r2, c2] = q(z); return [r1, r2, c1, c2]; });
    const rows = Math.min(ws.rowCount, MAX + 1), cols = Math.min(ws.columnCount, 200);
    return build(ws.name, rows, cols, (r, c) => {
      const x = ws.findRow(r + 1)?.findCell(c + 1); if (!x) return undefined;
      const rt: any[] | undefined = !(x.isMerged && x.master.address !== x.address) ? (x.value as any)?.richText : undefined;
      const rich = rt?.map((t) => { const q = t.font, k = color(q?.color), st = `${q?.bold ? 'font-weight:700;' : q ? 'font-weight:400;' : ''}${q?.italic ? 'font-style:italic;' : ''}${q?.strike ? 'text-decoration:line-through;' : q?.underline ? 'text-decoration:underline;' : ''}${k ? `color:${k};` : ''}`; return st ? `<span style="${st}">${esc(t.text)}</span>` : esc(t.text); }).join('');
      let v: any = x.isMerged && x.master.address !== x.address ? null : x.value;
      if (v && typeof v === 'object' && !(v instanceof Date)) v = 'formula' in v || 'sharedFormula' in v || 'result' in v ? /* exceljs bỏ mất kết quả bằng 0 */ v.result ?? (/[0#-]/.test(x.numFmt ?? '') ? 0 : null) : 'richText' in v ? v.richText.map((t: any) => t.text).join('') : 'text' in v ? (typeof v.text === 'object' ? (v.text?.richText ?? []).map((t: any) => t.text).join('') : v.text) : v.error ?? null;
      if (v && typeof v === 'object' && !(v instanceof Date)) v = v.error ?? null;
      const fc = color(x.font?.color), bg = x.fill?.type === 'pattern' && x.fill.pattern === 'solid' ? color(x.fill.fgColor) : '', al = x.alignment?.horizontal;
      const size = x.font?.size;
      return { v, rich, fmt: x.numFmt, wrap: !!x.alignment?.wrapText, fill: !!bg && bg.toLowerCase() !== '#ffffff', px: (size ?? 10) * 1.333, al: al === 'fill' || al === 'distributed' ? undefined : al, css: `${size && size !== 10 ? `font-size:${size}pt;` : ''}${x.font?.bold ? 'font-weight:700;' : ''}${x.font?.italic ? 'font-style:italic;' : ''}${x.font?.strike ? 'text-decoration:line-through;' : ''}${fc && fc.toLowerCase() !== '#000000' ? `color:${fc};` : ''}${bg ? `background:${bg};` : ''}${al && /^(left|center|right|justify)$/.test(al) ? `text-align:${al};` : al === 'centerContinuous' ? 'text-align:center;' : ''}${x.alignment?.vertical === 'middle' ? 'vertical-align:middle;' : ''}` };
    }, merges, (c) => Math.round((ws.getColumn(c + 1).width ?? 9) * 7 + 5), (c) => !!ws.getColumn(c + 1).hidden, (r) => !!ws.findRow(r + 1)?.hidden, Math.min(1.5, Math.max(0.5, ((ws.views?.[0] as any)?.zoomScale ?? 100) / 100)));
  });
}

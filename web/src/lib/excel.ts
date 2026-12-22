/**
 * Xuất / đọc file Excel đề xuất vật tư (giữ mẫu app Kho công trường).
 * ExcelJS được tải khi cần (không làm nặng trang).
 */
import { companyNow } from './company';
import { dmy, reqInfo2, type ReqDoc, type ReqLine } from './print';

const F = 'Times New Roman';
type Col = { w: number; al?: 'left' | 'center' | 'right'; fmt?: string };
type Sheet = {
  sheet: string; title: string; landscape?: boolean; info: string[]; cols: Col[]; head: string[]; rows: (string | number)[][];
  minRows?: number; after?: [number, number, string, ('left' | 'center' | 'right')?][]; sign?: [number, number, string][]; signName?: string;
};

async function build(o: Sheet): Promise<Blob> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(o.sheet, { pageSetup: { paperSize: 9, orientation: o.landscape ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } } });
  const N = o.cols.length;
  o.cols.forEach((c, i) => (ws.getColumn(i + 1).width = c.w));
  const merge = (r: number, a: number, b: number) => { if (b > a) ws.mergeCells(r, a, r, b); };
  const box = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } } as any;
  let r = 1;
  // logo CEME điền sẵn (tỉ lệ 270×120)
  const id = wb.addImage({ base64: companyNow().logo, extension: 'png' });
  ws.addImage(id, { tl: { col: 0.1, row: 0.1 }, ext: { width: 117, height: 52 } });
  merge(r, 1, N); ws.getCell(r, 1).value = o.title; ws.getCell(r, 1).font = { name: F, size: 16, bold: true };
  ws.getCell(r, 1).alignment = { horizontal: 'center', vertical: 'middle' }; ws.getRow(r).height = 44; r++;
  r++;
  for (const t of o.info) { merge(r, 1, N); const c = ws.getCell(r, 1); c.value = t; c.font = { name: F, size: 12, color: { argb: 'FFDD0000' } }; r++; }
  r++;
  const hr = r;
  o.head.forEach((h, i) => { const c = ws.getCell(r, i + 1); c.value = h; c.font = { name: F, size: 11, bold: true }; c.border = box; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; });
  ws.getRow(r).height = 34; r++;
  const rows = [...o.rows];
  while (rows.length < (o.minRows ?? 0)) rows.push(o.cols.map(() => ''));
  for (const row of rows) {
    let mx = 1;
    row.forEach((v, i) => {
      const c = ws.getCell(r, i + 1), d = o.cols[i];
      c.value = v === '' || v === null || v === undefined ? null : v;
      c.font = { name: F, size: 11 }; c.border = box;
      c.alignment = { horizontal: d.al ?? 'left', vertical: 'middle', wrapText: true, indent: d.al === 'center' ? 0 : 1 };
      if (d.fmt && typeof v === 'number') c.numFmt = d.fmt;
      mx = Math.max(mx, Math.ceil(String(v ?? '').length / Math.max(4, d.w * 1.1)));
    });
    ws.getRow(r).height = Math.max(22, 15 * mx + 5); r++;
  }
  r++;
  for (const a of o.after ?? []) { merge(r, a[0], a[1]); const c = ws.getCell(r, a[0]); c.value = a[2]; c.font = { name: F, size: 11, italic: true }; c.alignment = { horizontal: a[3] ?? 'center' }; r++; }
  if (o.sign) {
    o.sign.forEach((x) => { merge(r, x[0], x[1]); const c = ws.getCell(r, x[0]); c.value = x[2]; c.font = { name: F, size: 11, bold: true }; c.alignment = { horizontal: 'center' }; }); r++;
    o.sign.forEach((x) => { merge(r, x[0], x[1]); const c = ws.getCell(r, x[0]); c.value = '(Ký, ghi rõ họ tên)'; c.font = { name: F, size: 10, italic: true }; c.alignment = { horizontal: 'center' }; }); r++;
    for (let i = 0; i < 4; i++) { ws.getRow(r).height = 20; r++; }
    if (o.signName) { merge(r, o.sign[0][0], o.sign[0][1]); const c = ws.getCell(r, o.sign[0][0]); c.value = o.signName; c.font = { name: F, size: 11, bold: true }; c.alignment = { horizontal: 'center' }; r++; }
  }
  ws.pageSetup.printArea = `A1:${ws.getColumn(N).letter}${r - 1}`;
  ws.pageSetup.printTitlesRow = `${hr}:${hr}`;
  return new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export function saveBlob(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** File Excel "BẢNG ĐỀ XUẤT KHỐI LƯỢNG VẬT TƯ" gửi phòng vật tư */
export async function exportReqExcel(r: ReqDoc & { desc?: string }, projectName: string, projectAddr = '') {
  const y = (r.date || '').slice(0, 4);
  const blob = await build({
    sheet: 'ĐXVT', title: 'BẢNG ĐỀ XUẤT KHỐI LƯỢNG VẬT TƯ', landscape: true,
    info: ['Dự án: ' + projectName, 'Hạng mục: ' + (r.hm ?? ''), 'Địa điểm: ' + (r.loc || projectAddr), reqInfo2(r)],
    cols: [{ w: 6, al: 'center' }, { w: 14 }, { w: 38 }, { w: 34 }, { w: 10, al: 'center' }, { w: 13, al: 'right', fmt: '#,##0.##' }, { w: 22 }, { w: 20 }],
    head: ['STT', 'Mã Vật tư', 'Tên Vật Tư', 'Quy cách/ thông số kỹ thuật', 'Đơn vị tính', 'Khối lượng đề xuất', 'Vị trí thi công', 'Ghi chú'],
    rows: r.lines.map((l, i) => [i + 1, l.code ?? '', l.name ?? '', l.spec ?? '', l.unit ?? '', +l.qty || 0, l.loc ?? '', l.note ?? '']), minRows: 12,
    after: [[6, 8, 'Ngày......... tháng.........năm ' + y, 'center']],
    sign: [[1, 3, 'Cán bộ đề xuất'], [4, 4, 'Cán bộ QS'], [5, 6, 'Chỉ Huy Trưởng'], [7, 8, 'Phòng QLTC']], signName: r.by ?? '',
  });
  saveBlob(blob, `${r.no}${r.desc ? ' ' + r.desc : ''}`.replace(/[\\/:*?"<>|]/g, '-') + '.xlsx');
}

const sv = (v: any): string => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if ('richText' in v) return v.richText.map((x: any) => x.text).join('').trim();
    if ('result' in v) return sv(v.result);
    if ('text' in v) return String(v.text).trim();
    if (v instanceof Date) return dmy(v.toISOString().slice(0, 10));
  }
  return String(v).trim();
};

/** Đọc file Excel đề xuất (tìm dòng tiêu đề có cột "Tên Vật Tư") – như app cũ */
export async function readReqExcel(file: File): Promise<{ lines: ReqLine[]; proj: string; hm: string; loc: string; sheet: string } | null> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  for (const ws of wb.worksheets) {
    const a: string[][] = [];
    ws.eachRow({ includeEmpty: true }, (row, rn) => { const arr: string[] = []; row.eachCell({ includeEmpty: true }, (c, cn) => (arr[cn - 1] = sv(c.value))); a[rn - 1] = arr; });
    for (let i = 0; i < a.length; i++) a[i] = a[i] ?? [];
    const hi = a.findIndex((r) => r.some((c) => /^tên vật tư$/i.test(c ?? '')));
    if (hi < 0) continue;
    const H = a[hi].map((c) => (c ?? '').toLowerCase()), col = (re: RegExp) => H.findIndex((h) => re.test(h)), q1 = col(/khối lượng đề xuất/);
    const ci = { code: col(/mã vật tư|mã vt/), name: col(/tên vật tư/), spec: col(/quy cách/), unit: col(/đơn vị/), qty: q1 >= 0 ? q1 : col(/khối lượng/), loc: col(/vị trí/), note: col(/ghi chú/) };
    const g = (r: string[], k: keyof typeof ci) => (ci[k] >= 0 ? r[ci[k]] ?? '' : '');
    const lines: ReqLine[] = [];
    a.slice(hi + 1).forEach((r) => {
      const name = g(r, 'name'), q = ci.qty >= 0 ? +String(r[ci.qty] ?? '').replace(',', '.') : 0;
      if (name && q > 0) {
        const pt = name.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
        lines.push({ code: g(r, 'code'), name: pt[0], spec: g(r, 'spec') || pt.slice(1).join('; '), unit: g(r, 'unit'), qty: q, loc: g(r, 'loc'), note: g(r, 'note') });
      }
    });
    if (!lines.length) continue;
    const info = (t: string) => { const x = a.slice(0, hi).map((r) => r.find((c) => c) ?? '').find((s) => new RegExp('^' + t + '\\s*:', 'i').test(s)); return x ? x.replace(/^[^:]+:\s*/, '') : ''; };
    return { lines, proj: info('Dự án'), hm: info('Hạng mục'), loc: info('Địa điểm'), sheet: ws.name };
  }
  return null;
}

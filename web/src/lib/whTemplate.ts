/** File Excel mẫu để kho tự soạn dữ liệu trước khi nhập (tiêu đề cột phải khớp FIELDS trong whImport.ts) */
import { saveBlob } from './excel';

const ROWS = 2000, F = 'Arial', line = { style: 'thin', color: { argb: 'FFBCC8D6' } } as const, box = { top: line, left: line, bottom: line, right: line };

export async function downloadTemplate(groups: string[]) {
  const ExcelJS = (await import('exceljs')).default, wb = new ExcelJS.Workbook();
  const head = (ws: any, r: number, names: string[], need: number[]) => names.forEach((t, i) => { const c = ws.getCell(r, i + 1); c.value = t; c.font = { name: F, size: 11, bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: need.includes(i) ? 'FFC00000' : 'FF1447E1' } }; c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; c.border = box; });
  const sheet = (name: string, cols: [string, number][], need: number[], lined: number) => {
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
    cols.forEach(([, w], i) => { const c = ws.getColumn(i + 1); c.width = w; c.font = { name: F, size: 11 }; });
    head(ws, 1, cols.map((c) => c[0]), need); ws.getRow(1).height = 30;
    for (let r = 2; r <= lined; r++) for (let c = 1; c <= cols.length; c++) { const x = ws.getCell(r, c); x.border = box; x.font = { name: F, size: 11 }; x.alignment = { vertical: 'top', wrapText: c === 3 || c === 4 }; }
    return ws;
  };
  const vt = sheet('Vật tư', [['STT', 6], ['Mã VT', 20], ['Tên VT', 48], ['Quy cách / Thông số', 28], ['ĐVT', 9], ['KLHĐ', 13], ['Ghi chú', 24], ['Nhóm', 22], ['Tồn tối thiểu', 13], ['Vị trí trong kho', 18]], [1, 2], 300);
  sheet('NCC', [['STT', 6], ['Tên NCC', 32], ['Tên vật tư', 48]], [1], 60);
  const hd = wb.addWorksheet('Hướng dẫn');
  [24, 46, 22, 9, 12, 24].forEach((w, i) => (hd.getColumn(i + 1).width = w));
  const say = (r: number, a: string, b = '') => { hd.mergeCells(r, 2, r, 6); const x = hd.getCell(r, 1), y = hd.getCell(r, 2); x.value = a; y.value = b; x.font = { name: F, size: 11, bold: true }; y.font = { name: F, size: 11 }; x.alignment = { vertical: 'top', wrapText: true }; y.alignment = { vertical: 'top', wrapText: true }; if (b.length > 100) hd.getRow(r).height = 30; };
  hd.mergeCells(1, 1, 1, 6); hd.getCell(1, 1).value = 'Cách điền file nhập dữ liệu kho'; hd.getCell(1, 1).font = { name: F, size: 14, bold: true };
  ([['Cột đỏ', 'Bắt buộc: Mã VT, Tên VT ở sheet Vật tư; Tên NCC ở sheet NCC. Cột xanh có thể để trống.'], ['Mã VT', 'Mỗi vật tư một mã, không trùng. Mã trùng tự tô đỏ. Gõ mã trực tiếp hoặc dán dạng giá trị, không dùng công thức theo số dòng.'], ['Dòng đề mục', 'Chỉ điền Tên VT, để trống Mã VT. App dùng để ghi khu vực cho các dòng bên dưới, không nhập thành vật tư.'],
    ['KLHĐ', 'Khối lượng theo hợp đồng, chỉ điền số. Để trống hoặc 0 thì không ghi vào hợp đồng. Đây không phải số tồn kho.'], ['Nhóm', 'Chọn trong danh sách. Để trống thì app tự xếp theo mã và tên.'], ['Đuôi mã', 'H: tầng hầm. T: tầng nổi. N: vật tư ngoài hợp đồng. Không bắt buộc.'], ['Lưu ý', 'Giữ nguyên dòng tiêu đề. Lưu file dạng .xlsx.']] as const).forEach(([a, b], i) => say(i + 3, a, b));
  say(11, 'Ví dụ'); head(hd, 12, ['Mã VT', 'Tên VT', 'Quy cách / Thông số', 'ĐVT', 'KLHĐ', 'Nhóm'], [0, 1]);
  ([['', 'Hệ thống sprinkler', '', '', '', ''], ['', 'Thiết bị', '', '', '', ''], ['CC-DP-69H', 'Đầu phun hướng lên D20 k=8us, 68°C', 'PS215', 'cái', 5071, 'Thiết bị chữa cháy'], ['CC-VAN-75H', 'Van bi D50', 'F.710.16', 'cái', 27, 'Van & thiết bị'], ['CC-VTP-TY-02N', 'Ty ren M8', '', 'm', '', 'Vật tư phụ']] as (string | number)[][]).forEach((r, i) => r.forEach((v, j) => { const c = hd.getCell(13 + i, j + 1); c.value = v === '' ? null : v; c.border = box; c.font = { name: F, size: 11, bold: !r[0] }; }));
  hd.getCell(19, 1).value = 'Danh sách nhóm'; hd.getCell(19, 1).font = { name: F, size: 11, bold: true };
  groups.forEach((g, i) => { const c = hd.getCell(20 + i, 1); c.value = g; c.font = { name: F, size: 11 }; });
  vt.getColumn(2).numFmt = '@'; vt.getColumn(6).numFmt = '#,##0.##'; vt.getColumn(9).numFmt = '#,##0.##';
  const dv = (vt as any).dataValidations, num = { type: 'decimal', operator: 'greaterThanOrEqual', formulae: [0], allowBlank: true, showErrorMessage: true, errorTitle: 'Sai kiểu dữ liệu', error: 'Chỉ nhập số, từ 0 trở lên.' };
  dv.add(`B2:B${ROWS}`, { type: 'custom', formulae: [`COUNTIF($B$2:$B$${ROWS},B2)=1`], allowBlank: true, showErrorMessage: true, errorTitle: 'Trùng mã', error: 'Mã này đã có ở dòng khác.' });
  dv.add(`F2:F${ROWS}`, num); dv.add(`I2:I${ROWS}`, num);
  dv.add(`H2:H${ROWS}`, { type: 'list', formulae: [`'Hướng dẫn'!$A$20:$A$${19 + groups.length}`], allowBlank: true });
  const red = { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFFC7CE' } }, font: { color: { argb: 'FF9C0006' } } } as any;
  vt.addConditionalFormatting({ ref: `B2:B${ROWS}`, rules: [{ type: 'expression', priority: 1, formulae: [`AND($B2<>"",COUNTIF($B$2:$B$${ROWS},$B2)>1)`], style: red }] });
  vt.addConditionalFormatting({ ref: `C2:C${ROWS}`, rules: [{ type: 'expression', priority: 2, formulae: ['AND($B2<>"",$C2="")'], style: red }, { type: 'expression', priority: 3, formulae: ['AND($B2="",$C2<>"")'], style: { font: { bold: true } } as any }] });
  for (const ws of wb.worksheets) ws.pageSetup = { ...ws.pageSetup, paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  saveBlob(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'Mau nhap du lieu kho CEME.xlsx');
}

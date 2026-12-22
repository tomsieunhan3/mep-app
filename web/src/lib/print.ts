/**
 * MẪU BIỂU IN (giữ nguyên bố cục app Kho công trường)
 *  - Bảng đề xuất khối lượng vật tư (A4 ngang, Times New Roman, dòng thông tin màu đỏ)
 *  - Phiếu nhập kho / Biên bản bàn giao / Hoàn trả / Hao hụt (A4 đứng)
 */
import { companyNow } from './company';
import { fmtNum } from './format';
import { toast } from '../components/ui';

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
export const dmy = (d?: string) => (d ? d.split('-').reverse().join('/') : '');
const num = (n: unknown) => (n === '' || n === undefined || n === null ? '' : fmtNum(Number(n)));

const PCSS = `.paper{background:#fff;color:#000;padding:8px 4px;max-width:820px;margin:auto;font:14px/1.5 "Be Vietnam Pro",Arial,sans-serif}
.paper h2{text-align:center;margin:6px 0 2px;font-size:18px}.paper .c{text-align:center;margin:0 0 14px;color:#444}
.paper table{width:100%;border-collapse:collapse;margin:12px 0}.paper th,.paper td{border:1px solid #000;padding:6px 8px;white-space:normal;color:#000;background:#fff;font-size:13.5px}
.paper th{text-align:center}.paper td.n{text-align:right}.paper .sg{display:grid;grid-template-columns:repeat(3,1fr);text-align:center;margin-top:22px;gap:8px}
.paper .sg div{min-height:110px}.paper .sg i{display:block;font-size:12px;color:#444}.paper p{margin:3px 0}
.paper .hd{display:flex;align-items:center;gap:12px}.paper .hd img{height:60px}.paper .hd h2{flex:1;margin:6px 0}
.xp{font-family:"Times New Roman",Times,serif;max-width:1080px}.xp h2{font-size:22px;text-transform:uppercase}.xp .rd{color:#d00;margin:2px 0;font-size:15px}
.xp td{height:26px}.xp .dt{text-align:right;font-style:italic;margin:14px 8px 4px}.xp .sg b{font-size:15px}.xp .sg div{min-height:90px}`;

export function openPrint(title: string, body: string, landscape = false) {
  const w = window.open('', '_blank');
  if (!w) { toast('Trình duyệt đã chặn cửa sổ in – hãy cho phép cửa sổ bật lên', 'err'); return; }
  w.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${esc(title)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;600;700&display=swap" rel="stylesheet">
  <style>body{margin:16px}${PCSS}@page{size:A4 ${landscape ? 'landscape' : 'portrait'};margin:10mm}</style></head><body>${body}
  <script>window.onload=()=>setTimeout(()=>window.print(),300)</script></body></html>`);
  w.document.close();
}
const logoH = () => `<img src="${companyNow().logo}" alt="CEME">`;

// ---------------- Đề xuất vật tư ----------------
export type ReqLine = { code: string; name: string; spec?: string; unit?: string; qty: number | string; appr?: number | string; loc?: string; note?: string };
export type ReqDoc = { no: string; date: string; need?: string; hm?: string; loc?: string; by?: string; lines: ReqLine[] };
export const needTxt = (r: { need?: string }) => (r.need ? dmy(r.need) : 'Không yêu cầu');
export const reqInfo2 = (r: ReqDoc) => `Số đề xuất: ${r.no}     Ngày lập: ${dmy(r.date)}     Thời gian cần giao: ${needTxt(r)}`;

export function reqHtml(r: ReqDoc, projectName: string, projectAddr = '') {
  const y = (r.date || '').slice(0, 4), pad = Math.max(0, 12 - r.lines.length);
  return `<div class="paper xp"><div class="hd">${logoH()}<h2>BẢNG ĐỀ XUẤT KHỐI LƯỢNG VẬT TƯ</h2></div>
  <p class="rd">Dự án: ${esc(projectName)}</p><p class="rd">Hạng mục: ${esc(r.hm)}</p><p class="rd">Địa điểm: ${esc(r.loc || projectAddr)}</p><p class="rd" style="white-space:pre">${esc(reqInfo2(r))}</p>
  <table><colgroup><col style="width:5%"><col style="width:11%"><col style="width:22%"><col style="width:20%"><col style="width:9%"><col style="width:10%"><col style="width:12%"><col style="width:11%"></colgroup>
  <tr><th>STT</th><th>Mã Vật tư</th><th>Tên Vật Tư</th><th>Quy cách/ thông số kỹ thuật</th><th>Đơn vị tính</th><th>Khối lượng đề xuất</th><th>Vị trí thi công</th><th>Ghi chú</th></tr>
  ${r.lines.map((l, i) => `<tr><td style="text-align:center">${i + 1}</td><td>${esc(l.code)}</td><td>${esc(l.name)}</td><td>${esc(l.spec)}</td><td style="text-align:center">${esc(l.unit)}</td><td class="n">${num(l.qty)}</td><td>${esc(l.loc)}</td><td>${esc(l.note)}</td></tr>`).join('')}
  ${Array(pad).fill('<tr>' + '<td></td>'.repeat(8) + '</tr>').join('')}</table>
  <div class="dt">Ngày......... tháng.........năm ${esc(y)}</div>
  <div class="sg" style="grid-template-columns:repeat(4,1fr)"><div><b>Cán bộ đề xuất</b><br><br><br><br>${esc(r.by)}</div><div><b>Cán bộ QS</b></div><div><b>Chỉ Huy Trưởng</b></div><div><b>Phòng QLTC</b></div></div></div>`;
}

// ---------------- Phiếu kho ----------------
export const DOC_TITLES: Record<string, string> = {
  'Nhập': 'PHIẾU NHẬP KHO',
  'Xuất': 'BIÊN BẢN BÀN GIAO VẬT TƯ CHO TỔ ĐỘI',
  'Hoàn trả': 'BIÊN BẢN HOÀN TRẢ VẬT TƯ',
  'Hao hụt': 'BIÊN BẢN GHI NHẬN HAO HỤT VẬT TƯ',
};
const COV_L: Record<string, string> = { 'Có': 'Đã có', 'Chưa có, sẽ bổ sung': 'Chưa có – sẽ bổ sung', 'Không có': 'Không có' };

export function docHtml(d: any, o: { projectName: string; projectCode: string; projectAddr?: string; item: (c: string) => any; team?: { leader?: string; phone?: string } }) {
  const t = d.type as string, keeper = 'Thủ kho', tm = o.team ?? {};
  const sg = t === 'Nhập' ? ['Người giao hàng', keeper, 'Chỉ huy trưởng']
    : t === 'Xuất' ? [keeper, 'Tổ đội trưởng', 'Cán bộ hiện trường']
    : t === 'Hao hụt' ? ['Người lập biên bản', 'Tổ trưởng xác nhận', 'Chỉ huy trưởng']
    : ['Tổ trưởng (người trả)', keeper + ' (người nhận)', 'Chỉ huy trưởng'];
  const hasLoc = d.lines.some((l: any) => l.loc || d.loc);
  return `<div class="paper"><div class="hd">${logoH()}<h2>${DOC_TITLES[t]}</h2></div><p class="c">Số: ${esc(d.no)} · Ngày ${esc(dmy(d.date))}</p>
  <p>Dự án: <b>${esc(o.projectName)}</b> (${esc(o.projectCode)})</p><p>Địa điểm: ${esc(o.projectAddr ?? '')}</p>
  ${t === 'Nhập'
    ? `<p>Nhà cung cấp: ${esc(d.sup)}${d.dn ? ' · Số phiếu giao hàng: <b>' + esc(d.dn) + '</b>' : ''}</p>${d.co || d.cq ? `<p>Hồ sơ kèm theo: CO – ${esc(COV_L[d.co] ?? d.co)}; CQ – ${esc(COV_L[d.cq] ?? d.cq)}</p>` : ''}${d.insp ? `<p>Nghiệm thu vật tư đầu vào: <b>${esc(d.insp)}</b>${d.inspNote ? ' – Vướng mắc: ' + esc(d.inspNote) : ''}</p>` : ''}`
    : t === 'Hao hụt' && !d.team ? '<p>Nơi hao hụt: <b>Tại kho công trường</b></p>'
    : `<p>Tổ đội: <b>${esc(d.team)}</b> – Tổ trưởng: ${esc(tm.leader ?? '')} ${tm.phone ? '· ĐT ' + esc(tm.phone) : ''}</p>`}
  ${d.reason ? `<p>Lý do: ${esc(d.reason)}</p>` : ''}${d.req ? `<p>Theo đề xuất số: ${esc(d.req)}</p>` : ''}${d.sys ? `<p>Hệ: ${esc(d.sys)}</p>` : ''}${d.note ? `<p>Hạng mục / ghi chú: ${esc(d.note)}</p>` : ''}
  <table><tr><th>STT</th><th>Mã VT</th><th>Tên vật tư</th><th>ĐVT</th><th>Số lượng</th>${hasLoc ? '<th>Vị trí</th>' : ''}<th>Ghi chú</th></tr>
  ${d.lines.map((l: any, i: number) => { const it = o.item(l.code) ?? {}; return `<tr><td style="text-align:center">${i + 1}</td><td>${esc(l.code)}</td><td>${esc(it.name ?? '')}</td><td style="text-align:center">${esc(it.unit ?? '')}</td><td class="n">${num(l.qty)}</td>${hasLoc ? `<td>${esc(l.loc || d.loc || '')}</td>` : ''}<td>${esc(l.note)}</td></tr>`; }).join('')}</table>
  ${t === 'Xuất' ? '<p>Hai bên đã kiểm đếm đủ số lượng, chất lượng vật tư nêu trên. Bên nhận chịu trách nhiệm bảo quản và sử dụng đúng mục đích thi công.</p>' : ''}
  <div class="sg">${sg.map((s) => `<div><b>${s}</b><i>(Ký, ghi rõ họ tên)</i></div>`).join('')}</div></div>`;
}

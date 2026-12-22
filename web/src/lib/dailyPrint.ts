/**
 * BÁO CÁO NGÀY TỔNG HỢP (A4 đứng) – gộp báo cáo của các hệ trong một ngày.
 * Lề tự tạo trong trang (giống biên bản họp) nên không phụ thuộc mục "Lề" của hộp thoại in.
 */
import { companyNow } from './company';
import { esc } from './print';
import { fmtNum } from './format';
import { toast } from '../components/ui';

export type DailyPrintSection = {
  sys: string; by: string; status: string; area?: string; weather?: string;
  crew: { team: string; n: number }[]; qty: { name: string; unit?: string; qty: number; note?: string }[];
  work?: string; next?: string; issues: string[]; photos: number;
  acc?: { kind: string; name: string; qty?: string; loc?: string; with?: string; result: string; note?: string }[];
};

const CSS = `*{box-sizing:border-box}html,body{margin:0;padding:0}
@page{size:A4 portrait;margin:0}
.pg{border-collapse:collapse;border-spacing:0;margin:0 15mm 0 20mm}.pg>thead>tr>td,.pg>tbody>tr>td,.pg>tfoot>tr>td{padding:0;border:0}
.pg .pt,.pg .pb{height:15mm}
@media screen{body{background:#e5e7eb;padding:16px 0}.pg{background:#fff;margin:0 auto;box-shadow:0 1px 6px rgba(0,0,0,.15);border-left:20mm solid #fff;border-right:15mm solid #fff;border-collapse:separate}}
.dr{width:175mm;color:#000;font:12pt/1.4 "Times New Roman",Times,serif}
.dr p{margin:2px 0}.dr .hd{display:flex;align-items:center;gap:10px}.dr .hd img{height:13mm}.dr .hd div{flex:1;text-align:right;font-style:italic}
.dr h1{text-align:center;font-size:16pt;margin:10px 0 2px}.dr .sub{text-align:center;font-style:italic;margin-bottom:8px}
.dr h2{font-size:12.5pt;margin:10px 0 4px}
.dr table.t{width:100%;border-collapse:collapse;margin:3px 0}.dr table.t th,.dr table.t td{border:1px solid #000;padding:3px 5px;vertical-align:top;font-size:11.5pt}
.dr table.t th{background:#f0f0f0;text-align:center}.dr td.n{text-align:right;white-space:nowrap}.dr td.c{text-align:center}
.dr .ss{border:1px solid #000;margin:8px 0;break-inside:avoid;page-break-inside:avoid}
.dr .st{background:#f0f0f0;border-bottom:1px solid #000;padding:3px 8px;font-weight:bold}.dr .st span{font-weight:normal;font-style:italic;font-size:11pt}
.dr .bd{padding:4px 8px 6px}.dr .lb{font-weight:bold;font-style:italic;margin-top:4px}
.dr ul{margin:0;padding-left:18px}.dr li{white-space:pre-wrap}.dr .pre{white-space:pre-wrap}.dr .vm li{color:#b00}.dr h2{break-after:avoid;page-break-after:avoid}
.dr .sg{display:grid;grid-template-columns:1fr 1fr;text-align:center;margin-top:14px;break-inside:avoid}.dr .sg i{display:block;font-size:10.5pt}.dr .sg div{min-height:32mm}`;

const lines = (t?: string) => (t?.trim() ? `<p class="pre">${esc(t.trim())}</p>` : '<p><i>—</i></p>');

export function dailySummaryHtml(o: { projectName: string; projectCode: string; date: string; sections: DailyPrintSection[]; missing: string[] }) {
  const [y, m, d] = o.date.split('-');
  const crewRows = o.sections.flatMap((s) => s.crew.map((c) => ({ sys: s.sys, ...c })));
  const total = crewRows.reduce((a, c) => a + c.n, 0);
  const issues = o.sections.flatMap((s) => s.issues.map((x) => ({ sys: s.sys, x })));
  const acc = o.sections.flatMap((s) => (s.acc ?? []).map((a) => ({ sys: s.sys, ...a })));
  const accTable = (kind: string, n: string) => {
    const xs = acc.filter((a) => a.kind === kind), mat = kind === 'Vật liệu';
    const res = (a: typeof xs[number]) => `<td class="c" style="white-space:nowrap${a.result === 'Không đạt' ? ';color:#b00;font-weight:bold' : ''}">${esc(a.result)}</td>`;
    // vật liệu: nhiều đầu mục mỗi lần nghiệm thu → in danh sách, không có số lượng / vị trí
    const name = (a: typeof xs[number]) => (mat ? a.name.split('\n').filter(Boolean).map((x) => `– ${esc(x)}`).join('<br>') : esc(a.name) + (a.qty ? ' – ' + esc(a.qty) : ''));
    return `<p class="lb">${n}. Nghiệm thu ${kind.toLowerCase()} (${xs.length})</p>${xs.length ? `<table class="t"><tr><th style="width:8mm">TT</th><th style="width:24mm">Hệ</th><th>${mat ? 'Đầu mục vật liệu' : 'Nội dung'}</th>${mat ? '' : '<th style="width:24mm">Vị trí</th>'}<th style="width:16mm">Với</th><th style="width:19mm">Kết quả</th><th style="width:34mm">Ghi chú</th></tr>${xs.map((a, i) => `<tr><td class="c">${i + 1}</td><td>${esc(a.sys)}</td><td>${name(a)}</td>${mat ? '' : `<td>${esc(a.loc ?? '')}</td>`}<td class="c">${esc(a.with ?? '')}</td>${res(a)}<td>${esc(a.note ?? '')}</td></tr>`).join('')}</table>` : '<p><i>Không có.</i></p>'}`;
  };
  const weathers = [...new Set(o.sections.map((s) => s.weather).filter(Boolean))].join(', ');
  return `<div class="dr">
  <div class="hd"><img src="${companyNow().logo}" alt="CEME"><div>Ngày ${d} tháng ${m} năm ${y}</div></div>
  <h1>BÁO CÁO NGÀY TỔNG HỢP</h1>
  <p class="sub">Dự án: ${esc(o.projectName)} (${esc(o.projectCode)}) · Ngày ${d}/${m}/${y}${weathers ? ' · Thời tiết: ' + esc(weathers) : ''}</p>

  <h2>1. Quân số tại công trường: ${fmtNum(total)} người</h2>
  ${crewRows.length ? `<table class="t"><tr><th style="width:9mm">TT</th><th>Hệ</th><th>Tổ đội / thầu phụ</th><th style="width:22mm">Số người</th></tr>
  ${crewRows.map((c, i) => `<tr><td class="c">${i + 1}</td><td>${esc(c.sys)}</td><td>${esc(c.team)}</td><td class="n">${fmtNum(c.n)}</td></tr>`).join('')}
  <tr><td></td><td colspan="2"><b>Tổng cộng</b></td><td class="n"><b>${fmtNum(total)}</b></td></tr></table>` : '<p><i>Không có số liệu quân số.</i></p>'}

  <h2>2. Vướng mắc cần xử lý (${issues.length})</h2>
  ${issues.length ? `<table class="t"><tr><th style="width:9mm">TT</th><th style="width:38mm">Hệ</th><th>Nội dung vướng mắc</th></tr>${issues.map((v, i) => `<tr><td class="c">${i + 1}</td><td>${esc(v.sys)}</td><td class="pre">${esc(v.x)}</td></tr>`).join('')}</table>` : '<p><i>Không có vướng mắc.</i></p>'}
  ${o.missing.length ? `<p><b>Hệ chưa có báo cáo:</b> ${esc(o.missing.join(', '))}</p>` : ''}

  <h2>3. Nghiệm thu trong ngày</h2>
  ${accTable('Vật liệu', '3.1')}
  ${accTable('Công việc', '3.2')}

  <h2>4. Chi tiết theo hệ</h2>
  ${o.sections.map((s, i) => `<div class="ss"><div class="st">${i + 1}. HỆ ${esc(s.sys.toUpperCase())} <span>– ${esc(s.by)} · ${esc(s.status)}${s.area ? ' · ' + esc(s.area) : ''}</span></div><div class="bd">
    ${s.qty.length ? `<p class="lb">Khối lượng thực hiện:</p><table class="t"><tr><th>Công việc</th><th style="width:30mm">Khối lượng</th><th style="width:45mm">Ghi chú</th></tr>${s.qty.map((q) => `<tr><td>${esc(q.name)}</td><td class="n">${fmtNum(q.qty)} ${esc(q.unit ?? '')}</td><td>${esc(q.note ?? '')}</td></tr>`).join('')}</table>` : ''}
    <p class="lb">Công việc trong ngày:</p>${lines(s.work)}
    <p class="lb">Kế hoạch ngày mai:</p>${lines(s.next)}
    ${s.issues.length ? `<p class="lb">Vướng mắc:</p><ul class="vm">${s.issues.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <p class="lb">Ảnh thi công: <span style="font-weight:normal">${s.photos ? `${s.photos} ảnh (xem trên app)` : 'không có'}</span></p>
  </div></div>`).join('')}

  <div class="sg"><div><b>NGƯỜI TỔNG HỢP</b><i>(Ký, ghi rõ họ tên)</i></div><div><b>CHỈ HUY TRƯỞNG</b><i>(Ký, ghi rõ họ tên)</i></div></div>
  </div>`;
}

export function printDailySummary(o: Parameters<typeof dailySummaryHtml>[0]) {
  const w = window.open('', '_blank');
  if (!w) { toast('Trình duyệt đã chặn cửa sổ in – hãy cho phép cửa sổ bật lên', 'err'); return; }
  w.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Báo cáo ngày tổng hợp ${esc(o.projectCode)} ${esc(o.date)}</title><style>${CSS}</style></head><body>
  <table class="pg"><thead><tr><td><div class="pt"></div></td></tr></thead><tbody><tr><td>${dailySummaryHtml(o)}</td></tr></tbody><tfoot><tr><td><div class="pb"></div></td></tr></tfoot></table>
  <script>window.onload=()=>setTimeout(()=>window.print(),300)</script></body></html>`);
  w.document.close();
}

/**
 * BIÊN BẢN HỌP HIỆN TRƯỜNG (A4 đứng, Times New Roman)
 *  - Mỗi hệ một phiên: gạch đầu dòng nội dung + giám sát & đội trưởng ký ngay sau phiên
 *  - III. Thông báo chung · cuối biên bản chỉ người chủ trì (CHT / CHP) ký
 *  - blank = true: in biên bản trống để viết tay (nội dung, giờ… để dòng chấm; tên người, hệ in sẵn)
 */
import { companyNow, LEGAL_NAME } from './company';
import { esc } from './print';
import { toast } from '../components/ui';
import { SYSTEMS } from '../config/modules'; // danh sách hệ – cài đặt tại trang Phân quyền (config/systems)
import type { FileRef, Project, UserProfile } from './types';

export type MeetSession = { id: string; sys: string; sup?: string; team?: string; leader?: string; items: string[] };
export type MeetingDoc = {
  date: string; no?: string; city?: string; time?: string; endTime?: string; place?: string;
  chairUid?: string; chair?: string; sessions?: MeetSession[]; notices?: string[];
  attendees?: string; content?: string; conclusion?: string; files?: FileRef[];
};

export const MEETING_TITLE = 'BIÊN BẢN HỌP HIỆN TRƯỜNG';
export const DEFAULT_PLACE = 'Văn phòng Ban chỉ huy công trường';
export const DEFAULT_CITY = 'Hà Nội';
const BLANK_LINES_SESSION = 7;
const BLANK_LINES_NOTICE = 4;

/** Tuỳ chọn in biên bản trống: hệ cần họp, khoảng trống mỗi hệ, để trắng hay kẻ dòng */
export type BlankSpace = 'auto' | 'third' | 'half' | 'page';
export type PrintOpts = { blank?: boolean; systems?: string[]; space?: BlankSpace; ruled?: boolean };
export const SPACE_LABEL: Record<BlankSpace, string> = { auto: 'Tự động theo số hệ', page: '1 hệ / trang (rộng nhất)', half: '2 hệ / trang', third: '3 hệ / trang' };
const PER_PAGE: Record<Exclude<BlankSpace, 'auto'>, number> = { page: 1, half: 2, third: 3 };
/** tự động: ít hệ → nhiều chỗ viết hơn */
export const autoSpace = (n: number): Exclude<BlankSpace, 'auto'> => (n <= 1 ? 'page' : n <= 4 ? 'half' : 'third');

/**
 * Căn trang cho bản trống (chạy trong cửa sổ in, trước khi in):
 * đo chiều cao thật rồi dãn khung ghi của từng hệ cho khít trang A4 –
 * tận dụng phần còn trống ở trang 1, mỗi trang k hệ, phần cuối (thông báo + chủ trì ký) không bị lẻ trang.
 */
export const FIT_JS = `(function(){
var mm=96/25.4, PAGE=265*mm, MIN=40*mm, GAP=3*mm;
var root=document.querySelector('.bb'); if(!root||!root.dataset.k) return;
var k=+root.dataset.k, ruled=root.dataset.ruled==='1';
var ss=[].slice.call(root.querySelectorAll('.ss')), tail=root.querySelector('.tail');
function fill(w,h){h=Math.max(h,MIN);w.style.height=h+'px';if(ruled){w.innerHTML='';var n=Math.max(3,Math.floor(h/(9*mm)));for(var i=0;i<n;i++){var d=document.createElement('div');d.className='ln';w.appendChild(d);}w.style.height=(n*9*mm)+'px';}}
ss.forEach(function(s){s.querySelector('.wa').style.height='0px';});
var top0=root.getBoundingClientRect().top;
var pos=ss.length?(ss[0].getBoundingClientRect().top-top0)%PAGE:0;
var slot=PAGE/k, last=null;
ss.forEach(function(s,i){
  var w=s.querySelector('.wa'), oh=s.getBoundingClientRect().height+GAP, rem=PAGE-pos;
  if(rem<oh+MIN||(pos>0&&rem<slot*0.6)){s.style.breakBefore='page';s.style.pageBreakBefore='always';pos=0;rem=PAGE;}
  var h=Math.min(rem,slot)-oh;
  if(rem-(h+oh)<oh+MIN) h=rem-oh-1;            /* phần dư không đủ cho hệ sau → dãn hệ này lấp kín trang */
  fill(w,h); pos+=w.getBoundingClientRect().height+oh; if(pos>=PAGE-1)pos=0; last={w:w,h:h};
});
if(tail&&last){var th=tail.getBoundingClientRect().height+GAP, rem=PAGE-pos;
  if(pos>0&&rem<th&&last.h-(th-rem)>=MIN*1.5) fill(last.w,last.h-(th-rem)-2);   /* thu hệ cuối để phần ký chủ trì nằm cùng trang */
}
})();`;

/** thứ tự hệ theo danh mục SYSTEMS (hệ lạ xếp cuối) */
export const sysOrder = (s: string) => { const i = SYSTEMS.indexOf(s); return i < 0 ? 99 : i; };
export const sortSessions = (ss: MeetSession[]) => [...ss].sort((a, b) => sysOrder(a.sys) - sysOrder(b.sys));
/** tên hệ ngắn gọn cho chữ ký / chức vụ: "HVAC – Điều hòa thông gió" → "HVAC" */
export const sysShort = (s: string) => s.split(' – ')[0];

/** Tuần ISO của ngày họp: số tuần + thứ Hai…Chủ nhật */
export function isoWeek(ds: string) {
  const d = new Date(ds + 'T00:00:00Z');
  const mon = new Date(d); mon.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  const sun = new Date(mon); sun.setUTCDate(mon.getUTCDate() + 6);
  const thu = new Date(mon); thu.setUTCDate(mon.getUTCDate() + 3);
  const j4 = new Date(Date.UTC(thu.getUTCFullYear(), 0, 4));
  const firstThu = new Date(j4); firstThu.setUTCDate(j4.getUTCDate() - ((j4.getUTCDay() + 6) % 7) + 3);
  const w = 1 + Math.round((thu.getTime() - firstThu.getTime()) / (7 * 864e5));
  const f = (x: Date) => `${String(x.getUTCDate()).padStart(2, '0')}/${String(x.getUTCMonth() + 1).padStart(2, '0')}`;
  return { w, label: `Tuần ${w} (${f(mon)} – ${f(sun)}/${sun.getUTCFullYear()})` };
}

/* Lề tự tạo trong trang (không phụ thuộc mục "Lề" của hộp thoại in / máy in):
   @page margin 0 + bảng có thead/tfoot cao 15mm lặp lại ở mọi trang (lề trên/dưới), lề trái 20mm, phải 15mm */
const CSS = `*{box-sizing:border-box}html,body{margin:0;padding:0}
@page{size:A4 portrait;margin:0}
.pg{border-collapse:collapse;border-spacing:0;margin:0 15mm 0 20mm}.pg>thead>tr>td,.pg>tbody>tr>td,.pg>tfoot>tr>td{padding:0;border:0}
.pg .pt,.pg .pb{height:15mm}
@media screen{body{background:#e5e7eb;padding:16px 0}.pg{background:#fff;margin:0 auto;box-shadow:0 1px 6px rgba(0,0,0,.15);border-left:20mm solid #fff;border-right:15mm solid #fff;border-collapse:separate}}
.bb{color:#000;font:13pt/1.45 "Times New Roman",Times,serif;padding:0 1px;width:175mm}
.bb p{margin:2px 0}.bb .it{font-style:italic}
.bb .hd{display:grid;grid-template-columns:34mm 1fr 34mm;align-items:center}.bb .hd img{height:15mm}
.bb .qh{text-align:center}.bb .qh b{display:block}.bb .qh u{font-weight:bold}
.bb .dt{text-align:right;font-style:italic;margin-top:4px}
.bb h1{text-align:center;font-size:17pt;margin:14px 0 0}.bb .so{text-align:center;font-style:italic;margin-bottom:10px}
.bb h2{font-size:13pt;margin:12px 0 4px}.bb h3{font-size:13pt;margin:8px 0 2px}
.bb .ppl{width:100%;border-collapse:collapse}.bb .ppl td{padding:1px 4px;vertical-align:top}
.bb .ppl td:first-child{width:18mm;white-space:nowrap}.bb .ppl td:nth-child(2){width:58mm}
.bb .ss{border:1px solid #000;margin:8px 0 10px}
.bb .st{background:#f0f0f0;border-bottom:1px solid #000;padding:3px 8px;font-weight:bold}
.bb .st .sub{display:block;font-weight:normal;font-style:italic;font-size:12pt}
.bb .bd{padding:4px 8px 6px}.bb .b1{padding-bottom:0}.bb .b2{padding-top:0}
.bb ul{margin:0;padding-left:18px}.bb li{margin:2px 0;white-space:pre-wrap}
.bb .ln{border-bottom:1px dotted #000;height:9mm}
.bb .wa{width:100%}
.bb .dl{display:inline-block;border-bottom:1px dotted #000;height:1em;vertical-align:baseline}
.bb .sgs{display:grid;grid-template-columns:1fr 1fr;text-align:center;border-top:1px dashed #000;margin-top:8px;padding-top:4px}
.bb .sgs i,.bb .sgend i{display:block;font-size:11pt}.bb .sgs .nm{margin-top:14mm;font-weight:bold;min-height:1.4em}
.bb .sgend{display:grid;grid-template-columns:1fr 1fr;text-align:center;margin-top:8px}.bb .sgend .nm{margin-top:20mm;font-weight:bold;min-height:1.4em}
.bb .pre{white-space:pre-wrap}.bb .end{font-style:italic;margin-top:10px}
.bb .keep{page-break-inside:avoid;break-inside:avoid}`;

const dots = (mm: number) => `<span class="dl" style="width:${mm}mm"></span>`;
const lines = (n: number) => '<div class="ln"></div>'.repeat(n);
const ul = (xs: string[]) => `<ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
const hm = (t?: string) => (t ? t.replace(':', 'h') : '');

export function meetingHtml(m: MeetingDoc, o: { project: Project; users: Record<string, UserProfile | undefined> } & PrintOpts) {
  const { project, users, blank } = o;
  const name = (u?: string) => (u ? users[u]?.displayName ?? '' : '');
  const role = (u?: string) => (u ? project.members?.[u] : undefined);
  const roleTxt = (u?: string) => (role(u) === 'cht' ? 'Chỉ huy trưởng' : role(u) === 'chp' ? 'Chỉ huy phó' : '');
  const [y, mo, d] = (m.date || '').split('-');
  let ss = sortSessions((m.sessions ?? []).filter((s) => s.sys));
  // in trống: theo danh sách hệ chọn khi in (giữ giám sát / tổ đội nếu biên bản đã khai báo)
  if (blank && o.systems) ss = sortSessions(o.systems.map((sys) => ss.find((s) => s.sys === sys) ?? { id: sys, sys, items: [] }));
  const space = o.space && o.space !== 'auto' ? o.space : autoSpace(ss.length);
  /** khung ghi để trống – chiều cao do FIT_JS tính khi mở bản in (giá trị ở đây chỉ là mặc định) */
  const blankArea = (mm: number) => `<div class="wa" style="height:${mm}mm">${o.ruled ? lines(Math.max(3, Math.floor(mm / 9))) : ''}</div>`;
  const isNew = !!m.sessions || !!(blank && o.systems);

  // ----- thành phần -----
  const bch: [string, string][] = [];
  const seen = new Set<string>();
  const push = (u: string, t: string) => { if (u && !seen.has(u)) { seen.add(u); bch.push([name(u), t]); } };
  if (m.chairUid) push(m.chairUid, roleTxt(m.chairUid));
  Object.entries(project.members ?? {}).filter(([, r]) => r === 'cht').forEach(([u]) => push(u, 'Chỉ huy trưởng'));
  Object.entries(project.members ?? {}).filter(([, r]) => r === 'chp').forEach(([u]) => push(u, 'Chỉ huy phó'));
  const supSys = new Map<string, string[]>();
  ss.forEach((s) => s.sup && supSys.set(s.sup, [...(supSys.get(s.sup) ?? []), sysShort(s.sys)]));
  supSys.forEach((sys, u) => push(u, `Cán bộ giám sát hệ ${sys.join(', ')}`));
  ss.filter((s) => !s.sup).forEach((s) => bch.push(['', `Cán bộ giám sát hệ ${sysShort(s.sys)}`]));
  const teamRows = ss.map((s) => [s.leader ?? '', `Đội trưởng hệ ${sysShort(s.sys)}${s.team ? ' – ' + s.team : ''}`]);
  const ppl = (rows: string[][]) => `<table class="ppl">${rows.map(([n, t]) => `<tr><td>- Ông/Bà:</td><td>${n ? esc(n) : dots(52)}</td><td>Chức vụ: ${t ? esc(t) : dots(60)}</td></tr>`).join('')}</table>`;

  const chairLine = m.chairUid ? `Ông/Bà ${esc(name(m.chairUid))} – ${esc(roleTxt(m.chairUid))}` : m.chair ? esc(m.chair) : dots(110);

  // ----- phiên họp -----
  const sessions = ss.map((s, i) => {
    const items = (s.items ?? []).map((x) => x.trim()).filter(Boolean);
    const body = blank ? [blankArea(60), ''] : !items.length ? [lines(2), lines(BLANK_LINES_SESSION - 2)] : [ul(items.slice(0, 1)), items.length > 1 ? ul(items.slice(1)) : ''];
    return `<div class="ss${blank ? ' keep' : ''}"><div class="keep"><div class="st">Phiên ${i + 1}: HỆ ${esc(s.sys.toUpperCase())}<span class="sub">Giám sát: ${esc(name(s.sup)) || dots(48)} · Đội trưởng: ${esc(s.leader ?? '') || dots(48)}</span></div>
    <div class="bd b1">${body[0]}</div></div><div class="bd b2">${body[1]}
    <div class="sgs keep"><div><b>CÁN BỘ GIÁM SÁT</b><i>(Ký, ghi rõ họ tên)</i><div class="nm">${esc(name(s.sup))}</div></div><div><b>ĐỘI TRƯỞNG TỔ ĐỘI</b><i>(Ký, ghi rõ họ tên)</i><div class="nm">${esc(s.leader ?? '')}</div></div></div></div></div>`;
  }).join('');

  const notices = (m.notices ?? []).map((x) => x.trim()).filter(Boolean);
  const noticeHtml = blank ? (o.ruled ? lines(BLANK_LINES_NOTICE) : '<div style="height:40mm"></div>') : notices.length ? ul(notices) : (!isNew && m.conclusion ? `<p class="pre">${esc(m.conclusion)}</p>` : lines(BLANK_LINES_NOTICE));

  const chairSig = m.chairUid ? roleTxt(m.chairUid).toUpperCase() : 'CHỈ HUY TRƯỞNG / CHỈ HUY PHÓ';
  const wk = m.date ? isoWeek(m.date).label : '';

  return `<div class="bb"${blank ? ` data-k="${PER_PAGE[space]}" data-ruled="${o.ruled ? 1 : 0}"` : ''}>
  <div class="hd"><img src="${companyNow().logo}" alt="CEME"><div class="qh"><b>CỘNG HOÀ XÃ HỘI CHỦ NGHĨA VIỆT NAM</b><u>Độc lập - Tự do - Hạnh phúc</u></div><div></div></div>
  <p class="dt">${esc(m.city || DEFAULT_CITY)}, ngày ${d && !blank ? d : dots(10)} tháng ${mo && !blank ? mo : dots(10)} năm ${y || dots(14)}</p>
  <h1>${MEETING_TITLE}</h1>
  <p class="so">Số: ${m.no ? esc(m.no) : dots(30)}${wk ? ' · ' + esc(wk) : ''}</p>

  <h2>I. THÀNH PHẦN:</h2>
  <p class="it">Hôm nay vào lúc ${m.time && !blank ? hm(m.time) : dots(18)}, ngày ${m.date && !blank ? `${d}/${mo}/${y}` : dots(25)}, tại ${esc(m.place || DEFAULT_PLACE)}</p>
  <p class="it">Dự án: ${esc(project.name)}</p>
  ${project.location ? `<p class="it">Địa chỉ: ${esc(project.location)}.</p>` : ''}
  <p class="it">Chúng tôi gồm có:</p>
  ${isNew ? `<h3>1. Đại diện: ${esc(LEGAL_NAME)} – Ban chỉ huy công trường</h3>${ppl(bch.length ? bch : [['', '']])}
  <h3>2. Đại diện: Các tổ đội thi công</h3>${ppl(teamRows.length ? teamRows : [['', ''], ['', '']])}`
    : `<p class="pre">${esc(m.attendees ?? '')}</p>`}
  <p class="it">Chủ trì: ${chairLine}.</p>

  <h2>II. NỘI DUNG:</h2>
  ${isNew ? `<p class="it">Cuộc họp lần lượt làm việc theo từng hệ như sau:</p>${sessions || lines(10)}`
    : (m.content && !blank ? `<p class="pre">${esc(m.content)}</p>` : lines(12))}

  <div class="tail"><h2>III. THÔNG BÁO CHUNG:</h2>
  ${noticeHtml}

  <div class="keep">
  <p class="end">Cuộc họp kết thúc lúc ${m.endTime && !blank ? hm(m.endTime) : dots(18)} cùng ngày. Biên bản đã được đọc lại cho các thành phần tham dự cùng nghe, thống nhất nội dung và ký xác nhận.</p>
  <div class="sgend"><div></div><div><b>CHỦ TRÌ CUỘC HỌP</b><br><b>${chairSig}</b><i>(Ký, ghi rõ họ tên)</i><div class="nm">${esc(name(m.chairUid))}</div></div></div>
  </div></div></div>`;
}

/** Trang HTML đầy đủ của biên bản (dùng cho cửa sổ in); withPrint = tự mở hộp thoại in sau khi căn trang */
export function meetingPage(m: MeetingDoc, o: { project: Project; users: Record<string, UserProfile | undefined> } & PrintOpts, withPrint = true) {
  const title = `${o.blank ? 'BB trống' : 'Biên bản họp'} ${m.no ?? ''} ${m.date ?? ''}`.trim();
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body><table class="pg"><thead><tr><td><div class="pt"></div></td></tr></thead><tbody><tr><td>${meetingHtml(m, o)}</td></tr></tbody><tfoot><tr><td><div class="pb"></div></td></tr></tfoot></table>
  <script>window.onload=()=>{${o.blank ? 'try{' + FIT_JS + '}catch(e){}' : ''}${withPrint ? 'setTimeout(()=>window.print(),300)' : ''}}</script></body></html>`;
}

export function printMeeting(m: MeetingDoc, o: { project: Project; users: Record<string, UserProfile | undefined> } & PrintOpts) {
  const w = window.open('', '_blank');
  if (!w) { toast('Trình duyệt đã chặn cửa sổ in – hãy cho phép cửa sổ bật lên', 'err'); return; }
  w.document.write(meetingPage(m, o));
  w.document.close();
}

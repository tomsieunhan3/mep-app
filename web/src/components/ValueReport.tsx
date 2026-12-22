/** Các khối báo cáo giá trị dùng chung: màn hình bóc tách của hợp đồng và trang Báo cáo giá trị (mọi dự án) */
import clsx from 'clsx';
import { ChevronRight } from 'lucide-react';
import { fmtDate, fmtMoney, fmtNum } from '../lib/format';
import { companyNow } from '../lib/company';
import { esc } from '../lib/print';
import { printDoc } from '../lib/printDoc';
import { fmtTr, pct, status, type Sum } from '../lib/boq';
import { ProgressBar } from './ui';

export const Stat = ({ label, v, of, sub }: { label: string; v: number; of?: number; sub?: string }) => (
  <div className="card p-3"><p className="text-xs text-slate-500">{label}</p><p className="text-base font-semibold tabular-nums">{fmtMoney(v)}</p>{of !== undefined && <><p className="mb-1 text-xs text-slate-500">{fmtNum(pct(v, of))}% hợp đồng</p><ProgressBar value={pct(v, of)} /></>}{sub && <p className="text-xs text-slate-500">{sub}</p>}</div>
);
const P = (a: number, b: number) => (b ? `${fmtNum(pct(a, b))}%` : '');

export function SysTable({ s }: { s: Sum }) {
  const areas = [...new Set(s.sys.map((x) => x.area))], tot = (f: (x: Sum['sys'][number]) => number, a: string) => s.sys.filter((x) => x.area === a).reduce((t, x) => t + f(x), 0);
  return (
    <div className="card overflow-x-auto"><p className="border-b border-slate-100 p-3 font-semibold">Theo khu và hệ <span className="text-xs font-normal text-slate-500">(triệu đồng)</span></p>
      <table className="w-full text-sm tabular-nums"><thead><tr><th className="th">Hệ</th><th className="th text-right">Giá trị</th><th className="th text-right">Đã thực hiện</th><th className="th text-right">%</th><th className="th text-right">Đã thanh toán</th><th className="th text-right">%</th></tr></thead>
        {areas.map((a) => <tbody key={a} className="divide-y divide-slate-100"><tr className="bg-slate-50 font-semibold"><td className="td">{a}</td><td className="td text-right">{fmtTr(tot((x) => x.v, a))}</td><td className="td text-right">{fmtTr(tot((x) => x.d, a))}</td><td className="td text-right">{P(tot((x) => x.d, a), tot((x) => x.v, a))}</td><td className="td text-right">{fmtTr(tot((x) => x.p, a))}</td><td className="td text-right">{P(tot((x) => x.p, a), tot((x) => x.v, a))}</td></tr>
          {s.sys.filter((x) => x.area === a).map((x) => <tr key={x.sys}><td className="td !pl-6">{x.sys}</td><td className="td text-right">{fmtTr(x.v)}</td><td className="td text-right">{fmtTr(x.d)}</td><td className="td text-right">{P(x.d, x.v)}</td><td className="td text-right">{fmtTr(x.p)}</td><td className="td text-right">{P(x.p, x.v)}</td></tr>)}</tbody>)}</table></div>
  );
}

export function MonthTable({ s }: { s: Sum }) {
  const now = s.asOf.slice(0, 7);
  return (
    <div className="card overflow-x-auto"><p className="border-b border-slate-100 p-3 font-semibold">Lũy kế theo tháng <span className="text-xs font-normal text-slate-500">(triệu đồng)</span></p>
      {!s.months.length ? <p className="p-4 text-sm text-slate-400">Có số liệu khi đã nhập kế hoạch, thực hiện hoặc thanh toán.</p> :
        <div className="max-h-[420px] overflow-auto"><table className="w-full text-sm tabular-nums"><thead className="sticky top-0 bg-white"><tr><th className="th">Tháng</th><th className="th text-right">Kế hoạch</th><th className="th text-right">Thực hiện</th><th className="th text-right">Chênh lệch</th><th className="th text-right">Thanh toán</th><th className="th text-right">Đã nhận</th></tr></thead>
          <tbody className="divide-y divide-slate-100">{s.months.map((r) => { const fut = r.m > now, df = r.d - (r.m === now ? s.plan : r.k); return <tr key={r.m} className={clsx(r.m === now && 'bg-brand-50', fut && 'text-slate-400')}><td className="td">{r.m.split('-').reverse().join('/')}</td><td className="td text-right">{fmtTr(r.k)}</td><td className="td text-right">{fut ? '' : fmtTr(r.d)}</td><td className={clsx('td text-right', df < 0 ? 'text-rose-600' : 'text-emerald-600')}>{fut || !s.planned ? '' : fmtTr(df)}</td><td className="td text-right">{fut ? '' : fmtTr(r.p)}</td><td className="td text-right">{fut ? '' : fmtTr(r.r)}</td></tr>; })}</tbody></table></div>}</div>
  );
}

export function PayTable({ s, onOpen }: { s: Sum; onOpen?: (i: number) => void }) {
  return (
    <div className="card overflow-x-auto"><p className="border-b border-slate-100 p-3 font-semibold">Quá trình thanh toán</p>
      {!s.pays.length ? <p className="p-4 text-sm text-slate-400">Chưa ghi nhận đợt thanh toán nào.</p> :
        <table className="w-full text-sm tabular-nums"><thead><tr><th className="th">Đợt</th><th className="th">Ngày</th><th className="th text-right">Giá trị đợt</th><th className="th text-right">Chủ đầu tư duyệt</th><th className="th text-right">Đã nhận</th><th className="th text-right">Còn phải thu</th><th className="th">Ghi chú</th>{onOpen && <th className="th" />}</tr></thead>
          <tbody className="divide-y divide-slate-100">{s.pays.map((p, i) => <tr key={i} onClick={() => onOpen?.(i)} className={clsx(onOpen && 'cursor-pointer hover:bg-slate-50')}><td className="td font-medium">{p.name}</td><td className="td">{fmtDate(p.date)}</td><td className="td text-right">{fmtMoney(p.v)}</td><td className="td text-right">{p.appr ? fmtMoney(p.appr) : <span className="text-slate-400">chưa duyệt</span>}</td><td className="td text-right">{p.recv ? fmtMoney(p.recv) : ''}</td><td className="td text-right">{fmtMoney(Math.max(0, (p.appr || p.v) - p.recv))}</td><td className="td text-slate-500">{p.note}</td>{onOpen && <td className="td"><ChevronRight className="h-4 w-4 text-slate-400" /></td>}</tr>)}
            <tr className="bg-slate-50 font-semibold"><td className="td" colSpan={2}>Tổng</td><td className="td text-right">{fmtMoney(s.pay)}</td><td className="td text-right">{fmtMoney(s.appr)}</td><td className="td text-right">{fmtMoney(s.recv)}</td><td className="td text-right">{fmtMoney(s.pays.reduce((t, p) => t + Math.max(0, (p.appr || p.v) - p.recv), 0))}</td><td className="td" colSpan={onOpen ? 2 : 1} /></tr></tbody></table>}</div>
  );
}

// ---------------- in ----------------
export const RP_CSS = `.rp{color:#000;font:10.5pt/1.35 "Times New Roman",Times,serif}.rp .hd{display:flex;align-items:center}.rp .hd img{height:12mm}.rp .hd div{flex:1;text-align:right;font-style:italic}
.rp h1{text-align:center;font-size:14pt;margin:6px 0 2px}.rp h2{font-size:11.5pt;margin:10px 0 3px;break-after:avoid}.rp .sub{text-align:center;font-style:italic;margin:0 0 6px}
.rp table.t{width:100%;border-collapse:collapse}.rp .t th,.rp .t td{border:1px solid #000;padding:2px 5px;font-size:9.5pt;vertical-align:top}.rp .t th{background:#f0f0f0}.rp .t tr{break-inside:avoid}.rp .n{text-align:right;white-space:nowrap}.rp .b td{font-weight:bold;background:#f7f7f7}`;
const td = (v: string, n = true) => `<td${n ? ' class="n"' : ''}>${v}</td>`;

/** Báo cáo tổng hợp một hợp đồng */
export function printReport(project: { name: string }, s: Sum) {
  const T = fmtTr, rowS = (n: string, v: number, d: number, p: number, b = false) => `<tr${b ? ' class="b"' : ''}>${td(esc(n), false)}${td(T(v))}${td(T(d))}${td(P(d, v))}${td(T(p))}${td(P(p, v))}</tr>`;
  const sys = [...new Set(s.sys.map((x) => x.area))].map((a) => { const xs = s.sys.filter((x) => x.area === a), t = (f: 'v' | 'd' | 'p') => xs.reduce((o, x) => o + x[f], 0); return rowS(a, t('v'), t('d'), t('p'), true) + xs.map((x) => rowS(x.sys, x.v, x.d, x.p)).join(''); }).join('');
  const now = s.asOf.slice(0, 7);
  printDoc(`Báo cáo giá trị – ${s.name}`, `<div class="rp"><div class="hd"><img src="${companyNow().logo}" alt="CEME"><div>Số liệu đến ngày ${fmtDate(s.asOf)}</div></div>
    <h1>BÁO CÁO GIÁ TRỊ THỰC HIỆN VÀ THANH TOÁN</h1><p class="sub">${esc(s.name)}${s.contractNo ? ' · Số HĐ: ' + esc(s.contractNo) : ''} · Dự án ${esc(project.name)}</p>
    <h2>1. Tổng hợp (đồng, chưa VAT) – ${esc(status(s)[0])}</h2><table class="t"><tr><th>Giá trị hợp đồng</th><th>Kế hoạch đến nay</th><th>Đã thực hiện</th><th>Thanh toán các đợt</th><th>Chủ đầu tư duyệt</th><th>Đã nhận</th></tr><tr>${td(fmtMoney(s.total))}${[s.plan, s.done, s.pay, s.appr, s.recv].map((v) => td(`${fmtMoney(v)}<br>${P(v, s.total)}`)).join('')}</tr></table>
    <h2>2. Theo khu và hệ (triệu đồng)</h2><table class="t"><tr><th>Khu / hệ</th><th>Giá trị</th><th>Đã thực hiện</th><th>%</th><th>Đã thanh toán</th><th>%</th></tr>${sys}</table>
    ${s.months.length ? `<h2>3. Lũy kế theo tháng (triệu đồng)</h2><table class="t"><tr><th>Tháng</th><th>Kế hoạch</th><th>Thực hiện</th><th>Thanh toán</th><th>Đã nhận</th></tr>${s.months.map((r) => { const f = r.m > now; return `<tr>${td(r.m.split('-').reverse().join('/'), false)}${td(T(r.k))}${f ? td('') + td('') + td('') : td(T(r.d)) + td(T(r.p)) + td(T(r.r))}</tr>`; }).join('')}</table>` : ''}
    ${s.pays.length ? `<h2>${s.months.length ? 4 : 3}. Quá trình thanh toán (đồng)</h2><table class="t"><tr><th>Đợt</th><th>Ngày</th><th>Giá trị đợt</th><th>Chủ đầu tư duyệt</th><th>Đã nhận</th><th>Ghi chú</th></tr>${s.pays.map((p) => `<tr>${td(esc(p.name), false)}${td(fmtDate(p.date), false)}${td(fmtMoney(p.v))}${td(p.appr ? fmtMoney(p.appr) : '')}${td(p.recv ? fmtMoney(p.recv) : '')}${td(esc(p.note), false)}</tr>`).join('')}</table>` : ''}</div>`, RP_CSS);
}

/** Báo cáo mọi dự án */
export function printAll(rows: { project: string; s: Sum }[], date: string) {
  const sum = (f: keyof Pick<Sum, 'total' | 'plan' | 'done' | 'pay' | 'appr' | 'recv'>) => rows.reduce((t, r) => t + r.s[f], 0), V = (v: number, t: number) => td(`${fmtTr(v)}<br><i>${P(v, t)}</i>`);
  printDoc(`Báo cáo giá trị các dự án ${date}`, `<div class="rp"><div class="hd"><img src="${companyNow().logo}" alt="CEME"><div>Ngày ${fmtDate(date)}</div></div><h1>BÁO CÁO TIẾN ĐỘ GIÁ TRỊ VÀ THANH TOÁN CÁC DỰ ÁN</h1><p class="sub">Đơn vị: triệu đồng, chưa VAT</p>
    <table class="t"><tr><th>Dự án</th><th>Hợp đồng</th><th>Giá trị</th><th>Kế hoạch đến nay</th><th>Đã thực hiện</th><th>Thanh toán</th><th>CĐT duyệt</th><th>Đã nhận</th><th>Tình trạng</th></tr>
    ${rows.map(({ project, s }) => `<tr>${td(esc(project), false)}${td(esc(s.name), false)}${td(fmtTr(s.total))}${[s.plan, s.done, s.pay, s.appr, s.recv].map((v) => V(v, s.total)).join('')}${td(esc(status(s)[0]), false)}</tr>`).join('')}
    <tr class="b"><td colspan="2">TỔNG</td>${td(fmtTr(sum('total')))}${(['plan', 'done', 'pay', 'appr', 'recv'] as const).map((k) => V(sum(k), sum('total'))).join('')}<td></td></tr></table></div>`, RP_CSS, true);
}

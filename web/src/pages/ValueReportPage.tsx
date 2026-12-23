import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { onSnapshot, query, where } from 'firebase/firestore';
import clsx from 'clsx';
import { ChartNoAxesCombined, ChevronDown, ChevronRight, ExternalLink, Printer } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { itemsCol, useProjects } from '../lib/hooks';
import { can } from '../lib/permissions';
import { fmtDate, fmtNum } from '../lib/format';
import { fmtTr, monthEnd, pct, status, type Sum } from '../lib/boq';
import { todayStr } from '../lib/schedule';
import type { Project } from '../lib/types';
import { MonthTable, PayTable, printAll, printReport, Stat, SysTable } from '../components/ValueReport';
import { Badge, Button, EmptyState, PageHeader, ProgressBar, Spinner } from '../components/ui';

type Row = { id: string; p: Project; s: Sum };
/** bản tổng hợp lưu từ lần cập nhật trước → tính lại kế hoạch đến HÔM NAY (nội suy trong tháng) */
function refresh(s: Sum, td: string): Sum {
  const i = s.months.findIndex((m) => m.m === td.slice(0, 7));
  if (s.asOf === td) return s;
  if (i < 0) return { ...s, asOf: td, plan: s.months.length && td > monthEnd(s.months[s.months.length - 1].m) ? s.months[s.months.length - 1].k : s.plan };
  if (s.asOf.slice(0, 7) === td.slice(0, 7)) { const d0 = +s.asOf.slice(8), d1 = +monthEnd(td.slice(0, 7)).slice(8); return { ...s, asOf: td, plan: Math.round(s.plan + ((s.months[i].k - s.plan) * (+td.slice(8) - d0)) / Math.max(1, d1 - d0)) }; }
  const a = i ? s.months[i - 1].k : 0; return { ...s, asOf: td, months: s.months.map((m) => (m.m > s.asOf.slice(0, 7) && m.m <= td.slice(0, 7) ? { ...m, d: s.done } : m)), plan: Math.round(a + ((s.months[i].k - a) * +td.slice(8)) / +monthEnd(td.slice(0, 7)).slice(8)) };
}

/** Báo cáo tiến độ giá trị và quá trình thanh toán của mọi dự án người dùng được phép xem */
export default function ValueReportPage() {
  const { profile, perms } = useAuth();
  const projects = useProjects();
  const [data, setData] = useState<Record<string, { id: string; s: Sum }[]>>({});
  const [open, setOpen] = useState('');
  const scope = (projects ?? []).filter((p) => !p.office && can(profile, p, perms, 'boqSplit', 'view'));
  const key = scope.map((p) => p.id).join();
  useEffect(() => {
    setData({});
    const un = scope.map((p) => onSnapshot(query(itemsCol(p.id, 'boqSplit'), where('kind', '==', 'sum')),
      (s) => setData((o) => ({ ...o, [p.id]: s.docs.map((d) => ({ id: d.data().contractId as string, s: JSON.parse(d.data().json) as Sum })) })), () => setData((o) => ({ ...o, [p.id]: [] }))));
    return () => un.forEach((f) => f());
  }, [key]);
  if (!projects || scope.some((p) => !data[p.id])) return <Spinner />;
  const td = todayStr();
  const rows: Row[] = scope.flatMap((p) => data[p.id].map((x) => ({ id: x.id, p, s: refresh(x.s, td) })));
  const none = scope.filter((p) => !data[p.id].length && p.status !== 'done');
  const sum = (f: 'total' | 'plan' | 'done' | 'pay' | 'appr' | 'recv') => rows.reduce((t, r) => t + r.s[f], 0), T = sum('total');
  const cell = (v: number, t: number) => <td className="td min-w-[110px] text-right">{fmtTr(v) || '0'}<span className="ml-1 text-xs text-slate-500">({fmtNum(pct(v, t))}%)</span><div className="mt-1"><ProgressBar value={pct(v, t)} /></div></td>;
  return (
    <div>
      <PageHeader title="Báo cáo giá trị" subtitle="Tiến độ thực hiện và quá trình thanh toán của từng dự án" actions={rows.length > 0 && <Button variant="secondary" onClick={() => printAll(rows.map((r) => ({ project: r.p.name, s: r.s })), td)}><Printer className="h-4 w-4" />In báo cáo</Button>} />
      {!rows.length ? <div className="card"><EmptyState icon={ChartNoAxesCombined} title="Chưa có số liệu" desc="Vào dự án → Hợp đồng → Bóc tách & báo cáo giá trị để nhập BOQ và cập nhật. Số liệu tự lên trang này." /></div> : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6"><Stat label={`Tổng ${rows.length} hợp đồng (chưa VAT)`} v={T} /><Stat label="Kế hoạch đến nay" v={sum('plan')} of={T} /><Stat label="Đã thực hiện" v={sum('done')} of={T} /><Stat label="Thanh toán các đợt" v={sum('pay')} of={T} /><Stat label="Chủ đầu tư đã duyệt" v={sum('appr')} of={T} /><Stat label="Đã nhận tiền" v={sum('recv')} of={T} /></div>
          <div className="card overflow-x-auto"><table className="w-full text-sm tabular-nums">
            <thead><tr><th className="th w-8" /><th className="th">Dự án / hợp đồng</th><th className="th text-right">Giá trị (triệu đ)</th><th className="th text-right">Kế hoạch đến nay</th><th className="th text-right">Đã thực hiện</th><th className="th text-right">Thanh toán</th><th className="th text-right">Đã nhận</th><th className="th">Tình trạng</th><th className="th">Cập nhật thực hiện</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{rows.map((r) => { const st = status(r.s), o = open === r.p.id + r.id; return (
              <Fragment key={r.p.id + r.id}>
                <tr className={clsx('cursor-pointer hover:bg-slate-50', o && 'bg-slate-50')} onClick={() => setOpen(o ? '' : r.p.id + r.id)}><td className="td">{o ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}</td><td className="td"><b>{r.p.name}</b><p className="text-xs text-slate-500">{r.s.name}</p></td><td className="td text-right font-medium">{fmtTr(r.s.total)}</td>{cell(r.s.plan, r.s.total)}{cell(r.s.done, r.s.total)}{cell(r.s.pay, r.s.total)}{cell(r.s.recv, r.s.total)}<td className="td"><Badge className={st[1]}>{st[0]}</Badge></td><td className="td">{r.s.progDate ? fmtDate(r.s.progDate) : <span className="text-slate-400">chưa có</span>}</td></tr>
                {o && <tr><td colSpan={9} className="space-y-3 bg-slate-50 p-4"><div className="flex justify-end gap-2"><Button size="sm" variant="secondary" onClick={() => printReport(r.p, r.s)}><Printer className="h-3.5 w-3.5" />In hợp đồng này</Button><Link to={`/projects/${r.p.id}/projectContracts?boq=${r.id}`} className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-brand-700"><ExternalLink className="h-3.5 w-3.5" />Xem chi tiết theo tầng</Link></div>
                  <div className="grid items-start gap-3 xl:grid-cols-2"><SysTable s={r.s} /><MonthTable s={r.s} /></div><PayTable s={r.s} /></td></tr>}
              </Fragment>); })}</tbody></table></div>
        </div>
      )}
      {none.length > 0 && rows.length > 0 && <p className="mt-3 text-sm text-slate-500">Chưa có số liệu giá trị: {none.map((p) => p.name).join(', ')}</p>}
    </div>
  );
}

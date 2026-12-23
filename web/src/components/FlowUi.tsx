/** Phần dùng chung của Luân chuyển vật tư và Cấp phát trang thiết bị: thông báo, các bước, bảng in */
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { ArrowRight, Check, Workflow } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { flowErr, useFlows, type Flow, type Hist } from '../lib/flows';
import type { Project } from '../lib/types';
import { Badge, Button, toast } from './ui';

export function FlowRow({ n, onGo }: { n: Flow; onGo?: () => void }) {
  return (
    <div className="flex flex-wrap items-start gap-3 px-4 py-3">
      <div className={clsx('rounded-lg p-1.5', n.act ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600')}><Workflow className="h-5 w-5" /></div>
      <div className="min-w-[200px] flex-1 text-sm"><p className="font-medium">{n.title} <Badge className={n.color}>{n.status}</Badge></p><p className="text-slate-600">{n.text}</p></div>
      <div className="flex gap-1.5">{!n.act && <Button size="sm" variant="secondary" onClick={() => n.seen().catch((e) => toast(flowErr(e), 'err'))}>Đã xem</Button>}<Link to={n.to} onClick={onGo} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-brand-600 hover:bg-brand-50">{n.act ? 'Mở để xử lý' : 'Mở phiếu'}<ArrowRight className="h-3.5 w-3.5" /></Link></div>
    </div>
  );
}
/** thẻ ở trang Việc của tôi: chỉ hiện việc cần xử lý */
export function FlowTasks({ projects }: { projects: Project[] | null }) {
  const list = useFlows(projects).filter((n) => n.act);
  if (!list.length) return null;
  return <div className="card mb-6"><div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3"><Workflow className="h-4 w-4 text-brand-600" /><p className="flex-1 font-semibold">Luân chuyển vật tư, cấp phát thiết bị chờ bạn xử lý</p><Badge className="bg-brand-50 text-brand-700">{list.length}</Badge></div><div className="divide-y divide-slate-100">{list.map((n) => <FlowRow key={n.key} n={n} />)}</div></div>;
}

/** thanh các bước: at = số bước đã xong */
export function Steps({ list, at, stop }: { list: [string, string][]; at: number; stop?: boolean }) {
  return <ol className="flex flex-wrap gap-y-3">{list.map(([l, sub], i) => <li key={l} className="flex min-w-[120px] flex-1 items-start gap-2 pr-2"><span className={clsx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold', i < at ? 'bg-emerald-600 text-white' : i === at ? (stop ? 'bg-rose-600 text-white' : 'bg-brand-600 text-white') : 'bg-slate-200 text-slate-600')}>{i < at ? <Check className="h-3.5 w-3.5" /> : i + 1}</span><span className="text-sm leading-tight"><span className={clsx(i <= at ? 'font-medium' : 'text-slate-500')}>{l}</span><span className="block text-xs text-slate-500">{sub}</span></span></li>)}</ol>;
}
const dt = (s: string) => new Date(s).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
export function History({ list }: { list: Hist[] }) {
  const { users } = useAuth();
  return <details className="text-sm"><summary className="cursor-pointer font-medium text-slate-600">Lịch sử xử lý ({list.length})</summary><ul className="mt-2 space-y-1">{list.map((h, i) => <li key={i}><span className="tabular-nums text-slate-500">{dt(h.at)}</span> {users[h.by]?.displayName ?? '—'}: {h.action}{h.note ? ` (${h.note})` : ''}</li>)}</ul></details>;
}
/** kiểu chữ chung cho phiếu in A4 */
export const FLOW_CSS = `.fl{color:#000;font:12pt/1.4 "Times New Roman",Times,serif}.fl .hd{display:flex;align-items:center}.fl .hd img{height:13mm}.fl .hd div{flex:1;text-align:right;font-style:italic}.fl h1{text-align:center;font-size:16pt;margin:10px 0 2px}.fl .sub{text-align:center;margin:0 0 8px}.fl p{margin:3px 0}
.fl table{width:100%;border-collapse:collapse;margin:8px 0}.fl th,.fl td{border:1px solid #000;padding:4px 5px;font-size:11pt;vertical-align:top}.fl th{background:#f0f0f0}.fl td.c{text-align:center}.fl td.n{text-align:right}.fl tr{break-inside:avoid}.fl .sg{display:grid;text-align:center;margin-top:16px;gap:6px;break-inside:avoid;font-size:11pt}.fl .sg div{min-height:34mm;display:flex;flex-direction:column}.fl .sg i{font-size:10pt}.fl .sg span{margin-top:auto}`;

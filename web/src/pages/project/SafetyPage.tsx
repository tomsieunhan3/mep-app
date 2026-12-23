/** AN TOÀN: nhật ký an toàn hằng ngày (kind 'log') + tồn tại an toàn giao khắc phục (kind 'haz') */
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { addDoc, arrayUnion, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import clsx from 'clsx';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, NotebookPen, Pencil, Plus, Printer, RotateCcw, Send, ShieldAlert, ShieldCheck, Trash2, Undo2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getModule } from '../../config/modules';
import { roleDef } from '../../config/roles';
import { itemsCol, useItems } from '../../lib/hooks';
import { can } from '../../lib/permissions';
import { fmtDate } from '../../lib/format';
import { todayStr } from '../../lib/schedule';
import { companyNow } from '../../lib/company';
import { esc } from '../../lib/print';
import { printDoc } from '../../lib/printDoc';
import type { FileRef, ItemRecord, Project } from '../../lib/types';
import { FieldInput, FileList } from '../../components/FieldInput';
import { Avatar, Badge, Button, EmptyState, Modal, Spinner, toast } from '../../components/ui';

const MOD = 'safety';
/** Nội dung kiểm tra hằng ngày. Thêm / bớt dòng ở đây. */
export const CHECKS: [string, string][] = [
  ['ppe', 'Bảo hộ lao động (mũ, giày, dây an toàn, áo phản quang)'], ['high', 'Làm việc trên cao, giàn giáo, thang, lan can lỗ mở'], ['elec', 'Điện thi công (tủ điện, dây, nối đất, ổ cắm)'],
  ['hot', 'Hàn cắt, phòng cháy chữa cháy, bình khí'], ['lift', 'Thiết bị nâng, cẩu lắp, vận chuyển vật tư'], ['tool', 'Máy, dụng cụ cầm tay'],
  ['space', 'Không gian kín, trục kỹ thuật, hầm'], ['clean', 'Vệ sinh, sắp xếp vật tư, lối đi, chiếu sáng'], ['sign', 'Biển báo, rào chắn, cảnh báo'],
];
const RES = ['Đạt', 'Không đạt', 'Không có'] as const;
const R_COLOR: Record<string, string> = { 'Đạt': 'bg-emerald-600 text-white', 'Không đạt': 'bg-rose-600 text-white', 'Không có': 'bg-slate-500 text-white' };
const INC = ['Không có', 'Suýt xảy ra tai nạn', 'Tai nạn nhẹ', 'Tai nạn nặng'];
const LEVEL = ['Thấp', 'Trung bình', 'Cao'], L_COLOR: Record<string, string> = { 'Thấp': 'bg-slate-100 text-slate-700', 'Trung bình': 'bg-amber-100 text-amber-800', 'Cao': 'bg-rose-100 text-rose-800' };

type Log = ItemRecord & {
  kind: 'log'; title: string; date: string; status: string; weather: string; labor: number; newbie: number; works: string; topic: string; topicN: number;
  checks: Record<string, { v: string; note: string }>; inc: string; incText: string; remark: string; photos: FileRef[]; back?: string; apprBy?: string;
};
type Haz = ItemRecord & { kind: 'haz'; title: string; date: string; loc: string; team: string; level: string; fix: string; assignee: string; dueDate: string; status: string; result?: string; photos: FileRef[]; closeNote?: string };
const bad = (l: Log) => CHECKS.filter(([k]) => l.checks?.[k]?.v === 'Không đạt');
const errText = (e: any) => (e?.code === 'permission-denied' ? 'Bạn không có quyền' : e?.message ?? 'Có lỗi');

export default function SafetyPage({ project }: { project: Project }) {
  const { profile, perms, users } = useAuth(), me = profile!.uid;
  const [sp, setSp] = useSearchParams(), tab = sp.get('v') === 'haz' ? 'haz' : 'log';
  const { items } = useItems(project.id, MOD);
  const [month, setMonth] = useState(todayStr().slice(0, 7)), [day, setDay] = useState('');
  const [form, setForm] = useState<Partial<Log> | null>(null), [hz, setHz] = useState<Partial<Haz> | null>(null), [show, setShow] = useState('open');
  if (!items) return <Spinner />;
  const ok = (a: 'create' | 'edit' | 'approve' | 'delete') => can(profile, project, perms, MOD, a);
  const colors = getModule(MOD)!.statusColors!, today = todayStr(), ref = (id: string) => doc(itemsCol(project.id, MOD), id);
  const logs = (items as Log[]).filter((x) => x.kind === 'log'), haz = (items as unknown as Haz[]).filter((x) => x.kind === 'haz');
  const open = haz.filter((h) => h.status !== 'Đóng'), late = open.filter((h) => h.status === 'Mở' && h.dueDate && h.dueDate < today);
  const inMonth = logs.filter((l) => l.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date)), shown = day ? inMonth.filter((l) => l.date === day) : inMonth;
  const run = async (f: () => Promise<unknown>, msg: string) => { try { await f(); toast(msg); } catch (e) { toast(errText(e), 'err'); } };
  const hist = (action: string, note = '') => arrayUnion({ at: new Date().toISOString(), by: me, action, note });
  const set = (id: string, d: Record<string, unknown>, action: string, msg: string) => run(() => updateDoc(ref(id), { ...d, history: hist(action, String(d.back ?? d.result ?? d.closeNote ?? '')), updatedAt: serverTimestamp(), updatedBy: me }), msg);
  const ask = (q: string, f: (s: string) => void) => { const s = prompt(q); if (s?.trim()) f(s.trim()); };
  const newLog = (date = today): Partial<Log> => { const last = [...logs].sort((a, b) => b.date.localeCompare(a.date)).find((l) => l.date < date); return { date, weather: 'Nắng', labor: last?.labor ?? 0, newbie: 0, works: last?.works ?? '', topic: '', topicN: 0, checks: {}, inc: INC[0], incText: '', remark: '', photos: [] }; };
  const send = (l: Log) => { const e = check(l); return e ? toast(e, 'err') : set(l.id, { status: 'Chờ duyệt', back: '' }, 'Gửi duyệt', 'Đã gửi Chỉ huy trưởng duyệt'); };
  const print = (ls: Log[]) => printDoc(`Nhật ký an toàn ${project.code}`, [...ls].sort((a, b) => a.date.localeCompare(b.date)).map((l) => logHtml(l, haz, project, (u) => users[u ?? '']?.displayName ?? '')).join('<div style="break-after:page"></div>'), CSS);
  const days = Array.from({ length: new Date(+month.slice(0, 4), +month.slice(5), 0).getDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  const shift = (n: number) => { const d = new Date(+month.slice(0, 4), +month.slice(5) - 1 + n, 1); setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); setDay(''); };
  const since = (() => { const x = logs.filter((l) => l.inc?.startsWith('Tai nạn')).map((l) => l.date).sort().pop() ?? null; const from = x ?? logs.map((l) => l.date).sort()[0]; return from ? Math.round((Date.parse(today) - Date.parse(from)) / 864e5) : null; })();
  const hazCard = (h: Haz) => { const who = users[h.assignee], over = h.status === 'Mở' && h.dueDate && h.dueDate < today, chk = h.createdBy === me || ok('edit'); return (
    <li key={h.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
      <AlertTriangle className={clsx('mt-0.5 h-5 w-5 shrink-0', h.status === 'Đóng' ? 'text-emerald-600' : h.level === 'Cao' ? 'text-rose-600' : 'text-amber-500')} />
      <div className="min-w-[240px] flex-1 text-sm"><p className="font-medium">{h.title} <Badge className={L_COLOR[h.level]}>Nguy cơ {h.level.toLowerCase()}</Badge> <Badge className={colors[h.status]}>{h.status}</Badge></p>
        <p className="text-slate-600">{[h.loc, h.team, `ghi ngày ${fmtDate(h.date)}`].filter(Boolean).join(' · ')}</p>{h.fix && <p>Biện pháp: {h.fix}</p>}
        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-slate-600"><Avatar name={who?.displayName} src={who?.photoURL} size={18} />{who?.displayName ?? 'Chưa giao'}{h.dueDate && <span className={clsx(over && 'font-semibold text-rose-700')}>· hạn {fmtDate(h.dueDate)}{over && ' (quá hạn)'}</span>}</p>
        {h.result && <p className="text-emerald-800">Đã xử lý: {h.result}</p>}{h.closeNote && h.status === 'Mở' && <p className="text-rose-700">Yêu cầu làm lại: {h.closeNote}</p>}{h.photos?.length > 0 && <div className="mt-1"><FileList files={h.photos} /></div>}</div>
      <div className="flex flex-wrap gap-1.5">
        {h.status === 'Mở' && (h.assignee === me || chk) && <Button size="sm" onClick={() => ask('Đã khắc phục thế nào?', (s) => set(h.id, { status: 'Đã khắc phục', result: s }, 'Đã khắc phục', 'Đã báo khắc phục'))}><CheckCircle2 className="h-3.5 w-3.5" />Đã khắc phục</Button>}
        {h.status === 'Đã khắc phục' && chk && <><Button size="sm" variant="secondary" className="text-rose-600" onClick={() => ask('Chưa đạt ở điểm nào?', (s) => set(h.id, { status: 'Mở', closeNote: s }, 'Yêu cầu làm lại', 'Đã yêu cầu làm lại'))}><RotateCcw className="h-3.5 w-3.5" />Chưa đạt</Button><Button size="sm" onClick={() => set(h.id, { status: 'Đóng', closeNote: '' }, 'Đóng', 'Đã đóng')}><ShieldCheck className="h-3.5 w-3.5" />Kiểm tra đạt, đóng</Button></>}
        {h.status !== 'Đóng' && chk && <button aria-label="Sửa" className="p-1.5 text-slate-400 hover:text-brand-600" onClick={() => setHz(h)}><Pencil className="h-4 w-4" /></button>}
        {ok('delete') && <button aria-label="Xóa" className="p-1.5 text-slate-400 hover:text-rose-600" onClick={() => confirm('Xóa tồn tại này?') && run(() => deleteDoc(ref(h.id)), 'Đã xóa')}><Trash2 className="h-4 w-4" /></button>}</div>
    </li>); };
  const hazList = haz.filter((h) => (show === 'all' ? true : show === 'mine' ? h.assignee === me && h.status !== 'Đóng' : show === 'closed' ? h.status === 'Đóng' : h.status !== 'Đóng')).sort((a, b) => +(a.status === 'Đóng') - +(b.status === 'Đóng') || LEVEL.indexOf(b.level) - LEVEL.indexOf(a.level) || (a.dueDate || '9').localeCompare(b.dueDate || '9'));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Số ngày không có tai nạn" v={since ?? '–'} note={since === null ? 'Tính từ nhật ký đầu tiên' : 'Theo nhật ký đã ghi'} tone="ok" />
        <Tile label="Nhật ký hôm nay" v={logs.some((l) => l.date === today) ? 'Đã viết' : 'Chưa viết'} note={logs.find((l) => l.date === today)?.status ?? fmtDate(today)} tone={logs.some((l) => l.date === today) ? 'ok' : 'warn'} />
        <Tile label="Tồn tại chưa đóng" v={open.length} note={`${open.filter((h) => h.level === 'Cao').length} nguy cơ cao`} tone={open.length ? 'warn' : 'ok'} />
        <Tile label="Quá hạn khắc phục" v={late.length} note={late.length ? late[0].title : 'Không có'} tone={late.length ? 'bad' : 'ok'} />
      </div>
      <div className="flex flex-wrap items-center gap-2"><div className="flex gap-1 rounded-xl bg-slate-100 p-1">{([['log', 'Nhật ký an toàn', NotebookPen], ['haz', `Tồn tại an toàn (${open.length})`, ShieldAlert]] as const).map(([k, l, I]) => <button key={k} onClick={() => setSp(k === 'haz' ? { v: 'haz' } : {})} className={clsx('flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm', tab === k ? 'bg-white font-medium text-brand-700 shadow-sm' : 'text-slate-600')}><I className="h-4 w-4" />{l}</button>)}</div><span className="flex-1" />
        {ok('create') && <Button variant="secondary" onClick={() => setHz({ date: today, level: 'Trung bình', dueDate: today })}><ShieldAlert className="h-4 w-4" />Ghi tồn tại</Button>}{ok('create') && <Button onClick={() => setForm(newLog())}><Plus className="h-4 w-4" />Viết nhật ký</Button>}</div>

      {tab === 'log' ? <>
        <div className="card p-4"><div className="mb-3 flex flex-wrap items-center gap-1"><p className="flex-1 font-semibold">Tháng {+month.slice(5)}/{month.slice(0, 4)}</p>{day && <button className="mr-2 text-sm font-medium text-brand-600 hover:underline" onClick={() => setDay('')}>Xem cả tháng</button>}{shown.length > 0 && <Button size="sm" variant="secondary" onClick={() => print(shown)}><Printer className="h-3.5 w-3.5" />In {day ? 'ngày này' : 'cả tháng'}</Button>}<button aria-label="Tháng trước" className="rounded-lg p-2 hover:bg-slate-100" onClick={() => shift(-1)}><ChevronLeft className="h-4 w-4" /></button><button aria-label="Tháng sau" className="rounded-lg p-2 hover:bg-slate-100" onClick={() => shift(1)}><ChevronRight className="h-4 w-4" /></button></div>
          <div className="flex flex-wrap gap-1.5">{days.map((d) => { const l = inMonth.find((x) => x.date === d), fut = d > today, st = l?.status; return <button key={d} disabled={fut || (!l && !ok('create'))} title={l ? `${st}. Bấm để xem` : fut ? '' : 'Chưa có nhật ký. Bấm để viết'} onClick={() => (l ? setDay(day === d ? '' : d) : setForm(newLog(d)))} className={clsx('h-9 w-9 rounded-lg text-sm font-medium', day === d && 'ring-2 ring-brand-600 ring-offset-1', st === 'Đã duyệt' ? 'bg-emerald-600 text-white' : st === 'Chờ duyệt' ? 'bg-amber-300 text-amber-950' : st === 'Trả lại' ? 'bg-rose-600 text-white' : st ? 'bg-slate-300 text-slate-800' : fut ? 'text-slate-300' : 'border border-dashed border-slate-300 text-slate-500 hover:bg-slate-50')}>{+d.slice(8)}</button>; })}</div>
          <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">{[['bg-emerald-600', 'Đã duyệt'], ['bg-amber-300', 'Chờ duyệt'], ['bg-rose-600', 'Trả lại'], ['bg-slate-300', 'Nháp'], ['border border-dashed border-slate-400', 'Chưa viết']].map(([c, l]) => <span key={l} className="flex items-center gap-1.5"><i className={clsx('h-3 w-3 rounded', c)} />{l}</span>)}</p></div>
        {!shown.length ? <div className="card"><EmptyState icon={NotebookPen} title="Chưa có nhật ký an toàn trong tháng" desc="Cán bộ an toàn viết mỗi ngày một nhật ký, gửi Chỉ huy trưởng duyệt." /></div> : shown.map((l) => { const mine = l.createdBy === me, ed = mine && ['Nháp', 'Trả lại'].includes(l.status), dayHaz = haz.filter((h) => h.date === l.date), f = bad(l); return (
          <article key={l.id} className="card"><div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3"><p className="font-semibold">{fmtDate(l.date)}</p><Badge className={colors[l.status]}>{l.status}</Badge><span className="flex items-center gap-1.5 text-sm text-slate-500"><Avatar name={users[l.createdBy]?.displayName} src={users[l.createdBy]?.photoURL} size={20} />{users[l.createdBy]?.displayName}</span><span className="flex-1" />
            {ed && <Button size="sm" variant="secondary" onClick={() => setForm(l)}><Pencil className="h-3.5 w-3.5" />Sửa</Button>}{ed && <Button size="sm" onClick={() => send(l)}><Send className="h-3.5 w-3.5" />Gửi duyệt</Button>}
            {l.status === 'Chờ duyệt' && ok('approve') && <><Button size="sm" variant="secondary" className="text-rose-600" onClick={() => ask('Lý do trả lại', (s) => set(l.id, { status: 'Trả lại', back: s }, 'Trả lại', 'Đã trả lại'))}><Undo2 className="h-3.5 w-3.5" />Trả lại</Button><Button size="sm" onClick={() => set(l.id, { status: 'Đã duyệt', apprBy: me, apprAt: serverTimestamp(), back: '' }, 'Duyệt', 'Đã duyệt')}><CheckCircle2 className="h-3.5 w-3.5" />Duyệt</Button></>}
            <button aria-label="In nhật ký" className="p-1.5 text-slate-400 hover:text-brand-600" onClick={() => print([l])}><Printer className="h-4 w-4" /></button>{((mine && l.status === 'Nháp') || ok('delete')) && <button aria-label="Xóa nhật ký" className="p-1.5 text-slate-400 hover:text-rose-600" onClick={() => confirm('Xóa nhật ký này?') && run(() => deleteDoc(ref(l.id)), 'Đã xóa')}><Trash2 className="h-4 w-4" /></button>}</div>
            <div className="grid gap-4 p-4 text-sm lg:grid-cols-2"><div className="space-y-3">
              {l.back && <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-800">Lý do trả lại: {l.back}</p>}
              <p>{l.weather} · <b>{l.labor}</b> người trên công trường{l.newbie > 0 && `, ${l.newbie} người mới được huấn luyện`}</p>
              <Sec t="Công việc có nguy cơ">{l.works || 'Không ghi'}</Sec><Sec t={`Họp an toàn đầu giờ${l.topicN ? ` (${l.topicN} người)` : ''}`}>{l.topic || 'Không tổ chức'}</Sec>
              {l.inc !== INC[0] && <div className="rounded-lg bg-rose-50 px-3 py-2 text-rose-900"><b>{l.inc}:</b> <span className="whitespace-pre-wrap">{l.incText}</span></div>}{l.remark && <Sec t="Nhận xét, kiến nghị">{l.remark}</Sec>}{l.photos?.length > 0 && <div><p className="label">Ảnh</p><FileList files={l.photos} /></div>}</div>
              <div className="space-y-3"><div><p className="label">Kiểm tra hiện trường: {CHECKS.filter(([k]) => l.checks?.[k]?.v === 'Đạt').length} đạt, {f.length} không đạt</p>{f.length ? <ul className="space-y-1">{f.map(([k, t]) => <li key={k} className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" /><span>{t}: {l.checks[k].note}</span></li>)}</ul> : <p className="flex items-center gap-1.5 text-emerald-800"><CheckCircle2 className="h-4 w-4" />Các nội dung kiểm tra đều đạt</p>}</div>
                {dayHaz.length > 0 && <div><p className="label">Tồn tại ghi trong ngày</p><ul className="space-y-1">{dayHaz.map((h) => <li key={h.id}>{h.title}{h.loc && ` (${h.loc})`} <Badge className={colors[h.status]}>{h.status}</Badge></li>)}</ul></div>}</div></div></article>); })}
      </> : <div className="card"><div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3"><p className="flex-1 font-semibold">Tồn tại an toàn</p><select aria-label="Lọc" className="input w-auto" value={show} onChange={(e) => setShow(e.target.value)}><option value="open">Chưa đóng</option><option value="mine">Giao cho tôi</option><option value="closed">Đã đóng</option><option value="all">Tất cả</option></select></div>
        {hazList.length ? <ul className="divide-y divide-slate-100">{hazList.map(hazCard)}</ul> : <EmptyState icon={ShieldCheck} title="Không có tồn tại an toàn" />}</div>}
      {form && <LogForm project={project} init={form} logs={logs} onClose={() => setForm(null)} />}{hz && <HazForm project={project} init={hz} onClose={() => setHz(null)} />}
    </div>
  );
}
const Tile = ({ label, v, note, tone }: { label: string; v: ReactNode; note: string; tone: 'ok' | 'warn' | 'bad' }) => <div className="card p-4"><p className="text-sm text-slate-600">{label}</p><p className={clsx('mt-1 text-2xl font-semibold', tone === 'bad' ? 'text-rose-700' : tone === 'warn' ? 'text-amber-700' : 'text-slate-900')}>{v}</p><p className="mt-0.5 truncate text-xs text-slate-500">{note}</p></div>;
const Sec = ({ t, children }: { t: string; children: ReactNode }) => <div><p className="label">{t}</p><p className="whitespace-pre-wrap">{children}</p></div>;

/** kiểm tra trước khi gửi duyệt */
function check(f: Partial<Log>): string | null {
  if (!(Number(f.labor) > 0)) return 'Nhập số người trên công trường';
  const miss = CHECKS.find(([k]) => !f.checks?.[k]?.v); if (miss) return `Chưa đánh giá: ${miss[1]}`;
  const no = CHECKS.find(([k]) => f.checks?.[k]?.v === 'Không đạt' && !f.checks[k].note?.trim()); if (no) return `Ghi rõ lỗi không đạt: ${no[1]}`;
  if (f.inc !== INC[0] && !f.incText?.trim()) return 'Mô tả sự cố đã xảy ra';
  return null;
}

function LogForm({ project, init, logs, onClose }: { project: Project; init: Partial<Log>; logs: Log[]; onClose: () => void }) {
  const { profile } = useAuth(), me = profile!.uid;
  const [f, setF] = useState(init), [busy, setBusy] = useState(false), set = (x: Partial<Log>) => setF((o) => ({ ...o, ...x }));
  const chk = (k: string, x: Partial<{ v: string; note: string }>) => setF((o) => ({ ...o, checks: { ...o.checks, [k]: { v: '', note: '', ...o.checks?.[k], ...x } } }));
  const dup = logs.find((l) => l.date === f.date && l.createdBy === me && l.id !== f.id);
  async function save(status: 'Nháp' | 'Chờ duyệt') {
    if (!f.date || f.date > todayStr()) return toast('Ngày không hợp lệ', 'err'); if (dup) return toast(`Bạn đã có nhật ký ngày ${fmtDate(f.date)}`, 'err');
    if (status === 'Chờ duyệt') { const e = check(f); if (e) return toast(e, 'err'); }
    setBusy(true);
    try {
      const d = { kind: 'log', title: `Nhật ký an toàn ${fmtDate(f.date)}`, date: f.date, weather: f.weather ?? '', labor: Number(f.labor) || 0, newbie: Number(f.newbie) || 0, works: f.works?.trim() ?? '', topic: f.topic?.trim() ?? '', topicN: Number(f.topicN) || 0, checks: f.checks ?? {}, inc: f.inc ?? INC[0], incText: f.inc === INC[0] ? '' : f.incText?.trim() ?? '', remark: f.remark?.trim() ?? '', photos: f.photos ?? [], status, back: status === 'Nháp' ? f.back ?? '' : '', updatedAt: serverTimestamp(), updatedBy: me };
      const h = { at: new Date().toISOString(), by: me, action: status === 'Nháp' ? 'Lưu nháp' : 'Gửi duyệt', note: '' };
      if (f.id) await updateDoc(doc(itemsCol(project.id, MOD), f.id), { ...d, history: arrayUnion(h) }); else await addDoc(itemsCol(project.id, MOD), { ...d, projectId: project.id, createdBy: me, createdAt: serverTimestamp(), history: [h] });
      toast(status === 'Nháp' ? 'Đã lưu nháp' : 'Đã gửi Chỉ huy trưởng duyệt'); onClose();
    } catch (e) { toast(errText(e), 'err'); } finally { setBusy(false); }
  }
  const area = (k: 'works' | 'topic' | 'incText' | 'remark', l: string, ph = '') => <div><label className="label" htmlFor={`sf-${k}`}>{l}</label><textarea id={`sf-${k}`} className="input min-h-[64px]" value={f[k] ?? ''} placeholder={ph} onChange={(e) => set({ [k]: e.target.value })} /></div>;
  const num = (k: 'labor' | 'newbie' | 'topicN', l: string) => <div><label className="label" htmlFor={`sf-${k}`}>{l}</label><input id={`sf-${k}`} type="number" min={0} className="input" value={f[k] || ''} onChange={(e) => set({ [k]: Number(e.target.value) })} /></div>;
  return (
    <Modal open wide onClose={onClose} title={f.id ? 'Sửa nhật ký an toàn' : 'Viết nhật ký an toàn'} footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button variant="secondary" disabled={busy} onClick={() => save('Nháp')}>Lưu nháp</Button><Button loading={busy} onClick={() => save('Chờ duyệt')}><Send className="h-4 w-4" />Gửi duyệt</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-4"><div><label className="label" htmlFor="sf-d">Ngày</label><input id="sf-d" type="date" max={todayStr()} className="input" value={f.date} onChange={(e) => set({ date: e.target.value })} /></div><div><label className="label" htmlFor="sf-w">Thời tiết</label><select id="sf-w" className="input" value={f.weather} onChange={(e) => set({ weather: e.target.value })}>{['Nắng', 'Nắng nóng', 'Âm u', 'Mưa nhỏ', 'Mưa lớn', 'Gió mạnh'].map((x) => <option key={x}>{x}</option>)}</select></div>{num('labor', 'Số người trên công trường *')}{num('newbie', 'Người mới được huấn luyện')}</div>
        {dup && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">Bạn đã có nhật ký ngày này. Hãy mở nhật ký đó để sửa.</p>}
        {area('works', 'Công việc có nguy cơ trong ngày', 'VD: Lắp ống trục tầng 12 trên giàn giáo; hàn ống thép tại hầm B1')}
        <div className="grid gap-3 sm:grid-cols-[1fr_140px]">{area('topic', 'Nội dung họp an toàn đầu giờ', 'Bỏ trống nếu không tổ chức')}{num('topicN', 'Số người dự')}</div>
        <div><div className="mb-1 flex items-center"><p className="label !mb-0 flex-1">Kiểm tra hiện trường *</p><button className="text-xs font-medium text-brand-600 hover:underline" onClick={() => CHECKS.forEach(([k]) => !f.checks?.[k]?.v && chk(k, { v: 'Đạt' }))}>Mục chưa chọn: đặt Đạt</button></div>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">{CHECKS.map(([k, t]) => { const c = f.checks?.[k]; return <li key={k} className="px-3 py-2"><div className="flex flex-wrap items-center gap-2"><span className="min-w-[220px] flex-1 text-sm">{t}</span><span role="radiogroup" aria-label={t} className="flex rounded-lg bg-slate-100 p-0.5 text-xs">{RES.map((v) => <button key={v} type="button" role="radio" aria-checked={c?.v === v} onClick={() => chk(k, { v })} className={clsx('rounded-md px-2.5 py-1.5 font-medium', c?.v === v ? R_COLOR[v] : 'text-slate-600 hover:bg-white')}>{v}</button>)}</span></div>{c?.v === 'Không đạt' && <input aria-label={`Lỗi: ${t}`} className="input mt-2" placeholder="Lỗi gì, ở đâu, đã nhắc nhở hay xử lý thế nào" value={c.note} onChange={(e) => chk(k, { note: e.target.value })} />}</li>; })}</ul>
          <p className="mt-1 text-xs text-slate-500">Lỗi cần người khắc phục và có thời hạn thì ghi thêm ở nút "Ghi tồn tại".</p></div>
        <div className="grid gap-3 sm:grid-cols-[200px_1fr]"><div><label className="label" htmlFor="sf-i">Sự cố trong ngày</label><select id="sf-i" className="input" value={f.inc} onChange={(e) => set({ inc: e.target.value })}>{INC.map((x) => <option key={x}>{x}</option>)}</select></div>{f.inc !== INC[0] && area('incText', 'Mô tả sự cố, người liên quan, xử lý *')}</div>
        {area('remark', 'Nhận xét, kiến nghị')}
        <div><p className="label">Ảnh hiện trường</p><FieldInput field={{ key: 'photos', label: 'Ảnh', type: 'files' }} value={f.photos ?? []} onChange={(v: FileRef[]) => set({ photos: v })} project={project} moduleKey={MOD} /></div>
      </div>
    </Modal>
  );
}

function HazForm({ project, init, onClose }: { project: Project; init: Partial<Haz>; onClose: () => void }) {
  const { profile, users } = useAuth(), me = profile!.uid;
  const [f, setF] = useState(init), [busy, setBusy] = useState(false), set = (x: Partial<Haz>) => setF((o) => ({ ...o, ...x }));
  async function save() {
    if ((f.title?.trim().length ?? 0) < 5) return toast('Mô tả tồn tại', 'err'); if (!f.assignee) return toast('Chọn người khắc phục', 'err'); if (!f.dueDate) return toast('Chọn hạn khắc phục', 'err');
    setBusy(true);
    try {
      const d = { kind: 'haz', title: f.title!.trim(), date: f.date ?? todayStr(), loc: f.loc?.trim() ?? '', team: f.team?.trim() ?? '', level: f.level ?? 'Trung bình', fix: f.fix?.trim() ?? '', assignee: f.assignee, dueDate: f.dueDate, photos: f.photos ?? [], updatedAt: serverTimestamp(), updatedBy: me };
      if (f.id) await updateDoc(doc(itemsCol(project.id, MOD), f.id), d); else await addDoc(itemsCol(project.id, MOD), { ...d, status: 'Mở', result: '', projectId: project.id, createdBy: me, createdAt: serverTimestamp(), history: [{ at: new Date().toISOString(), by: me, action: 'Ghi tồn tại', note: '' }] });
      toast('Đã lưu'); onClose();
    } catch (e) { toast(errText(e), 'err'); } finally { setBusy(false); }
  }
  const txt = (k: 'title' | 'loc' | 'team' | 'fix', l: string, ph = '') => <div><label className="label" htmlFor={`hz-${k}`}>{l}</label><input id={`hz-${k}`} className="input" value={f[k] ?? ''} placeholder={ph} onChange={(e) => set({ [k]: e.target.value })} /></div>;
  return (
    <Modal open onClose={onClose} title={f.id ? 'Sửa tồn tại an toàn' : 'Ghi tồn tại an toàn'} footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={busy} onClick={save}>Lưu và giao</Button></>}>
      <div className="space-y-3">{txt('title', 'Tồn tại *', 'VD: Lỗ mở trục kỹ thuật tầng 8 chưa che chắn')}<div className="grid grid-cols-2 gap-3">{txt('loc', 'Vị trí')}{txt('team', 'Tổ đội liên quan')}</div>
        <div><p className="label">Mức nguy cơ</p><div className="flex gap-4 text-sm">{LEVEL.map((x) => <label key={x} className="flex items-center gap-1.5"><input type="radio" name="hz-l" className="accent-brand-600" checked={f.level === x} onChange={() => set({ level: x })} />{x}</label>)}</div></div>{txt('fix', 'Biện pháp khắc phục')}
        <div className="grid grid-cols-2 gap-3"><div><label className="label" htmlFor="hz-a">Người khắc phục *</label><select id="hz-a" className="input" value={f.assignee ?? ''} onChange={(e) => set({ assignee: e.target.value })}><option value="">— Chọn —</option>{Object.entries(project.members ?? {}).map(([u, r]) => <option key={u} value={u}>{users[u]?.displayName ?? u} ({roleDef(r)?.short})</option>)}</select></div><div><label className="label" htmlFor="hz-d">Hạn khắc phục *</label><input id="hz-d" type="date" className="input" value={f.dueDate ?? ''} onChange={(e) => set({ dueDate: e.target.value })} /></div></div>
        <div><p className="label">Ảnh</p><FieldInput field={{ key: 'photos', label: 'Ảnh', type: 'files' }} value={f.photos ?? []} onChange={(v: FileRef[]) => set({ photos: v })} project={project} moduleKey={MOD} /></div></div>
    </Modal>
  );
}

// ---------------- in ----------------
const CSS = `.sf{color:#000;font:12pt/1.4 "Times New Roman",Times,serif}.sf .hd{display:flex;align-items:center}.sf .hd img{height:13mm}.sf .hd div{flex:1;text-align:right;font-style:italic}.sf h1{text-align:center;font-size:16pt;margin:8px 0 2px}.sf .sub{text-align:center;font-style:italic;margin:0 0 8px}
.sf h2{font-size:12.5pt;margin:9px 0 3px;break-after:avoid}.sf p{margin:2px 0;white-space:pre-wrap}.sf table{width:100%;border-collapse:collapse;margin:3px 0}.sf th,.sf td{border:1px solid #000;padding:3px 5px;font-size:11pt;vertical-align:top}.sf th{background:#f0f0f0}.sf td.c{text-align:center;white-space:nowrap}.sf tr{break-inside:avoid}.sf .sg{display:grid;grid-template-columns:1fr 1fr;text-align:center;margin-top:14px;break-inside:avoid}.sf .sg div{min-height:32mm}.sf .sg i{display:block;font-size:10.5pt}`;
function logHtml(l: Log, haz: Haz[], project: Project, name: (u?: string) => string) {
  const [y, m, d] = l.date.split('-'), hs = haz.filter((h) => h.date === l.date);
  return `<div class="sf"><div class="hd"><img src="${companyNow().logo}" alt="CEME"><div>Ngày ${d} tháng ${m} năm ${y}</div></div><h1>NHẬT KÝ AN TOÀN LAO ĐỘNG</h1><p class="sub">Dự án: ${esc(project.name)} (${esc(project.code)}) · Thời tiết: ${esc(l.weather)}</p>
  <h2>1. Nhân lực</h2><p>Số người trên công trường: <b>${l.labor}</b>. Người mới được huấn luyện: <b>${l.newbie || 0}</b>.</p><h2>2. Công việc có nguy cơ trong ngày</h2><p>${esc(l.works || 'Không ghi')}</p><h2>3. Họp an toàn đầu giờ${l.topicN ? ` (${l.topicN} người)` : ''}</h2><p>${esc(l.topic || 'Không tổ chức')}</p>
  <h2>4. Kiểm tra hiện trường</h2><table><tr><th style="width:9mm">TT</th><th>Nội dung</th><th style="width:24mm">Kết quả</th><th style="width:60mm">Ghi chú</th></tr>${CHECKS.map(([k, t], i) => { const c = l.checks?.[k]; return `<tr><td class="c">${i + 1}</td><td>${esc(t)}</td><td class="c"${c?.v === 'Không đạt' ? ' style="font-weight:bold"' : ''}>${esc(c?.v ?? '')}</td><td>${esc(c?.v === 'Không đạt' ? c.note : '')}</td></tr>`; }).join('')}</table>
  <h2>5. Tồn tại an toàn ghi trong ngày</h2>${hs.length ? `<table><tr><th>Tồn tại</th><th>Vị trí, tổ đội</th><th style="width:20mm">Nguy cơ</th><th>Người khắc phục</th><th style="width:24mm">Hạn</th><th style="width:26mm">Tình trạng</th></tr>${hs.map((h) => `<tr><td>${esc(h.title)}</td><td>${esc([h.loc, h.team].filter(Boolean).join(', '))}</td><td class="c">${esc(h.level)}</td><td>${esc(name(h.assignee))}</td><td class="c">${fmtDate(h.dueDate)}</td><td class="c">${esc(h.status)}</td></tr>`).join('')}</table>` : '<p>Không có.</p>'}
  <h2>6. Sự cố trong ngày: ${esc(l.inc.toLowerCase())}</h2>${l.incText ? `<p>${esc(l.incText)}</p>` : ''}<h2>7. Nhận xét, kiến nghị</h2><p>${esc(l.remark || 'Không có')}</p>
  <div class="sg"><div><b>CÁN BỘ AN TOÀN</b><i>(Ký, ghi rõ họ tên)</i></div><div><b>CHỈ HUY TRƯỞNG</b><i>(Ký, ghi rõ họ tên)</i></div></div><div class="sg" style="margin-top:0"><b>${esc(name(l.createdBy))}</b><b>${l.status === 'Đã duyệt' ? esc(name(l.apprBy)) : ''}</b></div></div>`;
}

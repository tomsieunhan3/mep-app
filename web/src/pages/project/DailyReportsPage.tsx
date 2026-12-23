import { useMemo, useState } from 'react';
import { addDoc, arrayUnion, deleteDoc, doc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import clsx from 'clsx';
import { AlertTriangle, Camera, ClipboardCheck, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, CloudSun, Layers, ListChecks, Pencil, Plus, Printer, Send, Trash2, Undo2, Users as UsersIcon, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../lib/firebase';
import { itemsCol, useGlobal, useItems } from '../../lib/hooks';
import { can } from '../../lib/permissions';
import { fmtDate, fmtDateTime, fmtNum } from '../../lib/format';
import { getModule, SYSTEMS } from '../../config/modules';
import type { FileRef, ItemRecord, Project } from '../../lib/types';
import { addDays, pctDone, taskCmp, todayStr, uid, type SchedTask } from '../../lib/schedule';
import { counted } from '../../lib/manpower';
import { sysOrder } from '../../lib/meetingPrint';
import { printDailySummary, type DailyPrintSection } from '../../lib/dailyPrint';
import { FieldInput, FileList } from '../../components/FieldInput';
import { Avatar, Badge, Button, EmptyState, Modal, Spinner, toast } from '../../components/ui';

const MOD = 'dailyReports';
/** Bắt buộc có ít nhất 1 ảnh thi công khi gửi duyệt */
const REQUIRE_PHOTO = true;
// (bản cũ) sự việc – chỉ còn để hiển thị báo cáo đã lập trước đây
export const EVENT_TYPES = ['Lỗi kỹ thuật', 'An toàn lao động', 'Vướng mắc', 'Phát sinh'];
const EV_COLOR: Record<string, string> = {
  'Lỗi kỹ thuật': 'bg-amber-100 text-amber-800', 'An toàn lao động': 'bg-rose-100 text-rose-700',
  'Vướng mắc': 'bg-slate-100 text-slate-700', 'Phát sinh': 'bg-emerald-100 text-emerald-700',
};
const WEATHER = ['Nắng', 'Âm u', 'Mưa nhỏ', 'Mưa lớn – nghỉ'];

type Crew = { team: string; n: number | string };
type QtyLine = { task: string; qty: number | string; note: string };
type Ev = { id: string; type: string; text: string; photos: FileRef[] };
/** Nghiệm thu trong ngày: vật liệu (accMat) và công việc (accWork) */
export type Acc = { id: string; name: string; qty?: string; loc?: string; with?: string; result: string; note?: string; files?: FileRef[] };
export const ACC_WITH = ['Nội bộ', 'TVGS', 'CĐT', 'TVGS + CĐT'];
export const ACC_RESULTS = ['Đạt', 'Không đạt', 'Chờ kết quả'];
const ACC_COLOR: Record<string, string> = { 'Đạt': 'bg-emerald-100 text-emerald-700', 'Không đạt': 'bg-rose-100 text-rose-700', 'Chờ kết quả': 'bg-amber-100 text-amber-800' };
const accOf = (xs?: Acc[]) => (xs ?? []).filter((a) => a.name?.trim());
const newAcc = (): Acc => ({ id: uid(), name: '', loc: '', with: 'TVGS', result: 'Đạt', note: '', files: [] });
/** Mỗi cán bộ kỹ thuật báo cáo cho hệ mình phụ trách (sys); các báo cáo cùng ngày được gộp ở chế độ Tổng hợp */
type Report = ItemRecord & {
  date: string; sys?: string; area?: string; weather?: string; crew: Crew[]; labor: number; qty: QtyLine[];
  work?: string; next?: string; issues?: string[]; photos?: FileRef[]; accMat?: Acc[]; accWork?: Acc[]; events?: Ev[];
  status: string; back?: string; applied?: boolean; /** giờ báo nhân lực đầu ngày */ crewAt?: string; apprBy?: string; apprAt?: any;
};
const LAST_SYS = 'drLastSys';
const lastSys = (pid: string) => { try { return localStorage.getItem(`${LAST_SYS}:${pid}`) ?? ''; } catch { return ''; } };
const issuesOf = (r: Report) => (r.issues ?? []).filter((x) => x.trim());

export default function DailyReportsPage({ project }: { project: Project }) {
  const { profile, perms, users } = useAuth();
  const { items } = useItems(project.id, MOD);
  const { items: schedItems } = useItems(project.id, 'schedule', can(profile, project, perms, 'schedule', 'view') || can(profile, project, perms, MOD, 'approve'));
  const tasks = (schedItems ?? []) as SchedTask[];
  const mod = getModule(MOD)!;
  const canView = can(profile, project, perms, MOD, 'view');
  const [view, setView] = useState<'list' | 'sum'>(canView ? 'sum' : 'list');
  const [day, setDay] = useState(todayStr());
  const [month, setMonth] = useState(todayStr().slice(0, 7));
  const [filter, setFilter] = useState('');
  const [sysF, setSysF] = useState('');
  const [form, setForm] = useState<Partial<Report> | null>(null);
  const [backFor, setBackFor] = useState<Report | null>(null);
  const [busyId, setBusyId] = useState('');

  const canCreate = can(profile, project, perms, MOD, 'create');
  const canApprove = can(profile, project, perms, MOD, 'approve');
  const canDel = can(profile, project, perms, MOD, 'delete');
  const taskName = (id: string) => tasks.find((t) => t.id === id);
  const all = (items ?? []) as Report[];

  const list = useMemo(() => all
    .filter((r) => r.date?.startsWith(month))
    .filter((r) => !filter || (filter === 'mine' ? r.createdBy === profile?.uid : r.status === filter))
    .filter((r) => !sysF || r.sys === sysF)
    .sort((a, b) => b.date.localeCompare(a.date) || sysOrder(a.sys ?? '') - sysOrder(b.sys ?? '') || String(a.area ?? '').localeCompare(String(b.area ?? ''))), [all, month, filter, sysF, profile]);
  const waiting = all.filter((r) => r.status === 'Chờ duyệt').length;

  async function approve(r: Report) {
    if (!confirm(`Duyệt báo cáo ngày ${fmtDate(r.date)}${r.sys ? ` – hệ ${r.sys}` : ''}? Khối lượng sẽ được ghi vào Tiến độ thi công.`)) return;
    setBusyId(r.id);
    try {
      const batch = writeBatch(db);
      let n = 0;
      if (!r.applied) {
        for (const q of r.qty ?? []) {
          const t = taskName(q.task);
          if (!t || !(Number(q.qty) > 0) || (t.logs ?? []).some((l) => l.src === r.id)) continue;
          batch.update(doc(itemsCol(project.id, 'schedule'), t.id), {
            logs: arrayUnion({ id: uid(), date: r.date, qty: Number(q.qty), by: r.createdBy, note: `Báo cáo ngày${q.note ? ': ' + q.note : ''}${r.area ? ` (${r.area})` : ''}`, src: r.id }),
            updatedAt: serverTimestamp(), updatedBy: profile!.uid,
          });
          n++;
        }
      }
      batch.update(doc(itemsCol(project.id, MOD), r.id), {
        status: 'Đã duyệt', applied: true, back: '', apprBy: profile!.uid, apprAt: serverTimestamp(), approvedBy: profile!.uid, approvedAt: serverTimestamp(),
        history: arrayUnion({ at: new Date().toISOString(), by: profile!.uid, action: 'Duyệt', note: n ? `Cập nhật tiến độ ${n} công việc` : '' }),
      });
      await batch.commit();
      toast(`Đã duyệt${n ? `, cập nhật tiến độ ${n} công việc` : ''}`);
    } catch (e: any) {
      toast(e.code === 'permission-denied' ? 'Không có quyền duyệt hoặc cập nhật tiến độ' : e.message, 'err');
    } finally { setBusyId(''); }
  }

  async function send(r: Report) {
    const err = validate(r, tasks);
    if (err) return toast(err, 'err');
    try {
      await updateDoc(doc(itemsCol(project.id, MOD), r.id), {
        status: 'Chờ duyệt', updatedAt: serverTimestamp(), updatedBy: profile!.uid,
        history: arrayUnion({ at: new Date().toISOString(), by: profile!.uid, action: 'Gửi duyệt', note: '' }),
      });
      toast('Đã gửi chỉ huy trưởng duyệt');
    } catch (e: any) { toast(e.message, 'err'); }
  }

  async function remove(r: Report) {
    if (!confirm(`Xóa báo cáo ngày ${fmtDate(r.date)}${r.sys ? ` – hệ ${r.sys}` : ''}?`)) return;
    try { await deleteDoc(doc(itemsCol(project.id, MOD), r.id)); toast('Đã xóa'); } catch (e: any) { toast(e.code === 'permission-denied' ? 'Không có quyền xóa' : e.message, 'err'); }
  }

  if (!items) return <Spinner />;
  const newReport = (): Partial<Report> => ({ date: todayStr(), sys: lastSys(project.id), weather: 'Nắng', crew: [{ team: '', n: '' }], qty: [], issues: [''], photos: [] });

  const card = (r: Report) => {
    const mine = r.createdBy === profile?.uid;
    const editable = mine && ['Nháp', 'Trả lại'].includes(r.status);
    const who = users[r.createdBy];
    const iss = issuesOf(r);
    return (
      <div key={r.id} className="card break-inside-avoid">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
          <p className="text-lg font-semibold">{view === 'list' && <>{fmtDate(r.date)} · </>}{r.sys ? `Hệ ${r.sys}` : <span className="text-slate-400">(chưa chọn hệ)</span>}{r.area && <span className="text-slate-500"> · {r.area}</span>}</p>
          <Badge className={mod.statusColors?.[r.status]}>{r.status}</Badge>
          <span className="flex items-center gap-1.5 text-sm text-slate-500"><Avatar name={who?.displayName} src={who?.photoURL} size={20} />{who?.displayName}</span>
          <span className="flex-1" />
          <div className="no-print flex flex-wrap gap-1.5">
            {editable && <Button size="sm" variant="secondary" onClick={() => setForm(r)}><Pencil className="h-3.5 w-3.5" />Sửa</Button>}
            {editable && <Button size="sm" onClick={() => send(r)}><Send className="h-3.5 w-3.5" />Gửi duyệt</Button>}
            {canApprove && r.status === 'Chờ duyệt' && <>
              <Button size="sm" variant="secondary" className="text-rose-600" onClick={() => setBackFor(r)}><Undo2 className="h-3.5 w-3.5" />Trả lại</Button>
              <Button size="sm" loading={busyId === r.id} onClick={() => approve(r)}><CheckCircle2 className="h-3.5 w-3.5" />Duyệt</Button>
            </>}
            {((mine && r.status === 'Nháp') || canDel) && <button className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" onClick={() => remove(r)}><Trash2 className="h-4 w-4" /></button>}
          </div>
        </div>
        <div className="grid gap-4 p-4 lg:grid-cols-2">
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-4">
              <span className="flex items-center gap-1.5"><CloudSun className="h-4 w-4 text-slate-400" />{r.weather || '—'}</span>
              <span className="flex items-center gap-1.5"><UsersIcon className="h-4 w-4 text-slate-400" /><b>{r.labor ?? 0}</b> người</span>
            </div>
            {r.crew?.length > 0 && <div className="flex flex-wrap gap-1.5">{r.crew.map((c, i) => <Badge key={i}>{c.team}: {c.n}</Badge>)}</div>}
            {r.work && <div><p className="label">Công việc trong ngày</p><p className="whitespace-pre-wrap">{r.work}</p></div>}
            {r.next && <div><p className="label">Kế hoạch ngày mai</p><p className="whitespace-pre-wrap">{r.next}</p></div>}
            {iss.length > 0 && <div><p className="label flex items-center gap-1 text-rose-700"><AlertTriangle className="h-3.5 w-3.5" />Vướng mắc</p>
              <ul className="list-disc space-y-0.5 pl-5 text-rose-700">{iss.map((x, i) => <li key={i} className="whitespace-pre-wrap">{x}</li>)}</ul></div>}
            {r.status === 'Trả lại' && r.back && <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-700"><b>Lý do trả lại:</b> {r.back}</p>}
            {r.status === 'Đã duyệt' && <p className="text-xs text-emerald-700">Duyệt bởi {users[r.apprBy ?? '']?.displayName} · {fmtDateTime(r.apprAt)}{r.applied && ' · đã ghi khối lượng vào tiến độ'}</p>}
          </div>
          <div className="space-y-3">
            {r.qty?.length > 0 && (
              <div>
                <p className="label">Khối lượng thực hiện</p>
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-slate-100">
                    {r.qty.map((q, i) => { const t = taskName(q.task); return (
                      <tr key={i}><td className="py-1.5 pr-2">{t ? <>{t.name}<span className="text-xs text-slate-400"> {t.loc}</span></> : <span className="text-slate-400">(công việc đã xóa)</span>}{q.note && <p className="text-xs text-slate-500">{q.note}</p>}</td>
                        <td className="whitespace-nowrap py-1.5 text-right font-medium">{fmtNum(Number(q.qty))} {t?.unit}</td></tr>
                    ); })}
                  </tbody>
                </table>
              </div>
            )}
            {(accOf(r.accMat).length > 0 || accOf(r.accWork).length > 0) && (
              <div>
                <p className="label flex items-center gap-1"><ClipboardCheck className="h-3.5 w-3.5" />Nghiệm thu</p>
                {([['Vật liệu', accOf(r.accMat)], ['Công việc', accOf(r.accWork)]] as const).filter(([, xs]) => xs.length).map(([l, xs]) => (
                  <div key={l} className="mb-1.5">
                    <p className="text-xs font-semibold text-slate-500">{l}</p>
                    <ul className="divide-y divide-slate-100 text-sm">
                      {xs.map((a) => (
                        <li key={a.id} className="py-1">
                          <div className="flex flex-wrap items-center gap-1.5"><span className="flex-1 whitespace-pre-wrap">{a.name}{a.qty && <span className="text-slate-500"> · {a.qty}</span>}{a.loc && <span className="text-slate-500"> · {a.loc}</span>}</span>
                            {a.with && <Badge>{a.with}</Badge>}<Badge className={ACC_COLOR[a.result]}>{a.result}</Badge></div>
                          {a.note && <p className="text-xs text-slate-500">{a.note}</p>}
                          {a.files?.length ? <FileList files={a.files} /> : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
            {r.photos?.length ? <div><p className="label flex items-center gap-1"><Camera className="h-3.5 w-3.5" />Ảnh thi công ({r.photos.length})</p><FileList files={r.photos} /></div> : null}
            {r.events?.length ? (
              <div>
                <p className="label">Sự việc (mẫu cũ)</p>
                <div className="space-y-2">
                  {r.events.map((e) => (
                    <div key={e.id} className="rounded-lg border border-slate-200 p-2 text-sm">
                      <Badge className={EV_COLOR[e.type]}>{e.type}</Badge> <span>{e.text}</span>
                      <div className="mt-1"><FileList files={e.photos} /></div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    );
  };

  // ----- Tổng hợp ngày -----
  const dayReports = all.filter((r) => r.date === day && r.status !== 'Nháp').sort((a, b) => sysOrder(a.sys ?? '') - sysOrder(b.sys ?? '') || String(a.area ?? '').localeCompare(String(b.area ?? '')));
  const expected = [...new Set(tasks.filter((t) => t.sys && pctDone(t, day) < 100 - 1e-9 && (!t.start || t.start <= day)).map((t) => t.sys!))];
  const missing = expected.filter((x) => !dayReports.some((r) => r.sys === x)).sort((a, b) => sysOrder(a) - sysOrder(b));
  // quân số gồm cả bản mới báo nhân lực đầu giờ, chưa viết xong báo cáo
  const early = all.filter((r) => r.date === day && r.status === 'Nháp' && counted(r));
  const dayLabor = [...dayReports, ...early].reduce((s, r) => s + (r.labor ?? 0), 0);
  const toWrite = all.filter((r) => r.createdBy === profile?.uid && r.status === 'Nháp' && r.crewAt && (r.labor ?? 0) > 0);
  const dayIssues = dayReports.flatMap((r) => issuesOf(r).map((x) => ({ sys: r.sys ?? '—', x })));
  const dayPhotos = dayReports.reduce((s, r) => s + (r.photos?.length ?? 0), 0);
  const dayAcc = dayReports.flatMap((r) => [...accOf(r.accMat).map((a) => ({ ...a, kind: 'Vật liệu', sys: r.sys ?? '—' })), ...accOf(r.accWork).map((a) => ({ ...a, kind: 'Công việc', sys: r.sys ?? '—' }))]);
  const accFail = dayAcc.filter((a) => a.result === 'Không đạt').length;
  const drafts = all.filter((r) => r.date === day && r.status === 'Nháp').length;
  function printSum() {
    const sections: DailyPrintSection[] = dayReports.map((r) => ({
      sys: r.sys || '(chưa chọn hệ)', by: users[r.createdBy]?.displayName ?? '', status: r.status, area: r.area, weather: r.weather,
      crew: (r.crew ?? []).map((c) => ({ team: c.team, n: Number(c.n) || 0 })),
      qty: (r.qty ?? []).map((q) => { const t = taskName(q.task); return { name: t ? `${t.name}${t.loc ? ' – ' + t.loc : ''}` : '(công việc đã xóa)', unit: t?.unit, qty: Number(q.qty) || 0, note: q.note }; }),
      work: r.work, next: r.next, issues: issuesOf(r), photos: r.photos?.length ?? 0,
      acc: [...accOf(r.accMat).map((a) => ({ kind: 'Vật liệu', name: a.name, qty: a.qty, loc: a.loc, with: a.with, result: a.result, note: a.note })),
        ...accOf(r.accWork).map((a) => ({ kind: 'Công việc', name: a.name, qty: a.qty, loc: a.loc, with: a.with, result: a.result, note: a.note }))],
    }));
    printDailySummary({ projectName: project.name, projectCode: project.code, date: day, sections, missing });
  }

  return (
    <div className="space-y-4">
      <div className="card no-print flex flex-wrap items-center gap-2 p-3">
        {canView && (
          <div className="flex rounded-lg border border-slate-300 p-0.5">
            {([['sum', 'Tổng hợp ngày', Layers], ['list', 'Từng báo cáo', ListChecks]] as const).map(([k, l, I]) => (
              <button key={k} onClick={() => setView(k)} className={clsx('flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm', view === k ? 'bg-brand-600 text-white' : 'text-slate-600')}><I className="h-4 w-4" />{l}</button>
            ))}
          </div>
        )}
        {view === 'sum' ? <>
          <button className="rounded-lg p-2 hover:bg-slate-100" onClick={() => setDay(addDays(day, -1))}><ChevronLeft className="h-4 w-4" /></button>
          <input type="date" className="input w-auto" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
          <button className="rounded-lg p-2 hover:bg-slate-100" onClick={() => setDay(addDays(day, 1))}><ChevronRight className="h-4 w-4" /></button>
        </> : <>
          <CalendarDays className="h-4 w-4 text-slate-400" />
          <input type="month" className="input w-auto" value={month} onChange={(e) => setMonth(e.target.value)} />
          <select className="input w-auto" value={sysF} onChange={(e) => setSysF(e.target.value)}><option value="">Mọi hệ</option>{SYSTEMS.map((x) => <option key={x}>{x}</option>)}</select>
          <select className="input w-auto" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">Mọi trạng thái</option><option value="mine">Báo cáo của tôi</option>
            {['Nháp', 'Chờ duyệt', 'Đã duyệt', 'Trả lại'].map((x) => <option key={x}>{x}</option>)}
          </select>
        </>}
        {waiting > 0 && canApprove && <Button variant="secondary" onClick={() => { setView('list'); setFilter('Chờ duyệt'); setMonth(''); }}><Badge className="bg-amber-100 text-amber-800">{waiting}</Badge>chờ duyệt</Button>}
        <span className="flex-1" />
        {view === 'sum' && <Button variant="secondary" disabled={!dayReports.length} onClick={printSum}><Printer className="h-4 w-4" />In tổng hợp</Button>}
        {canCreate && <Button onClick={() => setForm(newReport())}><Plus className="h-4 w-4" />Lập báo cáo ngày</Button>}
      </div>

      {toWrite.length > 0 && <div className="card no-print flex flex-wrap items-center gap-2 border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><span className="flex-1">Đã báo nhân lực, còn viết tiếp công việc và ảnh rồi gửi duyệt:</span>{toWrite.slice(0, 6).map((r) => <Button key={r.id} size="sm" variant="secondary" onClick={() => setForm(r)}><Pencil className="h-3.5 w-3.5" />Hệ {r.sys}, {fmtDate(r.date).slice(0, 5)}</Button>)}</div>}
      {view === 'sum' ? (
        <>
          <div className="grid gap-3 sm:grid-cols-5">
            <div className="card p-3"><p className="text-xs text-slate-500">Hệ đã báo cáo</p><p className="text-xl font-semibold">{new Set(dayReports.map((r) => r.sys)).size}{expected.length > 0 && <span className="text-sm font-normal text-slate-400"> / {new Set([...expected, ...dayReports.map((r) => r.sys ?? '')]).size}</span>}</p></div>
            <div className="card p-3"><p className="text-xs text-slate-500">Quân số</p><p className="text-xl font-semibold">{fmtNum(dayLabor)} <span className="text-sm font-normal">người</span></p>{early.length > 0 && <p className="text-xs text-slate-500">gồm {early.length} hệ mới báo đầu giờ</p>}</div>
            <div className="card p-3"><p className="text-xs text-slate-500">Vướng mắc</p><p className={clsx('text-xl font-semibold', dayIssues.length && 'text-rose-600')}>{dayIssues.length}</p></div>
            <div className="card p-3"><p className="text-xs text-slate-500">Nghiệm thu</p><p className="text-xl font-semibold">{dayAcc.length}{accFail > 0 && <span className="text-sm font-normal text-rose-600"> · {accFail} không đạt</span>}</p></div>
            <div className="card p-3"><p className="text-xs text-slate-500">Ảnh thi công</p><p className="text-xl font-semibold">{dayPhotos}</p></div>
          </div>
          {(missing.length > 0 || drafts > 0) && (
            <div className="card flex flex-wrap items-center gap-2 p-3 text-sm">
              {missing.length > 0 && <><span className="text-slate-500">Chưa có báo cáo:</span>{missing.map((x) => <Badge key={x} className="bg-amber-100 text-amber-800">{x}</Badge>)}</>}
              {drafts > 0 && <span className="text-slate-400">· {drafts} báo cáo đang ở dạng nháp (không tính vào tổng hợp)</span>}
            </div>
          )}
          {dayIssues.length > 0 && (
            <div className="card p-4 text-sm">
              <p className="mb-2 flex items-center gap-1.5 font-semibold text-rose-700"><AlertTriangle className="h-4 w-4" />Vướng mắc trong ngày</p>
              <ul className="space-y-1">{dayIssues.map((v, i) => <li key={i} className="flex gap-2"><Badge>{v.sys}</Badge><span className="whitespace-pre-wrap">{v.x}</span></li>)}</ul>
            </div>
          )}
          {dayAcc.length > 0 && (
            <div className="card overflow-x-auto">
              <p className="flex items-center gap-1.5 border-b border-slate-100 px-4 py-2.5 text-sm font-semibold"><ClipboardCheck className="h-4 w-4 text-brand-600" />Nghiệm thu trong ngày</p>
              <table className="w-full text-sm">
                <thead><tr><th className="th">Hệ</th><th className="th">Loại</th><th className="th">Nội dung</th><th className="th">Vị trí</th><th className="th">Với</th><th className="th">Kết quả</th><th className="th">Ghi chú</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {dayAcc.map((a) => (
                    <tr key={a.id}><td className="td">{a.sys}</td><td className="td">{a.kind}</td><td className="td whitespace-pre-wrap">{a.name}{a.qty && <span className="text-slate-500"> · {a.qty}</span>}</td><td className="td">{a.loc}</td><td className="td">{a.with}</td>
                      <td className="td"><Badge className={ACC_COLOR[a.result]}>{a.result}</Badge></td><td className="td">{a.note}{a.files?.length ? <FileList files={a.files} /> : null}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {dayReports.length === 0
            ? <div className="card"><EmptyState icon={CalendarDays} title={`Chưa có báo cáo nào ngày ${fmtDate(day)}`} desc="Báo cáo của các hệ (đã gửi duyệt) sẽ được gộp tại đây." /></div>
            : dayReports.map(card)}
        </>
      ) : list.length === 0 ? (
        <div className="card"><EmptyState icon={CalendarDays} title="Chưa có báo cáo ngày phù hợp" desc={mod.description} /></div>
      ) : list.map(card)}

      {form && <ReportForm project={project} initial={form} tasks={tasks} reports={all} onClose={() => setForm(null)} />}
      {backFor && <BackModal project={project} report={backFor} onClose={() => setBackFor(null)} />}
    </div>
  );
}

function validate(f: Partial<Report>, tasks: SchedTask[]): string | null {
  const crew = (f.crew ?? []).filter((c) => c.team || Number(c.n) > 0);
  const qty = (f.qty ?? []).filter((q) => q.task || Number(q.qty) > 0);
  if (!f.sys) return 'Chọn hệ báo cáo';
  if (!crew.some((c) => Number(c.n) > 0)) return 'Nhập quân số ít nhất một tổ đội';
  if (crew.some((c) => Number(c.n) > 0 && !c.team)) return 'Chọn tổ đội cho từng dòng quân số';
  if (qty.some((q) => !q.task || !(Number(q.qty) > 0))) return 'Mỗi dòng khối lượng cần chọn công việc và nhập khối lượng > 0';
  if (!qty.length && !f.work?.trim()) return 'Nhập khối lượng hoặc công việc trong ngày';
  const acc = [...accOf(f.accMat), ...accOf(f.accWork)];
  const badAcc = acc.find((a) => a.result === 'Không đạt' && !a.note?.trim());
  if (badAcc) return `Nghiệm thu "${badAcc.name}" không đạt – ghi rõ lý do / yêu cầu khắc phục`;
  if (REQUIRE_PHOTO && !f.photos?.length && !f.events?.length) return 'Thêm ít nhất một ảnh thi công';
  void tasks;
  return null;
}

function ReportForm({ project, initial, tasks, reports, onClose }: { project: Project; initial: Partial<Report>; tasks: SchedTask[]; reports: Report[]; onClose: () => void }) {
  const { profile } = useAuth();
  const [f, setF] = useState<Partial<Report>>({ crew: [], qty: [], issues: [], photos: [], accMat: [], accWork: [], ...initial });
  const [busy, setBusy] = useState(false);
  const [allTasks, setAllTasks] = useState(false);
  const set = (k: keyof Report, v: any) => setF((x) => ({ ...x, [k]: v }));
  const rowSet = <K extends 'crew' | 'qty'>(k: K, i: number, patch: Record<string, any>) =>
    setF((x) => ({ ...x, [k]: (x[k] as any[]).map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const rowDel = (k: 'crew' | 'qty', i: number) => setF((x) => ({ ...x, [k]: (x[k] as any[]).filter((_, j) => j !== i) }));
  const openAll = tasks.filter((t) => pctDone(t, f.date) < 100 - 1e-9 || f.qty?.some((q) => q.task === t.id)).sort(taskCmp);
  const ofSys = openAll.filter((t) => t.sys === f.sys || f.qty?.some((q) => q.task === t.id));
  const open = allTasks || !f.sys || !ofSys.length ? openAll : ofSys;
  const teamDir = useGlobal<{ id: string; name: string; proj?: string }>('teams');
  const sysTeams = tasks.filter((t) => !f.sys || t.sys === f.sys).map((t) => t.team);
  const teams = [...new Set([...sysTeams, ...tasks.map((t) => t.team), ...(teamDir ?? []).filter((t) => !t.proj || t.proj === project.id).map((t) => t.name)].filter(Boolean) as string[])];
  const dup = f.sys && f.date ? reports.find((r) => r.id !== f.id && r.date === f.date && r.sys === f.sys && r.createdBy === profile?.uid && (r.area ?? '') === (f.area?.trim() ?? '')) : undefined;
  const iss = f.issues ?? [];

  async function save(sendNow: boolean) {
    if (!f.date) return toast('Chọn ngày', 'err');
    if (f.date > todayStr()) return toast('Ngày không được sau hôm nay', 'err');
    if (!f.sys) return toast('Chọn hệ báo cáo', 'err');
    if (dup) return toast(`Bạn đã có báo cáo hệ ${f.sys} ngày ${fmtDate(f.date)}${dup.area ? ` (${dup.area})` : ''} – hãy sửa báo cáo đó hoặc ghi khu vực khác`, 'err');
    if (sendNow) { const err = validate(f, tasks); if (err) return toast(err, 'err'); }
    const crew = (f.crew ?? []).filter((c) => c.team || Number(c.n) > 0).map((c) => ({ team: c.team.trim(), n: Number(c.n) || 0 }));
    const data = {
      date: f.date, sys: f.sys, area: f.area?.trim() ?? '', weather: f.weather ?? '', crew, labor: crew.reduce((s, c) => s + c.n, 0),
      qty: (f.qty ?? []).filter((q) => q.task || Number(q.qty) > 0).map((q) => ({ task: q.task, qty: Number(q.qty) || 0, note: q.note?.trim() ?? '' })),
      work: f.work?.trim() ?? '', next: f.next?.trim() ?? '',
      issues: iss.map((x) => x.trim()).filter(Boolean), photos: f.photos ?? [],
      accMat: accOf(f.accMat).map(cleanAcc), accWork: accOf(f.accWork).map(cleanAcc),
      status: sendNow ? 'Chờ duyệt' : 'Nháp',
    };
    setBusy(true);
    try {
      try { localStorage.setItem(`${LAST_SYS}:${project.id}`, f.sys); } catch { /* bỏ qua */ }
      const h = { at: new Date().toISOString(), by: profile!.uid, action: sendNow ? 'Gửi duyệt' : 'Lưu nháp', note: '' };
      if (f.id) await updateDoc(doc(itemsCol(project.id, MOD), f.id), { ...data, updatedAt: serverTimestamp(), updatedBy: profile!.uid, history: arrayUnion(h) });
      else await addDoc(itemsCol(project.id, MOD), { ...data, back: '', applied: false, history: [h], projectId: project.id, module: MOD, createdBy: profile!.uid, createdAt: serverTimestamp() });
      toast(sendNow ? 'Đã gửi chỉ huy trưởng duyệt' : 'Đã lưu nháp');
      onClose();
    } catch (e: any) { toast(e.code === 'permission-denied' ? 'Không có quyền lập báo cáo ngày' : e.message, 'err'); } finally { setBusy(false); }
  }

  return (
    <Modal open wide onClose={onClose} title={`${f.id ? 'Sửa' : 'Lập'} báo cáo ngày${f.sys ? ` – hệ ${f.sys}` : ''}`}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button variant="secondary" loading={busy} onClick={() => save(false)}>Lưu nháp</Button><Button loading={busy} onClick={() => save(true)}><Send className="h-4 w-4" />Gửi duyệt</Button></>}>
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-4">
          <div><label className="label">Ngày *</label><input type="date" className="input" max={todayStr()} value={f.date ?? ''} onChange={(e) => set('date', e.target.value)} /></div>
          <div><label className="label">Hệ *</label><select className={clsx('input', !f.sys && 'border-amber-400')} value={f.sys ?? ''} onChange={(e) => set('sys', e.target.value)}>
            <option value="">— Chọn hệ —</option>{[...new Set([...SYSTEMS, ...(f.sys ? [f.sys] : [])])].map((x) => <option key={x}>{x}</option>)}</select></div>
          <div><label className="label">Khu vực / Tầng</label><input className="input" value={f.area ?? ''} onChange={(e) => set('area', e.target.value)} placeholder="VD: Tầng 5 – zone A" /></div>
          <div><label className="label">Thời tiết</label><select className="input" value={f.weather ?? ''} onChange={(e) => set('weather', e.target.value)}>{WEATHER.map((w) => <option key={w}>{w}</option>)}</select></div>
        </div>
        {dup && <p className="-mt-3 text-xs text-rose-600">Bạn đã có báo cáo hệ {f.sys} ngày này{dup.area ? ` (${dup.area})` : ''}. Mỗi người một báo cáo cho mỗi hệ / khu vực trong ngày.</p>}

        <Section title="Quân số theo tổ đội / thầu phụ" onAdd={() => set('crew', [...(f.crew ?? []), { team: '', n: '' }])}>
          <datalist id="dr-teams">{teams.map((t) => <option key={t} value={t} />)}</datalist>
          {(f.crew ?? []).map((c, i) => (
            <div key={i} className="grid grid-cols-[1fr_110px_auto] gap-2">
              <input className="input" list="dr-teams" placeholder="Tổ đội" value={c.team} onChange={(e) => rowSet('crew', i, { team: e.target.value })} />
              <input type="number" className="input" placeholder="Số người" value={c.n} onChange={(e) => rowSet('crew', i, { n: e.target.value })} />
              <button className="px-2 text-slate-400 hover:text-rose-600" onClick={() => rowDel('crew', i)}><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
        </Section>

        <Section title="Khối lượng thực hiện (theo công việc trong Tiến độ)" onAdd={() => set('qty', [...(f.qty ?? []), { task: '', qty: '', note: '' }])}
          hint={!tasks.length ? 'Dự án chưa có kế hoạch tiến độ – chỉ huy trưởng cần lập trước.' : 'Khi CHT duyệt, khối lượng được cộng vào Tiến độ thi công.'}
          extra={f.sys && ofSys.length > 0 && ofSys.length < openAll.length ? <label className="flex items-center gap-1 text-xs text-slate-500"><input type="checkbox" className="accent-brand-600" checked={allTasks} onChange={(e) => setAllTasks(e.target.checked)} />Hiện công việc mọi hệ</label> : null}>
          {(f.qty ?? []).map((q, i) => {
            const t = tasks.find((x) => x.id === q.task);
            return (
              <div key={i} className="grid gap-2 sm:grid-cols-[2fr_120px_1.2fr_auto]">
                <select className="input" value={q.task} onChange={(e) => rowSet('qty', i, { task: e.target.value })}>
                  <option value="">— Chọn công việc —</option>
                  {open.map((t) => <option key={t.id} value={t.id}>{t.sys && t.sys !== f.sys ? `[${t.sys}] ` : ''}{t.name}{t.loc ? ` – ${t.loc}` : ''} ({Math.round(pctDone(t))}%)</option>)}
                </select>
                <input type="number" step="any" className="input" placeholder={`KL ${t?.unit ?? ''}`} value={q.qty} onChange={(e) => rowSet('qty', i, { qty: e.target.value })} />
                <input className="input" placeholder="Ghi chú" value={q.note} onChange={(e) => rowSet('qty', i, { note: e.target.value })} />
                <button className="px-2 text-slate-400 hover:text-rose-600" onClick={() => rowDel('qty', i)}><Trash2 className="h-4 w-4" /></button>
              </div>
            );
          })}
        </Section>

        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label">Công việc trong ngày</label><textarea className="input min-h-[80px]" value={f.work ?? ''} onChange={(e) => set('work', e.target.value)} /></div>
          <div><label className="label">Kế hoạch ngày mai</label><textarea className="input min-h-[80px]" value={f.next ?? ''} onChange={(e) => set('next', e.target.value)} /></div>
        </div>

        <Section title="Vướng mắc" hint="Thiếu vật tư, thiếu bản vẽ, mặt bằng chưa bàn giao, lỗi kỹ thuật, an toàn lao động… cần chỉ huy xử lý." onAdd={() => set('issues', [...iss, ''])}>
          {iss.map((x, i) => (
            <div key={i} className="flex items-start gap-2">
              <span className="mt-2 text-rose-400">–</span>
              <textarea rows={1} className="input min-h-[38px] flex-1 resize-y" placeholder="Nội dung vướng mắc, vị trí, đề xuất xử lý" value={x}
                onChange={(e) => set('issues', iss.map((y, j) => (j === i ? e.target.value : y)))} />
              <button className="mt-2 text-slate-400 hover:text-rose-600" onClick={() => set('issues', iss.filter((_, j) => j !== i))}><X className="h-4 w-4" /></button>
            </div>
          ))}
          {!iss.length && <p className="text-xs text-slate-400">Không có vướng mắc – bấm “Thêm dòng” nếu cần.</p>}
        </Section>

        <div className="space-y-3 rounded-lg border border-slate-200 p-3">
          <div><p className="flex items-center gap-1.5 text-sm font-semibold"><ClipboardCheck className="h-4 w-4 text-brand-600" />Nghiệm thu trong ngày</p>
            <p className="text-xs text-slate-500">Ghi các đợt nghiệm thu đã làm trong ngày. Không đạt thì ghi rõ lý do / yêu cầu khắc phục; đính kèm biên bản nếu có.</p></div>
          <AccList title="Nghiệm thu vật liệu" mat items={f.accMat ?? []} onChange={(v) => set('accMat', v)} project={project} />
          <AccList title="Nghiệm thu công việc" items={f.accWork ?? []} onChange={(v) => set('accWork', v)} project={project} />
        </div>

        <div>
          <p className="text-sm font-semibold">Ảnh thi công{REQUIRE_PHOTO && ' *'}</p>
          <p className="mb-2 text-xs text-slate-500">Ảnh hiện trường trong ngày (chụp trực tiếp hoặc chọn nhiều ảnh).{REQUIRE_PHOTO && ' Cần ít nhất 1 ảnh khi gửi duyệt.'}</p>
          <FieldInput field={{ key: 'photos', label: 'Ảnh thi công', type: 'files' }} value={f.photos ?? []} onChange={(v) => set('photos', v)} project={project} moduleKey={MOD} />
        </div>

        {f.events?.length ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
            <p className="mb-1 font-semibold">Sự việc (mẫu cũ – chỉ xem)</p>
            {f.events.map((e) => <p key={e.id}><Badge className={EV_COLOR[e.type]}>{e.type}</Badge> {e.text} · {e.photos?.length ?? 0} ảnh</p>)}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

const cleanAcc = (a: Acc): Acc => ({ id: a.id, name: a.name.split('\n').map((x) => x.trim()).filter(Boolean).join('\n'), qty: a.qty?.trim() ?? '', loc: a.loc?.trim() ?? '', with: a.with ?? '', result: a.result, note: a.note?.trim() ?? '', files: a.files ?? [] });

function AccList({ title, mat, items, onChange, project }: { title: string; mat?: boolean; items: Acc[]; onChange: (v: Acc[]) => void; project: Project }) {
  const up = (i: number, p: Partial<Acc>) => onChange(items.map((a, j) => (j === i ? { ...a, ...p } : a)));
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <p className="text-sm font-medium">{title}</p>
        <Button size="sm" variant="secondary" onClick={() => onChange([...items, newAcc()])}><Plus className="h-3.5 w-3.5" />Thêm</Button>
      </div>
      {!items.length && <p className="text-xs text-slate-400">Không có.</p>}
      <div className="space-y-2">
        {items.map((a, i) => (
          <div key={a.id} className={clsx('space-y-2 rounded-lg border p-2', a.result === 'Không đạt' ? 'border-rose-200 bg-rose-50/50' : 'border-slate-200')}>
            <div className={clsx('grid gap-2', mat ? 'grid-cols-[1fr_auto]' : 'sm:grid-cols-[2fr_1fr_auto]')}>
              {mat
                ? <textarea rows={2} className="input min-h-[60px] resize-y" placeholder={'Các đầu mục vật liệu – mỗi dòng một mục\nVD: Cáp Cu/XLPE/PVC 4x95; Ống uPVC D110; Van cổng DN100…'} value={a.name} onChange={(e) => up(i, { name: e.target.value })} />
                : <input className="input" placeholder="Công việc nghiệm thu" value={a.name} onChange={(e) => up(i, { name: e.target.value })} />}
              {!mat && <input className="input" placeholder="Vị trí" value={a.loc ?? ''} onChange={(e) => up(i, { loc: e.target.value })} />}
              <button className="px-2 text-slate-400 hover:text-rose-600" title="Xóa" onClick={() => onChange(items.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
            </div>
            <div className="grid gap-2 sm:grid-cols-[140px_150px_1fr]">
              <select className="input" value={a.with ?? ''} onChange={(e) => up(i, { with: e.target.value })} title="Nghiệm thu với">{ACC_WITH.map((x) => <option key={x}>{x}</option>)}</select>
              <select className={clsx('input', a.result === 'Không đạt' && 'border-rose-400 text-rose-700')} value={a.result} onChange={(e) => up(i, { result: e.target.value })}>{ACC_RESULTS.map((x) => <option key={x}>{x}</option>)}</select>
              <input className="input" placeholder={a.result === 'Không đạt' ? 'Lý do không đạt / yêu cầu khắc phục *' : 'Ghi chú'} value={a.note ?? ''} onChange={(e) => up(i, { note: e.target.value })} />
            </div>
            <FieldInput field={{ key: 'files', label: 'Biên bản', type: 'files' }} value={a.files ?? []} onChange={(v) => up(i, { files: v })} project={project} moduleKey={MOD} />
          </div>
        ))}
      </div>
    </div>
  );
}

function Section({ title, hint, onAdd, extra, children }: { title: string; hint?: string; onAdd: () => void; extra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex-1"><p className="text-sm font-semibold">{title}</p>{hint && <p className="text-xs text-slate-500">{hint}</p>}</div>
        {extra}
        <Button size="sm" variant="secondary" onClick={onAdd}><Plus className="h-3.5 w-3.5" />Thêm dòng</Button>
      </div>
      <div className={clsx('space-y-2')}>{children}</div>
    </div>
  );
}

function BackModal({ project, report, onClose }: { project: Project; report: Report; onClose: () => void }) {
  const { profile } = useAuth();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  async function go() {
    if (!reason.trim()) return toast('Nhập lý do trả lại', 'err');
    setBusy(true);
    try {
      await updateDoc(doc(itemsCol(project.id, MOD), report.id), {
        status: 'Trả lại', back: reason.trim(), updatedAt: serverTimestamp(), updatedBy: profile!.uid,
        history: arrayUnion({ at: new Date().toISOString(), by: profile!.uid, action: 'Trả lại', note: reason.trim() }),
      });
      toast('Đã trả lại báo cáo'); onClose();
    } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={`Trả lại báo cáo ngày ${fmtDate(report.date)}${report.sys ? ` – hệ ${report.sys}` : ''}`}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button variant="danger" loading={busy} onClick={go}>Trả lại</Button></>}>
      <label className="label">Lý do trả lại *</label>
      <textarea autoFocus className="input min-h-[100px]" value={reason} onChange={(e) => setReason(e.target.value)} />
    </Modal>
  );
}

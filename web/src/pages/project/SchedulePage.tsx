import { useEffect, useMemo, useRef, useState } from 'react';
import { addDoc, arrayUnion, deleteDoc, doc, getDocs, query, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import clsx from 'clsx';
import { BarChart3, FileUp, History, Pencil, Plus, Search, Table2, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../lib/firebase';
import { itemsCol, useGlobal, useItems } from '../../lib/hooks';
import { can, canManageProject } from '../../lib/permissions';
import { fmtDate, fmtNum } from '../../lib/format';
import { deleteFile, uploadFile } from '../../lib/r2';
import { SYSTEMS } from '../../config/modules';
import type { FileRef, Project } from '../../lib/types';
import {
  LAG, STATE, STATE_ORDER, addDays, days, doneQty, parseMsProject, pctDone, pctPlan, r1, state, stateNote, summary, taskCmp, todayStr, uid,
  type MspRow, type SchedState, type SchedTask,
} from '../../lib/schedule';
import { Badge, Button, EmptyState, Modal, Spinner, toast } from '../../components/ui';
import { FileList } from '../../components/FieldInput';

const MOD = 'schedule';

export default function SchedulePage({ project }: { project: Project }) {
  const { profile, perms, users } = useAuth();
  const { items } = useItems(project.id, MOD);
  const tasks = (items ?? []) as SchedTask[];
  const [view, setView] = useState<'table' | 'gantt'>('table');
  const [q, setQ] = useState('');
  const [sys, setSys] = useState('');
  const [team, setTeam] = useState('');
  const [st, setSt] = useState<SchedState | ''>('');
  const [form, setForm] = useState<Partial<SchedTask> | null>(null);
  const [logFor, setLogFor] = useState<SchedTask | null>(null);
  const [imp, setImp] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const canCreate = can(profile, project, perms, MOD, 'create');
  const canEdit = can(profile, project, perms, MOD, 'edit');
  const canDel = can(profile, project, perms, MOD, 'delete');
  const d = todayStr();
  const sum = useMemo(() => summary(tasks, d), [tasks, d]);

  // Đồng bộ % tiến độ chung vào thẻ dự án
  useEffect(() => {
    if (!items || !canManageProject(profile, project) || !tasks.length) return;
    const p = Math.round(sum.act);
    if (p !== (project.progress ?? 0)) { try { updateDoc(doc(db, 'projects', project.id), { progress: p }).catch(() => {}); } catch { /* bỏ qua */ } }
  }, [items, sum.act]);

  const systems = [...new Set([...SYSTEMS, ...tasks.map((t) => t.sys).filter(Boolean) as string[]])];
  const teamDir = useGlobal<{ id: string; name: string; proj?: string }>('teams');
  const teams = [...new Set([...tasks.map((t) => t.team), ...(teamDir ?? []).filter((t) => !t.proj || t.proj === project.id).map((t) => t.name)].filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, 'vi'));
  const list = tasks
    .filter((t) => (!sys || t.sys === sys) && (!team || t.team === team) && (!st || state(t, d) === st))
    .filter((t) => !q || `${t.name} ${t.loc ?? ''} ${t.team ?? ''}`.toLowerCase().includes(q.toLowerCase()))
    .sort(taskCmp);

  async function remove(t: SchedTask) {
    if (!confirm(`Xóa công việc "${t.name}" và toàn bộ lịch sử cập nhật?`)) return;
    try { await deleteDoc(doc(itemsCol(project.id, MOD), t.id)); toast('Đã xóa'); } catch (e: any) { toast(e.message, 'err'); }
  }

  if (!items) return <Spinner />;
  const diff = sum.act - sum.plan;

  return (
    <div className="space-y-4">
      {/* Tổng hợp */}
      <div className="card grid gap-5 p-5 lg:grid-cols-[1.2fr_2fr]">
        <div>
          <p className="text-sm text-slate-500">Tiến độ chung đến hôm nay</p>
          <p className="text-3xl font-bold text-slate-900">{r1(sum.act)}%<span className="ml-2 text-sm font-medium text-slate-500">kế hoạch {r1(sum.plan)}%</span></p>
          <div className="relative mt-2 h-3 rounded-full bg-slate-100">
            <div className={clsx('h-full rounded-full', diff < -LAG ? 'bg-amber-500' : 'bg-emerald-500')} style={{ width: `${sum.act}%` }} />
            {sum.plan > 0 && sum.plan < 100 && <div className="absolute -top-1 -bottom-1 w-0.5 rounded bg-slate-900" style={{ left: `calc(${sum.plan}% - 1px)` }} title="Mức kế hoạch" />}
          </div>
          <p className="mt-2 text-sm">
            {!tasks.length ? <span className="text-slate-500">Chưa có kế hoạch</span>
              : <Badge className={diff >= 0 ? STATE.ok.color : diff < -LAG ? STATE.over.color : STATE.late.color}>
                {diff >= 0 ? `Vượt kế hoạch ${r1(diff)} điểm %` : `Chậm hơn kế hoạch ${r1(-diff)} điểm %`}</Badge>}
            <span className="ml-2 text-xs text-slate-400">Vạch đen là mức kế hoạch</span>
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {STATE_ORDER.map((k) => (
            <button key={k} onClick={() => setSt(st === k ? '' : k)}
              className={clsx('rounded-xl border p-3 text-left transition', st === k ? 'border-brand-500 ring-2 ring-brand-100' : 'border-slate-200 hover:bg-slate-50')}>
              <p className="text-2xl font-semibold">{sum.n[k]}</p>
              <Badge className={STATE[k].color}>{STATE[k].label}</Badge>
            </button>
          ))}
        </div>
      </div>

      {/* Thanh công cụ */}
      <div className="card flex flex-wrap items-center gap-2 p-3">
        <div className="relative min-w-[180px] flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <input className="input pl-8" placeholder="Tìm công việc, tầng, tổ đội…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input w-auto" value={sys} onChange={(e) => setSys(e.target.value)}>
          <option value="">Tất cả hệ</option>{systems.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select className="input w-auto" value={team} onChange={(e) => setTeam(e.target.value)}>
          <option value="">Tất cả tổ đội</option>{teams.map((s) => <option key={s}>{s}</option>)}
        </select>
        <div className="flex rounded-lg border border-slate-300 p-0.5">
          <button onClick={() => setView('table')} className={clsx('flex items-center gap-1 rounded-md px-2.5 py-1.5 text-sm', view === 'table' ? 'bg-brand-600 text-white' : 'text-slate-600')}><Table2 className="h-4 w-4" />Bảng</button>
          <button onClick={() => setView('gantt')} className={clsx('flex items-center gap-1 rounded-md px-2.5 py-1.5 text-sm', view === 'gantt' ? 'bg-brand-600 text-white' : 'text-slate-600')}><BarChart3 className="h-4 w-4" />Gantt</button>
        </div>
        {canCreate && <>
          <Button variant="secondary" onClick={() => fileRef.current?.click()}><FileUp className="h-4 w-4" />Nhập MS Project</Button>
          <input ref={fileRef} type="file" accept=".mpp,.xml" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) setImp(f); e.target.value = ''; }} />
          <Button onClick={() => setForm({ sys: sys || systems[0], start: d, end: addDays(d, 6), unit: '' })}><Plus className="h-4 w-4" />Thêm công việc</Button>
        </>}
      </div>

      {tasks.length === 0 ? (
        <div className="card"><EmptyState icon={BarChart3} title="Chưa có kế hoạch tiến độ" desc={canCreate ? 'Thêm từng công việc hoặc nhập từ file Microsoft Project (.mpp / .xml).' : 'Chỉ huy trưởng sẽ lập kế hoạch tiến độ.'} /></div>
      ) : list.length === 0 ? (
        <div className="card"><EmptyState icon={Search} title="Không có công việc phù hợp bộ lọc" /></div>
      ) : view === 'table' ? (
        <div className="card overflow-x-auto">
          <table className="w-full">
            <thead className="bg-slate-50"><tr>
              <th className="th">Hệ</th><th className="th">Công việc</th><th className="th">Tổ đội</th><th className="th text-right">Khối lượng</th>
              <th className="th">Kế hoạch</th><th className="th min-w-[160px]">Thực hiện / Kế hoạch</th><th className="th">Tình trạng</th><th className="th" />
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((t) => {
                const s = state(t, d), p = pctDone(t, d), pl = pctPlan(t, d);
                return (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="td whitespace-nowrap text-xs font-medium text-slate-500">{t.sys}</td>
                    <td className="td"><p className="font-medium">{t.name}</p>{t.loc && <p className="text-xs text-slate-500">{t.loc}</p>}</td>
                    <td className="td text-sm">{t.team}</td>
                    <td className="td whitespace-nowrap text-right text-sm">{fmtNum(r1(doneQty(t, d)))} / {fmtNum(t.qty ?? 0)} <span className="text-slate-400">{t.unit}</span></td>
                    <td className="td whitespace-nowrap text-sm">{fmtDate(t.start).slice(0, 5)} – {fmtDate(t.end)}</td>
                    <td className="td">
                      <div className="relative h-2.5 rounded-full bg-slate-100">
                        <div className={clsx('h-full rounded-full', STATE[s].bar)} style={{ width: `${p}%` }} />
                        {pl > 0 && pl < 100 && <div className="absolute -top-1 -bottom-1 w-0.5 bg-slate-900" style={{ left: `calc(${pl}% - 1px)` }} />}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">{Math.round(p)}% / {Math.round(pl)}%</p>
                    </td>
                    <td className="td"><Badge className={STATE[s].color}>{STATE[s].label}</Badge><p className="mt-0.5 text-xs text-slate-500">{stateNote(t, d)}</p></td>
                    <td className="td">
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant={canEdit ? 'primary' : 'secondary'} onClick={() => setLogFor(t)}>
                          {canEdit ? <><Plus className="h-3.5 w-3.5" />Cập nhật KL</> : <><History className="h-3.5 w-3.5" />Nhật ký</>}
                        </Button>
                        {canEdit && <button className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-brand-600" onClick={() => setForm(t)}><Pencil className="h-4 w-4" /></button>}
                        {canDel && <button className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" onClick={() => remove(t)}><Trash2 className="h-4 w-4" /></button>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Gantt tasks={list} onPick={setLogFor} />
      )}

      <p className="text-xs text-slate-500">% kế hoạch tính đều theo ngày. <b>Chậm tiến độ</b>: thực hiện thấp hơn mức kế hoạch đến hết hôm qua quá {LAG} điểm %. <b>Quá hạn</b>: đã qua ngày kết thúc mà chưa xong. Khối lượng được cập nhật khi CHT duyệt Báo cáo ngày, hoặc cập nhật trực tiếp tại đây.</p>

      <ScheduleFiles project={project} />

      {form && <TaskForm project={project} initial={form} systems={systems} teams={teams} onClose={() => setForm(null)} />}
      {logFor && <LogModal project={project} task={tasks.find((t) => t.id === logFor.id) ?? logFor} canEdit={canEdit} users={users} onClose={() => setLogFor(null)} />}
      {imp && <ImportModal project={project} file={imp} tasks={tasks} systems={systems} onClose={() => setImp(null)} />}
    </div>
  );
}

// ---------------- Gantt ----------------
function Gantt({ tasks, onPick }: { tasks: SchedTask[]; onPick: (t: SchedTask) => void }) {
  const d = todayStr();
  const min = tasks.reduce((m, t) => (t.start < m ? t.start : m), tasks[0].start);
  const max = tasks.reduce((m, t) => (t.end > m ? t.end : m), tasks[0].end);
  const from = addDays(min, -2), total = days(from, max) + 5;
  const px = Math.max(5, Math.min(30, Math.floor(1000 / total)));
  const W = total * px;
  const x = (s: string) => days(from, s) * px;
  // nhãn tháng
  const months: { left: number; label: string }[] = [];
  for (let i = 0; i < total; i++) {
    const dd = addDays(from, i);
    if (i === 0 || dd.endsWith('-01')) months.push({ left: i * px, label: `${dd.slice(5, 7)}/${dd.slice(0, 4)}` });
  }
  const weeks: number[] = [];
  for (let i = 0; i < total; i++) if (new Date(addDays(from, i)).getUTCDay() === 1) weeks.push(i);
  const groups = [...new Set(tasks.map((t) => t.sys || 'Khác'))];
  const LW = 240;
  const showToday = d >= from && days(from, d) < total;

  return (
    <div className="card overflow-x-auto">
      <div style={{ minWidth: LW + W }}>
        <div className="flex border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
          <div className="sticky left-0 z-10 shrink-0 border-r border-slate-200 bg-slate-50 px-3 py-2" style={{ width: LW }}>Công việc</div>
          <div className="relative h-10" style={{ width: W }}>
            {months.map((m, i) => <span key={i} className="absolute top-1 border-l border-slate-300 pl-1" style={{ left: m.left }}>{m.label}</span>)}
            {px >= 4 && weeks.map((i) => <span key={i} className="absolute top-5 pl-0.5 text-[10px] font-medium text-slate-400" style={{ left: i * px }}>{addDays(from, i).slice(8)}</span>)}
          </div>
        </div>
        {groups.map((g) => (
          <div key={g}>
            <div className="flex border-b border-slate-100 bg-slate-50/70">
              <div className="sticky left-0 z-10 shrink-0 bg-slate-50 px-3 py-1 text-xs font-bold uppercase tracking-wide text-brand-700" style={{ width: LW }}>{g}</div>
              <div style={{ width: W }} />
            </div>
            {tasks.filter((t) => (t.sys || 'Khác') === g).map((t) => {
              const s = state(t, d), p = pctDone(t, d);
              const left = x(t.start), w = Math.max(px, (days(t.start, t.end) + 1) * px);
              return (
                <div key={t.id} className="flex border-b border-slate-100 hover:bg-brand-50/30">
                  <div className="sticky left-0 z-10 shrink-0 overflow-hidden border-r border-slate-200 bg-white px-3 py-1.5" style={{ width: LW }}>
                    <p className="truncate text-sm">{t.name}</p>
                    <p className="truncate text-[11px] text-slate-500">{[t.loc, t.team].filter(Boolean).join(' · ')}</p>
                  </div>
                  <div className="relative" style={{ width: W, minHeight: 42 }}>
                    {weeks.map((i) => <div key={i} className="absolute inset-y-0 border-l border-slate-100" style={{ left: i * px }} />)}
                    {showToday && <div className="absolute inset-y-0 z-[1] w-0.5 bg-rose-500/70" style={{ left: x(d) }} />}
                    <button title={`${t.name}: ${Math.round(p)}% – ${STATE[s].label}`} onClick={() => onPick(t)}
                      className={clsx('absolute top-2.5 h-5 overflow-hidden rounded border bg-sky-100',
                        s === 'over' ? 'border-rose-500' : s === 'late' ? 'border-amber-500' : 'border-sky-300')} style={{ left, width: w }}>
                      <div className={clsx('h-full', STATE[s].bar)} style={{ width: `${p}%` }} />
                    </button>
                    <span className="absolute top-3 whitespace-nowrap text-[11px] font-semibold text-slate-600" style={{ left: left + w + 4 }}>{Math.round(p)}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-4 border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
        {STATE_ORDER.map((k) => <span key={k} className="flex items-center gap-1.5"><i className={clsx('inline-block h-2.5 w-3.5 rounded', STATE[k].bar)} />{STATE[k].label}</span>)}
        <span className="flex items-center gap-1.5"><i className="inline-block h-3 w-0.5 bg-rose-500" />Hôm nay: {fmtDate(d)}</span><span> · Bấm vào thanh để xem / cập nhật khối lượng</span>
      </div>
    </div>
  );
}

// ---------------- Form công việc ----------------
function TaskForm({ project, initial, systems, teams, onClose }: { project: Project; initial: Partial<SchedTask>; systems: string[]; teams: string[]; onClose: () => void }) {
  const { profile } = useAuth();
  const [f, setF] = useState<Partial<SchedTask>>(initial);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof SchedTask, v: any) => setF((x) => ({ ...x, [k]: v }));

  async function save() {
    if (!f.name?.trim()) return toast('Nhập tên công việc', 'err');
    if (!f.start || !f.end || f.end < f.start) return toast('Ngày kết thúc phải sau ngày bắt đầu', 'err');
    const percentMode = !(Number(f.qty) > 0);
    const data = {
      sys: f.sys ?? '', name: f.name.trim(), loc: f.loc ?? '', team: f.team ?? '',
      unit: percentMode ? '%' : f.unit ?? '', qty: percentMode ? 100 : Number(f.qty),
      start: f.start, end: f.end, w: Number(f.w) > 0 ? Number(f.w) : null, note: f.note ?? '',
    };
    setBusy(true);
    try {
      if (f.id) await updateDoc(doc(itemsCol(project.id, MOD), f.id), { ...data, updatedAt: serverTimestamp(), updatedBy: profile!.uid });
      else await addDoc(itemsCol(project.id, MOD), { ...data, logs: [], projectId: project.id, module: MOD, createdBy: profile!.uid, createdAt: serverTimestamp() });
      toast('Đã lưu'); onClose();
    } catch (e: any) { toast(e.code === 'permission-denied' ? 'Chỉ Chỉ huy trưởng trở lên được lập tiến độ' : e.message, 'err'); } finally { setBusy(false); }
  }

  return (
    <Modal open wide onClose={onClose} title={f.id ? 'Sửa công việc tiến độ' : 'Thêm công việc tiến độ'}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={busy} onClick={save}>Lưu</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label">Hệ</label>
          <input className="input" list="sys-list" value={f.sys ?? ''} onChange={(e) => set('sys', e.target.value)} />
          <datalist id="sys-list">{systems.map((s) => <option key={s} value={s} />)}</datalist></div>
        <div><label className="label">Tổ đội thực hiện</label>
          <input className="input" list="team-list" value={f.team ?? ''} onChange={(e) => set('team', e.target.value)} />
          <datalist id="team-list">{teams.map((s) => <option key={s} value={s} />)}</datalist></div>
        <div className="sm:col-span-2"><label className="label">Tên công việc *</label><input className="input" value={f.name ?? ''} onChange={(e) => set('name', e.target.value)} placeholder="VD: Lắp đặt ống chữa cháy DN100" /></div>
        <div className="sm:col-span-2"><label className="label">Tầng / zone</label><input className="input" value={f.loc ?? ''} onChange={(e) => set('loc', e.target.value)} placeholder="VD: Tầng 6 – Tầng 10" /></div>
        <div><label className="label">Khối lượng kế hoạch</label><input type="number" step="any" className="input" value={f.unit === '%' && f.qty === 100 ? '' : f.qty ?? ''} onChange={(e) => set('qty', e.target.value)} placeholder="Bỏ trống = theo dõi theo %" /></div>
        <div><label className="label">Đơn vị</label><input className="input" value={f.unit === '%' ? '' : f.unit ?? ''} onChange={(e) => set('unit', e.target.value)} placeholder="m, cái, bộ…" /></div>
        <div><label className="label">Bắt đầu *</label><input type="date" className="input" value={f.start ?? ''} onChange={(e) => set('start', e.target.value)} /></div>
        <div><label className="label">Kết thúc *</label><input type="date" className="input" value={f.end ?? ''} onChange={(e) => set('end', e.target.value)} /></div>
        <div><label className="label">Tỷ trọng (không bắt buộc)</label><input type="number" step="any" className="input" value={f.w ?? ''} onChange={(e) => set('w', e.target.value)} placeholder="Trống = theo số ngày" /></div>
        <div><label className="label">Ghi chú</label><input className="input" value={f.note ?? ''} onChange={(e) => set('note', e.target.value)} /></div>
      </div>
    </Modal>
  );
}

// ---------------- Cập nhật khối lượng & nhật ký ----------------
function LogModal({ project, task: t, canEdit, users, onClose }: { project: Project; task: SchedTask; canEdit: boolean; users: Record<string, any>; onClose: () => void }) {
  const { profile } = useAuth();
  const d = todayStr();
  const [date, setDate] = useState(d);
  const [qty, setQty] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const left = Math.max(0, (t.qty ?? 0) - doneQty(t));
  const logs = [...(t.logs ?? [])].sort((a, b) => b.date.localeCompare(a.date));

  async function add() {
    const v = Number(qty);
    if (!(v > 0)) return toast('Nhập khối lượng làm thêm lớn hơn 0', 'err');
    if (date > d) return toast('Ngày không được sau hôm nay', 'err');
    if (v > left + 1e-9 && !confirm(`Khối lượng vượt phần còn lại (${r1(left)} ${t.unit}). Vẫn ghi?`)) return;
    setBusy(true);
    try {
      await updateDoc(doc(itemsCol(project.id, MOD), t.id), {
        logs: arrayUnion({ id: uid(), date, qty: v, by: profile!.uid, note: note.trim() }), updatedAt: serverTimestamp(), updatedBy: profile!.uid,
      });
      setQty(''); setNote(''); toast('Đã cập nhật khối lượng');
    } catch (e: any) { toast(e.code === 'permission-denied' ? 'Không có quyền cập nhật tiến độ' : e.message, 'err'); } finally { setBusy(false); }
  }
  const { perms } = useAuth();
  const canRecord = can(profile, project, perms, 'records', 'create');
  const [busyRec, setBusyRec] = useState(false);
  async function requestInspection() {
    setBusyRec(true);
    try {
      const ex = await getDocs(query(itemsCol(project.id, 'records')));
      const prev = ex.docs.map((x) => x.data()).filter((x) => x.task === t.id);
      const already = prev.reduce((a, x) => a + (+x.qty || 0), 0);
      const qty = r1(doneQty(t) - already);
      if (qty <= 0) { toast('Toàn bộ khối lượng đã hoàn thành đã được đề nghị nghiệm thu', 'err'); return; }
      const n = ex.docs.reduce((m, x) => Math.max(m, String(x.data().no ?? '').startsWith('NT-') ? parseInt(String(x.data().no).slice(3)) || 0 : 0), 0);
      const no = 'NT-' + String(n + 1).padStart(3, '0');
      await addDoc(itemsCol(project.id, 'records'), {
        no, grp: 'nghiemthu', sub: 'Lắp đặt', name: `Nghiệm thu ${t.name}${t.loc ? ` – ${t.loc}` : ''}`, sys: t.sys ?? '', loc: t.loc ?? '', to: 'TVGS', rev: 0, files: [],
        task: t.id, qty, unit: t.unit ?? '', status: 'Đang chuẩn bị', ckBB: 'Còn thiếu', ckHC: 'Không yêu cầu', ckCQ: 'Không yêu cầu', ckTN: 'Không yêu cầu', ckNK: 'Còn thiếu',
        note: `Đề nghị từ Tiến độ thi công (lũy kế ${fmtNum(r1(doneQty(t)))} ${t.unit ?? ''})`, history: [{ at: new Date().toISOString(), by: profile!.uid, action: 'Lập hồ sơ (từ Tiến độ)', note: '' }],
        projectId: project.id, module: 'records', createdBy: profile!.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      toast(`Đã tạo hồ sơ nghiệm thu ${no} (${fmtNum(qty)} ${t.unit ?? ''}) trong Đệ trình & trình duyệt`);
    } catch (e: any) { toast(e.code === 'permission-denied' ? 'Không có quyền lập hồ sơ' : e.message, 'err'); } finally { setBusyRec(false); }
  }
  async function delLog(id: string) {
    if (!confirm('Xóa lần cập nhật này?')) return;
    try { await updateDoc(doc(itemsCol(project.id, MOD), t.id), { logs: (t.logs ?? []).filter((l) => l.id !== id) }); } catch (e: any) { toast(e.message, 'err'); }
  }

  return (
    <Modal open wide onClose={onClose} title={t.name}>
      <p className="mb-3 text-sm text-slate-500">{[t.sys, t.loc, t.team].filter(Boolean).join(' · ')} · Kế hoạch {fmtDate(t.start)} – {fmtDate(t.end)}</p>
      <div className="mb-4 grid grid-cols-3 gap-3 text-center">
        <div className="rounded-lg bg-slate-50 p-2"><p className="text-xs text-slate-500">Kế hoạch</p><p className="font-semibold">{fmtNum(t.qty ?? 0)} {t.unit}</p></div>
        <div className="rounded-lg bg-emerald-50 p-2"><p className="text-xs text-slate-500">Lũy kế</p><p className="font-semibold text-emerald-700">{fmtNum(r1(doneQty(t)))} {t.unit} ({Math.round(pctDone(t))}%)</p></div>
        <div className="rounded-lg bg-amber-50 p-2"><p className="text-xs text-slate-500">Còn lại</p><p className="font-semibold text-amber-700">{fmtNum(r1(left))} {t.unit}</p></div>
      </div>
      {canEdit && (
        <div className="mb-4 grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-[140px_140px_1fr_auto] sm:items-end">
          <div><label className="label">Ngày thực hiện</label><input type="date" className="input" max={d} value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div><label className="label">KL làm thêm ({t.unit})</label><input type="number" step="any" className="input" value={qty} onChange={(e) => setQty(e.target.value)} /></div>
          <div><label className="label">Ghi chú / vướng mắc</label><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <Button loading={busy} onClick={add}>Ghi</Button>
        </div>
      )}
      {canRecord && doneQty(t) > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm">
          <span className="flex-1">Đã có khối lượng hoàn thành – lập hồ sơ nghiệm thu công việc xây dựng trong Sổ hồ sơ.</span>
          <Button size="sm" loading={busyRec} onClick={requestInspection}>Đề nghị nghiệm thu</Button>
        </div>
      )}
      <p className="label">Nhật ký cập nhật ({logs.length})</p>
      {logs.length === 0 ? <p className="text-sm text-slate-400">Chưa có lần cập nhật nào.</p> : (
        <table className="w-full text-sm">
          <thead><tr className="bg-slate-50"><th className="th">Ngày</th><th className="th text-right">KL</th><th className="th">Người ghi</th><th className="th">Ghi chú</th><th className="th" /></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="td">{fmtDate(l.date)}</td><td className="td text-right">{fmtNum(l.qty)}</td>
                <td className="td">{users[l.by]?.displayName ?? l.by}</td>
                <td className="td">{l.note}{l.src && <Badge className="ml-1 bg-violet-100 text-violet-700">Báo cáo ngày</Badge>}</td>
                <td className="td">{canEdit && <button className="text-slate-400 hover:text-rose-600" onClick={() => delLog(l.id)}><Trash2 className="h-4 w-4" /></button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}

// ---------------- Nhập MS Project ----------------
type ImpRow = MspRow & { loc: string; grp: string; ex: string; sel: boolean };
function ImportModal({ project, file, tasks, systems, onClose }: { project: Project; file: File; tasks: SchedTask[]; systems: string[]; onClose: () => void }) {
  const { profile } = useAuth();
  const [rows, setRows] = useState<ImpRow[] | null>(null);
  const [src, setSrc] = useState('');
  const [sys, setSys] = useState(systems[0] ?? '');
  const [usePct, setUsePct] = useState(true);
  const [keep, setKeep] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (file.size > 50 * 1048576) { toast('File lớn hơn 50 MB', 'err'); onClose(); return; }
    parseMsProject(file).then(({ rows: L, title }) => {
      const s = title || file.name.replace(/\.[^.]+$/, '');
      const byU: Record<number, MspRow> = {};
      L.forEach((t) => (byU[t.uid] = t));
      const out = L.filter((t) => !t.summary && t.start && t.end).map((t) => {
        let p = byU[t.parent]; const path: string[] = [];
        while (p) { path.unshift(p.name); p = byU[p.parent]; }
        const ex = tasks.find((x) => Number(x.msp) === t.uid && (x.mspSrc || '') === s);
        return { ...t, end: t.end < t.start ? t.start : t.end, loc: path.slice(-1)[0] || '', grp: path[0] || '', ex: ex?.id ?? '', sel: true };
      });
      if (!out.length) { toast('File không có công việc nào có ngày bắt đầu và kết thúc', 'err'); onClose(); return; }
      setSrc(s); setRows(out);
    }).catch((e) => {
      toast(e.message === 'mpp' ? 'Không đọc được file .mpp này (chỉ hỗ trợ Project 2010 trở lên). Mở trong MS Project → File → Save As → XML rồi nhập file .xml.'
        : e.message === 'lib' ? 'Chưa tải được bộ đọc .mpp' : `Không đọc được file ${file.name}`, 'err');
      onClose();
    });
  }, [file]);

  async function apply() {
    if (!rows) return;
    setBusy(true);
    const td = todayStr();
    let nN = 0, nU = 0;
    try {
      const batch = writeBatch(db);
      for (const r of rows.filter((x) => x.sel)) {
        const ex = r.ex ? tasks.find((x) => x.id === r.ex) : null;
        const ref = ex ? doc(itemsCol(project.id, MOD), ex.id) : doc(itemsCol(project.id, MOD));
        const base = ex ?? ({ unit: '%', qty: 100, logs: [] } as unknown as SchedTask);
        const logs = [...(base.logs ?? [])];
        if (usePct && base.unit === '%' && Number(base.qty) === 100) {
          const dl = Math.round((r.pct - doneQty(base)) * 10) / 10;
          if (dl > 0) logs.push({ id: uid(), date: td, qty: dl, by: profile!.uid, note: `Cập nhật % từ MS Project (${file.name})` });
        }
        if (ex) {
          batch.update(ref, { name: r.name, loc: r.loc || ex.loc || '', team: r.team || ex.team || '', start: r.start, end: r.end, logs, updatedAt: serverTimestamp(), updatedBy: profile!.uid });
          nU++;
        } else {
          batch.set(ref, {
            sys, name: r.name, loc: r.loc, team: r.team, unit: '%', qty: 100, start: r.start, end: r.end, w: null,
            note: `Nhập từ MS Project: ${file.name}`, msp: r.uid, mspSrc: src, logs,
            projectId: project.id, module: MOD, createdBy: profile!.uid, createdAt: serverTimestamp(),
          });
          nN++;
        }
      }
      await batch.commit();
      if (keep) {
        const ref = await uploadFile(project.id, MOD, file);
        await updateDoc(doc(db, 'projects', project.id), { scheduleFiles: arrayUnion({ ...ref, cat: 'mpp', at: td }) }).catch(() => {});
      }
      toast(`Đã nhập ${nN} công việc mới, cập nhật ${nU} công việc`);
      onClose();
    } catch (e: any) { toast(e.code === 'permission-denied' ? 'Không có quyền nhập tiến độ' : e.message, 'err'); } finally { setBusy(false); }
  }

  const nN = rows?.filter((r) => r.sel && !r.ex).length ?? 0, nU = rows?.filter((r) => r.sel && r.ex).length ?? 0;
  return (
    <Modal open wide onClose={onClose} title="Nhập tiến độ từ Microsoft Project"
      footer={rows && <><span className="mr-auto self-center text-sm text-slate-500">Thêm mới <b>{nN}</b> · cập nhật <b>{nU}</b></span>
        <Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={busy} onClick={apply}>Nhập {nN + nU} công việc</Button></>}>
      {!rows ? <Spinner /> : (
        <div className="space-y-3">
          <p className="text-sm text-slate-500">File <b>{file.name}</b> · {rows.length} công việc (đã bỏ các dòng tổng hợp). Nhóm tổng hợp gần nhất được ghi vào ô Tầng/zone.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <div><label className="label">Hệ cho công việc mới</label>
              <select className="input" value={sys} onChange={(e) => setSys(e.target.value)}>{systems.map((s) => <option key={s}>{s}</option>)}</select></div>
            <label className="flex items-center gap-2 text-sm sm:mt-5"><input type="checkbox" className="accent-brand-600" checked={usePct} onChange={(e) => setUsePct(e.target.checked)} />Lấy % hoàn thành trong file</label>
            <label className="flex items-center gap-2 text-sm sm:mt-5"><input type="checkbox" className="accent-brand-600" checked={keep} onChange={(e) => setKeep(e.target.checked)} />Lưu file gốc lên R2</label>
          </div>
          <div className="max-h-[45vh] overflow-auto rounded-lg border border-slate-200">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50"><tr>
                <th className="th"><input type="checkbox" className="accent-brand-600" checked={rows.every((r) => r.sel)} onChange={(e) => setRows(rows.map((r) => ({ ...r, sel: e.target.checked })))} /></th>
                <th className="th">Công việc</th><th className="th">Nhóm / tầng</th><th className="th">Bắt đầu</th><th className="th">Kết thúc</th><th className="th text-right">%</th><th className="th">Tài nguyên</th><th className="th" />
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r, i) => (
                  <tr key={r.uid}>
                    <td className="td"><input type="checkbox" className="accent-brand-600" checked={r.sel} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, sel: e.target.checked } : x)))} /></td>
                    <td className="td">{r.name}</td><td className="td">{r.loc}{r.grp && r.grp !== r.loc && <p className="text-xs text-slate-400">{r.grp}</p>}</td>
                    <td className="td whitespace-nowrap">{fmtDate(r.start)}</td><td className="td whitespace-nowrap">{fmtDate(r.end)}</td>
                    <td className="td text-right">{Math.round(r.pct)}%</td><td className="td">{r.team}</td>
                    <td className="td">{r.ex ? <Badge className={STATE.late.color}>Cập nhật</Badge> : <Badge className={STATE.ok.color}>Mới</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">Công việc đã nhập từ cùng kế hoạch <b>{src}</b> (cùng mã công việc trong Project) được cập nhật tên, ngày, tổ đội; khối lượng đã cập nhật trong app được giữ nguyên. Nếu % trong file cao hơn, phần chênh được ghi thêm 1 lần cập nhật hôm nay.</p>
        </div>
      )}
    </Modal>
  );
}

// ---------------- Hồ sơ tiến độ (file Project gốc & bản đã ký) ----------------
function ScheduleFiles({ project }: { project: Project }) {
  const { profile } = useAuth();
  const manage = canManageProject(profile, project);
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const files = ((project as any).scheduleFiles ?? []) as (FileRef & { cat?: string; at?: string })[];

  async function up(list: FileList | null) {
    if (!list?.length) return;
    setBusy(true);
    try {
      for (const f of Array.from(list)) {
        const r = await uploadFile(project.id, MOD, f);
        await updateDoc(doc(db, 'projects', project.id), { scheduleFiles: arrayUnion({ ...r, cat: 'ky', at: todayStr() }) });
      }
      toast('Đã tải lên');
    } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); if (ref.current) ref.current.value = ''; }
  }
  async function del(f: FileRef) {
    if (!confirm(`Xóa file ${f.name}?`)) return;
    await updateDoc(doc(db, 'projects', project.id), { scheduleFiles: files.filter((x) => x.key !== f.key) });
    deleteFile(f.key).catch(() => {});
  }

  return (
    <div className="card p-4">
      <div className="mb-2 flex items-center justify-between">
        <p className="font-semibold">Hồ sơ tiến độ</p>
        {manage && <><Button size="sm" variant="secondary" loading={busy} onClick={() => ref.current?.click()}><Upload className="h-3.5 w-3.5" />Tải bản tiến độ đã ký</Button>
          <input ref={ref} type="file" multiple hidden accept=".pdf,.jpg,.jpeg,.png,.mpp,.xml" onChange={(e) => up(e.target.files)} /></>}
      </div>
      {files.length === 0 ? <p className="text-sm text-slate-400">Chưa có file. File MS Project gốc được lưu tự động khi nhập; bản tiến độ / báo cáo đã ký tải lên tại đây.</p> : (
        <div className="grid gap-4 sm:grid-cols-2">
          {[['mpp', 'File Project gốc'], ['ky', 'Bản đã ký']].map(([c, label]) => (
            <div key={c}>
              <p className="label">{label}</p>
              <div className="space-y-1">
                {files.filter((f) => (f.cat ?? 'ky') === c).map((f) => (
                  <div key={f.key} className="flex items-center gap-2">
                    <div className="flex-1"><FileList files={[f]} /></div>
                    <span className="text-xs text-slate-400">{fmtDate(f.at)}</span>
                    {manage && <button className="text-slate-400 hover:text-rose-600" onClick={() => del(f)}><Trash2 className="h-4 w-4" /></button>}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

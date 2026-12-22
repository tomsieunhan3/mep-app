import { useState } from 'react';
import { addDoc, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import clsx from 'clsx';
import { CalendarDays, FileWarning, Pencil, Plus, Printer, Trash2, Users2, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { itemsCol, useGlobal, useItems } from '../../lib/hooks';
import { can } from '../../lib/permissions';
import { fmtDate } from '../../lib/format';
import { getModule, SYSTEMS } from '../../config/modules';
import { roleDef } from '../../config/roles';
import type { FileRef, ItemRecord, Project } from '../../lib/types';
import type { Team } from '../../lib/warehouse';
import { todayStr, uid } from '../../lib/schedule';
import { autoSpace, DEFAULT_CITY, DEFAULT_PLACE, isoWeek, printMeeting, SPACE_LABEL, sortSessions, sysOrder, type BlankSpace, type MeetSession } from '../../lib/meetingPrint';
import { FieldInput, FileList } from '../../components/FieldInput';
import { Avatar, Badge, Button, EmptyState, Modal, Spinner, toast } from '../../components/ui';

const MOD = 'meetings';
type Act = { id: string; text: string; who: string; due: string; taskId?: string };
/** Biên bản họp hiện trường. Bản cũ (trước khi có phiên theo hệ) chỉ có attendees / content / conclusion */
type Meeting = ItemRecord & {
  date: string; title: string; no?: string; city?: string; time?: string; endTime?: string; place?: string;
  chair?: string; chairUid?: string; sessions?: MeetSession[]; notices?: string[];
  attendees?: string; content?: string; conclusion?: string; actions: Act[]; files?: FileRef[];
};
const TITLE = 'Họp hiện trường';
const noNum = (no?: string) => +(no?.match(/BBH-(\d+)$/)?.[1] ?? 0);

export default function MeetingsPage({ project }: { project: Project }) {
  const { profile, perms, users } = useAuth();
  const { items } = useItems(project.id, MOD);
  const { items: tasks } = useItems(project.id, 'tasks', can(profile, project, perms, 'tasks', 'view'));
  const teamsRaw = useGlobal<Team>('teams');
  const taskMod = getModule('tasks')!;
  const [form, setForm] = useState<Partial<Meeting> | null>(null);
  const [q, setQ] = useState('');
  const [onlyUnsigned, setOnlyUnsigned] = useState(false);
  const [blankOf, setBlankOf] = useState<Partial<Meeting> | null>(null); // hộp chọn in trống
  const canCreate = can(profile, project, perms, MOD, 'create');
  const canEdit = can(profile, project, perms, MOD, 'edit');
  const canDel = can(profile, project, perms, MOD, 'delete');
  const task = (id?: string) => (id ? tasks?.find((t) => t.id === id) : undefined);
  const teams = (teamsRaw ?? []).filter((t) => !t.proj || t.proj === project.id).sort((a, b) => a.name.localeCompare(b.name, 'vi'));

  async function remove(m: Meeting) {
    if (!confirm(`Xóa biên bản ${m.no ?? m.title} ngày ${fmtDate(m.date)}? (Các việc đã giao vẫn giữ nguyên trong Giao việc)`)) return;
    try { await deleteDoc(doc(itemsCol(project.id, MOD), m.id)); } catch (e: any) { toast(e.message, 'err'); }
  }

  if (!items) return <Spinner />;
  const all = items as Meeting[];
  const nextNo = `${project.code}/BBH-${String(Math.max(0, ...all.map((m) => noNum(m.no))) + 1).padStart(2, '0')}`;
  const text = (m: Meeting) => [m.no, m.title, m.place, m.content, m.conclusion, ...(m.notices ?? []), ...(m.sessions ?? []).flatMap((s) => [s.sys, s.team, s.leader, users[s.sup ?? '']?.displayName, ...s.items])].join(' ').toLowerCase();
  const list = all.filter((m) => (!q || text(m).includes(q.toLowerCase())) && (!onlyUnsigned || !m.files?.length)).sort((a, b) => (b.date + (b.time ?? '')).localeCompare(a.date + (a.time ?? '')));
  const unsigned = all.filter((m) => !m.files?.length).length;
  const d = todayStr();
  const newForm = (): Partial<Meeting> => {
    const me = profile?.uid ?? '';
    const r = project.members?.[me];
    return { date: d, time: '08:00', place: DEFAULT_PLACE, city: DEFAULT_CITY, chairUid: r === 'cht' || r === 'chp' ? me : '', sessions: [], notices: [''], actions: [] };
  };
  const doPrint = (m: Meeting, blank: boolean) => (blank ? setBlankOf(m) : printMeeting(m, { project, users }));

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center gap-2 p-3">
        <input className="input min-w-[200px] flex-1" placeholder="Tìm biên bản, hệ, tổ đội, nội dung…" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="accent-brand-600" checked={onlyUnsigned} onChange={(e) => setOnlyUnsigned(e.target.checked)} />Chưa có bản ký ({unsigned})</label>
        <Button variant="secondary" onClick={() => setBlankOf({ ...newForm(), date: '', time: '', notices: [] })} title="In biên bản trống để mang đi họp, viết tay – không cần lập trước"><Printer className="h-4 w-4" />In biên bản trống</Button>
        {canCreate && <Button onClick={() => setForm(newForm())}><Plus className="h-4 w-4" />Lập biên bản họp</Button>}
      </div>
      {list.length === 0 ? <div className="card"><EmptyState icon={Users2} title="Chưa có biên bản họp" desc={getModule(MOD)!.description} /></div> : list.map((m) => {
        const done = m.actions?.filter((a) => task(a.taskId)?.status === 'Hoàn thành').length ?? 0;
        const ss = sortSessions(m.sessions ?? []);
        const notices = (m.notices ?? []).filter((x) => x.trim());
        const chair = m.chairUid ? `${users[m.chairUid]?.displayName ?? ''} (${roleDef(project.members?.[m.chairUid])?.short ?? ''})` : m.chair;
        return (
          <div key={m.id} className="card">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
              <CalendarDays className="h-4 w-4 text-slate-400" /><span className="font-semibold">{fmtDate(m.date)}{m.time && ` · ${m.time}`}</span>
              <span className="text-lg font-semibold">· {m.no ? `Biên bản ${m.no}` : m.title}</span>
              {m.date && <span className="text-sm text-slate-500">{isoWeek(m.date).label}</span>}
              {!m.files?.length && <Badge className="bg-rose-100 text-rose-700"><FileWarning className="mr-1 inline h-3 w-3" />Chưa có bản ký</Badge>}
              {m.actions?.length > 0 && <Badge className={done === m.actions.length ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}>Việc sau họp: {done}/{m.actions.length} xong</Badge>}
              <span className="flex-1" />
              <Button size="sm" variant="secondary" onClick={() => doPrint(m, true)} title="In biên bản trống để viết tay – tên người, các hệ in sẵn"><Printer className="h-3.5 w-3.5" />In trống</Button>
              <Button size="sm" variant="secondary" onClick={() => doPrint(m, false)}><Printer className="h-3.5 w-3.5" />In</Button>
              {(canEdit || m.createdBy === profile?.uid) && <Button size="sm" variant="secondary" onClick={() => setForm(m)}><Pencil className="h-3.5 w-3.5" />Sửa</Button>}
              {canDel && <button className="p-1 text-slate-400 hover:text-rose-600" onClick={() => remove(m)}><Trash2 className="h-4 w-4" /></button>}
            </div>
            <div className="grid gap-4 p-4 text-sm lg:grid-cols-2">
              <div className="space-y-3">
                <p className="text-slate-500">{[m.place && `Địa điểm: ${m.place}`, chair && `Chủ trì: ${chair}`].filter(Boolean).join(' · ')}</p>
                {ss.map((s, i) => {
                  const its = s.items.filter((x) => x.trim());
                  return (
                    <div key={s.id} className="rounded-lg border border-slate-200">
                      <div className="border-b border-slate-100 bg-slate-50 px-3 py-1.5"><b>Phiên {i + 1}: {s.sys}</b>
                        <span className="text-xs text-slate-500"> · Giám sát: {users[s.sup ?? '']?.displayName ?? '—'} · Đội trưởng: {s.leader || '—'}{s.team && ` (${s.team})`}</span></div>
                      {its.length ? <ul className="list-disc space-y-0.5 py-1.5 pl-8 pr-3">{its.map((x, j) => <li key={j} className="whitespace-pre-wrap">{x}</li>)}</ul> : <p className="px-3 py-1.5 text-slate-400">Chưa gõ nội dung (viết tay trên bản in).</p>}
                    </div>
                  );
                })}
                {notices.length > 0 && <div><p className="label">Thông báo chung</p><ul className="list-disc space-y-0.5 pl-5">{notices.map((x, j) => <li key={j} className="whitespace-pre-wrap">{x}</li>)}</ul></div>}
                {/* biên bản cũ */}
                {m.attendees && <div><p className="label">Thành phần</p><p className="whitespace-pre-wrap">{m.attendees}</p></div>}
                {m.content && <div><p className="label">Nội dung</p><p className="whitespace-pre-wrap">{m.content}</p></div>}
                {m.conclusion && <div><p className="label">Kết luận</p><p className="whitespace-pre-wrap">{m.conclusion}</p></div>}
                {m.files?.length ? <div><p className="label">Bản ký / file đính kèm</p><FileList files={m.files} /></div> : null}
              </div>
              <div>
                <p className="label">Việc sau họp <span className="font-normal text-slate-400">(theo dõi trong app, không in)</span></p>
                {!m.actions?.length ? <p className="text-slate-400">Không có.</p> : (
                  <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {m.actions.map((a) => {
                      const t = task(a.taskId), st = t?.status;
                      const late = a.due && a.due < d && st !== 'Hoàn thành';
                      return (
                        <li key={a.id} className={clsx('flex items-center gap-2 px-3 py-2', late && 'bg-rose-50')}>
                          <Avatar name={users[a.who]?.displayName} size={24} />
                          <div className="min-w-0 flex-1"><p>{a.text}</p><p className={clsx('text-xs', late ? 'font-medium text-rose-600' : 'text-slate-500')}>{users[a.who]?.displayName ?? '—'}{a.due && ` · hạn ${fmtDate(a.due)}`}{late && ' · quá hạn'}</p></div>
                          {st ? <Badge className={taskMod.statusColors?.[st]}>{st}</Badge> : <Badge>Chưa tạo việc</Badge>}
                        </li>
                      );
                    })}
                  </ul>
                )}
                {m.actions?.some((a) => a.taskId) && <p className="mt-1 text-xs text-slate-400">Trạng thái lấy từ Giao việc – người thực hiện bấm Nhận việc / Báo xong ở trang Việc của tôi.</p>}
              </div>
            </div>
          </div>
        );
      })}
      {form && <MeetingForm project={project} initial={form} nextNo={nextNo} teams={teams} tasks={tasks ?? []} onClose={() => setForm(null)} onPrint={doPrint} />}
      {blankOf && <BlankPrintDialog project={project} m={blankOf} onClose={() => setBlankOf(null)} />}
    </div>
  );
}

// ===================== IN BIÊN BẢN TRỐNG =====================
const PREF_KEY = 'meetingBlankPrint';
function BlankPrintDialog({ project, m, onClose }: { project: Project; m: Partial<Meeting>; onClose: () => void }) {
  const { users } = useAuth();
  const has = (m.sessions ?? []).map((s) => s.sys);
  let pref: { space?: BlankSpace; ruled?: boolean; systems?: string[] } = {};
  try { pref = JSON.parse(localStorage.getItem(`${PREF_KEY}:${project.id}`) ?? '{}'); } catch { /* bỏ qua */ }
  const options = [...new Set([...SYSTEMS, ...has])].sort((a, b) => sysOrder(a) - sysOrder(b));
  const [sel, setSel] = useState<string[]>(has.length ? has : pref.systems?.length ? pref.systems : SYSTEMS.filter((x) => x !== 'Khác'));
  const [space, setSpace] = useState<BlankSpace>(pref.space ?? 'auto');
  const [ruled, setRuled] = useState(!!pref.ruled);
  const toggle = (x: string) => setSel((v) => (v.includes(x) ? v.filter((y) => y !== x) : [...v, x]));
  const eff = space === 'auto' ? autoSpace(sel.length) : space;
  const pages = 1 + Math.ceil(sel.length / ({ third: 3, half: 2, page: 1 } as const)[eff]);

  function go() {
    if (!sel.length) return toast('Chọn ít nhất một hệ cần họp', 'err');
    const systems = options.filter((x) => sel.includes(x));
    try { localStorage.setItem(`${PREF_KEY}:${project.id}`, JSON.stringify({ space, ruled, systems })); } catch { /* bỏ qua */ }
    printMeeting(m as Meeting, { project, users, blank: true, systems, space, ruled });
    onClose();
  }

  return (
    <Modal open onClose={onClose} title={`In biên bản trống${m.no ? ' · ' + m.no : ''}`}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button onClick={go}><Printer className="h-4 w-4" />In</Button></>}>
      <div className="space-y-4 text-sm">
        <div>
          <div className="mb-1.5 flex items-center"><p className="flex-1 font-semibold">Các hệ cần họp</p>
            <button className="text-xs text-brand-600 hover:underline" onClick={() => setSel(sel.length === options.length ? [] : options)}>{sel.length === options.length ? 'Bỏ chọn hết' : 'Chọn tất cả'}</button></div>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {options.map((x) => (
              <label key={x} className={clsx('flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2', sel.includes(x) ? 'border-brand-500 bg-brand-50' : 'border-slate-200')}>
                <input type="checkbox" className="accent-brand-600" checked={sel.includes(x)} onChange={() => toggle(x)} />{x}
              </label>
            ))}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label">Khoảng trống ghi mỗi hệ</label>
            <select className="input" value={space} onChange={(e) => setSpace(e.target.value as BlankSpace)}>
              {(Object.keys(SPACE_LABEL) as BlankSpace[]).map((k) => <option key={k} value={k}>{SPACE_LABEL[k]}{k === 'auto' ? ` (${SPACE_LABEL[autoSpace(sel.length)].toLowerCase()})` : ''}</option>)}
            </select></div>
          <div><label className="label">Phần ghi</label>
            <div className="flex gap-2">
              {[[false, 'Để trắng'], [true, 'Kẻ dòng chấm']].map(([v, l]) => (
                <button key={String(v)} onClick={() => setRuled(v as boolean)} className={clsx('flex-1 rounded-lg border px-3 py-2', ruled === v ? 'border-brand-500 bg-brand-50 font-medium' : 'border-slate-200')}>{l as string}</button>
              ))}
            </div></div>
        </div>
        <p className="text-xs text-slate-500">Bản in tự căn khít trang A4 theo số hệ đã chọn: khung ghi của mỗi hệ được dãn đều, không bị cắt ngang trang; giám sát và đội trưởng ký ngay dưới khung. Tên người đã khai báo được in sẵn, chưa khai báo thì để dòng chấm. Khoảng {pages} trang A4.</p>
      </div>
    </Modal>
  );
}

// ===================== FORM =====================
function ItemList({ items, onChange, placeholder }: { items: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const list = items.length ? items : [''];
  return (
    <div className="space-y-1.5">
      {list.map((x, i) => (
        <div key={i} className="flex items-start gap-2">
          <span className="mt-2 text-slate-400">–</span>
          <textarea rows={1} className="input min-h-[38px] flex-1 resize-y" placeholder={placeholder} value={x}
            onChange={(e) => onChange(list.map((y, j) => (j === i ? e.target.value : y)))}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onChange([...list.slice(0, i + 1), '', ...list.slice(i + 1)]); } }} />
          <button className="mt-2 text-slate-400 hover:text-rose-600" title="Xóa ý" onClick={() => onChange(list.filter((_, j) => j !== i))}><X className="h-4 w-4" /></button>
        </div>
      ))}
      <button className="text-sm font-medium text-brand-600 hover:underline" onClick={() => onChange([...list, ''])}>+ Thêm ý</button>
    </div>
  );
}

function MeetingForm({ project, initial, nextNo, teams, tasks, onClose, onPrint }: {
  project: Project; initial: Partial<Meeting>; nextNo: string; teams: Team[]; tasks: ItemRecord[]; onClose: () => void; onPrint: (m: Meeting, blank: boolean) => void;
}) {
  const { profile, users } = useAuth();
  const [f, setF] = useState<Partial<Meeting>>({ actions: [], files: [], notices: [], ...initial, sessions: initial.sessions ?? (initial.id ? undefined : []) });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Meeting, v: any) => setF((x) => ({ ...x, [k]: v }));
  const acts = f.actions ?? [];
  const setAct = (i: number, p: Partial<Act>) => set('actions', acts.map((a, j) => (j === i ? { ...a, ...p } : a)));
  const members = Object.keys(project.members ?? {});
  const byRole = (...r: string[]) => members.filter((u) => r.includes(project.members[u])).sort((a, b) => (users[a]?.displayName ?? '').localeCompare(users[b]?.displayName ?? '', 'vi'));
  const chairs = byRole('cht', 'chp');
  const supervisors = byRole('ktht');
  const ss = f.sessions;
  const legacy = !ss; // biên bản lập theo mẫu cũ
  const setSess = (id: string, p: Partial<MeetSession>) => set('sessions', (ss ?? []).map((s) => (s.id === id ? { ...s, ...p } : s)));
  const usedSys = new Set((ss ?? []).map((s) => s.sys));
  const freeSys = SYSTEMS.filter((s) => !usedSys.has(s));
  const addSess = (sys: string) => set('sessions', sortSessions([...(ss ?? []), { id: uid(), sys, sup: '', team: '', leader: '', items: [''] }]));
  const no = f.no ?? nextNo;

  const build = (): Partial<Meeting> => ({
    date: f.date, no, title: f.title || TITLE, city: f.city?.trim() || DEFAULT_CITY, time: f.time ?? '', endTime: f.endTime ?? '', place: f.place?.trim() || DEFAULT_PLACE,
    chairUid: f.chairUid ?? '', chair: f.chairUid ? `${users[f.chairUid]?.displayName ?? ''} – ${roleDef(project.members[f.chairUid])?.label ?? ''}` : f.chair ?? '',
    ...(ss ? { sessions: sortSessions(ss).map((s) => ({ ...s, leader: s.leader?.trim() ?? '', items: s.items.map((x) => x.trim()).filter(Boolean) })) } : {}),
    notices: (f.notices ?? []).map((x) => x.trim()).filter(Boolean),
    attendees: f.attendees ?? '', content: f.content ?? '', conclusion: f.conclusion ?? '', files: f.files ?? [],
  });

  async function save(then?: 'blank' | 'print') {
    if (!f.date) return toast('Chọn ngày họp', 'err');
    if (ss && !ss.length) return toast('Thêm ít nhất một hệ (phiên họp)', 'err');
    const as = acts.filter((a) => a.text.trim());
    if (as.some((a) => !a.who)) return toast('Chọn người thực hiện cho từng việc sau họp', 'err');
    setBusy(true);
    const base = build();
    let failed = 0;
    // việc sau họp → Giao việc
    const out: Act[] = [];
    for (const a of as) {
      const desc = `Từ biên bản họp hiện trường ${no} ngày ${fmtDate(f.date)}`;
      try {
        if (!a.taskId) {
          const ref = await addDoc(itemsCol(project.id, 'tasks'), {
            title: a.text.trim(), assignee: a.who, dueDate: a.due || null, startDate: f.date, priority: 'Trung bình', status: 'Đã giao', description: desc,
            meetingId: f.id ?? null, projectId: project.id, module: 'tasks', createdBy: profile!.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
            history: [{ at: new Date().toISOString(), by: profile!.uid, action: 'Giao việc (từ biên bản họp)', note: '' }],
          });
          out.push({ ...a, taskId: ref.id });
        } else {
          const t = tasks.find((x) => x.id === a.taskId);
          if (t && (t.title !== a.text || t.assignee !== a.who || (t.dueDate ?? '') !== a.due)) {
            await updateDoc(doc(itemsCol(project.id, 'tasks'), a.taskId), { title: a.text.trim(), assignee: a.who, dueDate: a.due || null, updatedAt: serverTimestamp(), updatedBy: profile!.uid });
          }
          out.push(a);
        }
      } catch { failed++; out.push(a); }
    }
    const data = { ...base, actions: out };
    try {
      let id = f.id;
      if (id) await updateDoc(doc(itemsCol(project.id, MOD), id), { ...data, updatedAt: serverTimestamp(), updatedBy: profile!.uid });
      else {
        const ref = await addDoc(itemsCol(project.id, MOD), { ...data, projectId: project.id, module: MOD, createdBy: profile!.uid, createdAt: serverTimestamp() });
        id = ref.id;
        for (const a of out) if (a.taskId) updateDoc(doc(itemsCol(project.id, 'tasks'), a.taskId), { meetingId: ref.id }).catch(() => {});
      }
      toast(failed ? `Đã lưu biên bản; ${failed} việc chưa tạo được (cần quyền Thêm ở Giao việc)` : 'Đã lưu biên bản họp', failed ? 'err' : 'ok');
      if (then) onPrint({ ...(data as Meeting), id: id!, createdBy: f.createdBy ?? profile!.uid }, then === 'blank');
      onClose();
    } catch (e: any) { toast(e.code === 'permission-denied' ? 'Không có quyền lập biên bản họp' : e.message, 'err'); } finally { setBusy(false); }
  }

  const userOpt = (u: string) => <option key={u} value={u}>{users[u]?.displayName ?? u} ({roleDef(project.members[u])?.short})</option>;

  return (
    <Modal open wide onClose={onClose} title={`${f.id ? 'Sửa' : 'Lập'} biên bản họp hiện trường · ${no}`}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Hủy</Button>
        <Button variant="secondary" loading={busy} onClick={() => save('blank')} title="Lưu rồi in biên bản trống để viết tay"><Printer className="h-4 w-4" />Lưu & in trống</Button>
        <Button variant="secondary" loading={busy} onClick={() => save('print')}><Printer className="h-4 w-4" />Lưu & in</Button>
        <Button loading={busy} onClick={() => save()}>Lưu biên bản</Button>
      </>}>
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-6">
          <div className="sm:col-span-2"><label className="label">Ngày họp *</label><input type="date" className="input" value={f.date ?? ''} onChange={(e) => set('date', e.target.value)} /></div>
          <div><label className="label">Bắt đầu</label><input type="time" className="input" value={f.time ?? ''} onChange={(e) => set('time', e.target.value)} /></div>
          <div><label className="label">Kết thúc</label><input type="time" className="input" value={f.endTime ?? ''} onChange={(e) => set('endTime', e.target.value)} /></div>
          <div className="sm:col-span-2"><label className="label">Chủ trì (ký cuối biên bản)</label>
            <select className="input" value={f.chairUid ?? ''} onChange={(e) => set('chairUid', e.target.value)}>
              <option value="">— Chỉ huy trưởng / Chỉ huy phó —</option>{chairs.map(userOpt)}
            </select></div>
          <div className="sm:col-span-4"><label className="label">Địa điểm họp</label><input className="input" value={f.place ?? ''} onChange={(e) => set('place', e.target.value)} placeholder={DEFAULT_PLACE} /></div>
          <div className="sm:col-span-2"><label className="label">Nơi lập (dòng ngày tháng)</label><input className="input" value={f.city ?? ''} onChange={(e) => set('city', e.target.value)} placeholder={DEFAULT_CITY} /></div>
        </div>
        <p className="-mt-3 text-xs text-slate-500">Dự án, địa chỉ{f.date ? `, ${isoWeek(f.date).label.toLowerCase()}` : ''} và Ban chỉ huy tự in theo thông tin dự án. Giờ để trống thì bản in để dòng chấm.</p>

        {legacy ? (
          <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
            <p className="text-sm text-amber-800">Biên bản lập theo mẫu cũ – vẫn in theo mẫu mới với nội dung gộp chung. <button className="font-medium underline" onClick={() => set('sessions', [])}>Chuyển sang nhập theo từng hệ</button></p>
            <div><label className="label">Thành phần tham dự</label><textarea className="input min-h-[60px]" value={f.attendees ?? ''} onChange={(e) => set('attendees', e.target.value)} /></div>
            <div><label className="label">Nội dung</label><textarea className="input min-h-[100px]" value={f.content ?? ''} onChange={(e) => set('content', e.target.value)} /></div>
            <div><label className="label">Kết luận (in ở Thông báo chung nếu chưa có thông báo)</label><textarea className="input min-h-[60px]" value={f.conclusion ?? ''} onChange={(e) => set('conclusion', e.target.value)} /></div>
          </div>
        ) : (
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <div className="flex-1"><p className="text-sm font-semibold">Các phiên họp theo hệ</p><p className="text-xs text-slate-500">Mỗi hệ: giám sát (cán bộ kỹ thuật hiện trường) và đội trưởng ký ngay sau phiên. Nội dung có thể để trống để viết tay.</p></div>
              {freeSys.length > 0 && <>
                <select className="input w-auto" value="" onChange={(e) => e.target.value && addSess(e.target.value)}>
                  <option value="">+ Thêm hệ…</option>{freeSys.map((s) => <option key={s}>{s}</option>)}
                </select>
                <Button size="sm" variant="secondary" onClick={() => set('sessions', sortSessions([...(ss ?? []), ...freeSys.filter((s) => s !== 'Khác').map((sys) => ({ id: uid(), sys, sup: '', team: '', leader: '', items: [''] }))]))}>Thêm tất cả hệ</Button>
              </>}
            </div>
            {!ss!.length && <p className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-sm text-slate-400">Chưa có phiên nào – chọn hệ ở trên.</p>}
            <div className="space-y-3">
              {sortSessions(ss!).map((s, i) => (
                <div key={s.id} className="rounded-lg border border-slate-200">
                  <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
                    <b className="text-sm">Phiên {i + 1}: Hệ {s.sys}</b><span className="flex-1" />
                    <button className="text-slate-400 hover:text-rose-600" title="Bỏ hệ này" onClick={() => (!s.items.some((x) => x.trim()) || confirm(`Bỏ phiên hệ ${s.sys} và nội dung đã nhập?`)) && set('sessions', ss!.filter((x) => x.id !== s.id))}><Trash2 className="h-4 w-4" /></button>
                  </div>
                  <div className="space-y-3 p-3">
                    <div className="grid gap-2 sm:grid-cols-3">
                      <div><label className="label">Cán bộ giám sát</label>
                        <select className="input" value={s.sup ?? ''} onChange={(e) => setSess(s.id, { sup: e.target.value })}>
                          <option value="">— Chọn —</option>{supervisors.map(userOpt)}
                          {s.sup && !supervisors.includes(s.sup) && userOpt(s.sup)}
                        </select>
                        {!supervisors.length && <p className="mt-1 text-xs text-amber-700">Dự án chưa có ai vai trò Kỹ thuật hiện trường.</p>}</div>
                      <div><label className="label">Tổ đội</label>
                        <select className="input" value={s.team ?? ''} onChange={(e) => { const t = teams.find((x) => x.name === e.target.value); setSess(s.id, { team: e.target.value, leader: t?.leader || s.leader || '' }); }}>
                          <option value="">— Chọn tổ đội —</option>{teams.map((t) => <option key={t.id} value={t.name}>{t.name}{t.leader ? ` – ${t.leader}` : ''}</option>)}
                          {s.team && !teams.some((t) => t.name === s.team) && <option value={s.team}>{s.team}</option>}
                        </select></div>
                      <div><label className="label">Đội trưởng</label><input className="input" value={s.leader ?? ''} onChange={(e) => setSess(s.id, { leader: e.target.value })} placeholder="Tự điền theo tổ đội" /></div>
                    </div>
                    <div><label className="label">Nội dung (gạch đầu dòng – Enter để thêm ý)</label>
                      <ItemList items={s.items} onChange={(v) => setSess(s.id, { items: v })} placeholder="VD: Hoàn thành kéo cáp trục tầng 5 – 8…" /></div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div><p className="mb-1 text-sm font-semibold">Thông báo chung</p>
          <ItemList items={f.notices ?? []} onChange={(v) => set('notices', v)} placeholder="VD: Các tổ đội bố trí đủ nhân lực theo kế hoạch tuần tới…" /></div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <div><p className="text-sm font-semibold">Việc sau họp <span className="font-normal text-slate-400">(không in)</span></p><p className="text-xs text-slate-500">Mỗi việc tự tạo thành Giao việc cho người thực hiện.</p></div>
            <Button size="sm" variant="secondary" onClick={() => set('actions', [...acts, { id: uid(), text: '', who: '', due: '' }])}><Plus className="h-3.5 w-3.5" />Thêm việc</Button>
          </div>
          <div className="space-y-2">
            {acts.map((a, i) => (
              <div key={a.id} className="grid gap-2 sm:grid-cols-[2fr_1fr_150px_auto]">
                <input className="input" placeholder="Nội dung việc" value={a.text} onChange={(e) => setAct(i, { text: e.target.value })} />
                <select className="input" value={a.who} onChange={(e) => setAct(i, { who: e.target.value })}>
                  <option value="">— Người thực hiện —</option>
                  {members.map(userOpt)}
                </select>
                <input type="date" className="input" value={a.due} onChange={(e) => setAct(i, { due: e.target.value })} />
                <button className="px-2 text-slate-400 hover:text-rose-600 disabled:opacity-30" disabled={!!a.taskId} title={a.taskId ? 'Đã tạo việc – xóa ở Giao việc' : 'Xóa'} onClick={() => set('actions', acts.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
          </div>
        </div>
        <div><label className="label">Bản ký (ảnh chụp / scan biên bản đã ký) và tài liệu họp</label>
          <FieldInput field={{ key: 'files', label: 'File', type: 'files' }} value={f.files ?? []} onChange={(v) => set('files', v)} project={project} moduleKey={MOD} /></div>
      </div>
    </Modal>
  );
}

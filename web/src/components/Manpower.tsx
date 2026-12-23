/** Nhân lực từng hệ: thẻ ở Tổng quan dự án, thanh nhắc cán bộ hiện trường, cửa sổ báo nhanh đầu giờ */
import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { BellRing, CalendarPlus, Clock, Plus, Trash2, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { SYSTEMS } from '../config/modules';
import { useGlobal } from '../lib/hooks';
import { DEFAULT_DUE, REPORT_ROLES, counted, downloadIcs, dueOf, googleCal, isWorkday, mins, nowMins, saveManpower, useManpowerDue, useTick, useWeekReports, type DayRep, type Entry } from '../lib/manpower';
import { sysOrder } from '../lib/meetingPrint';
import { can, moduleEnabled } from '../lib/permissions';
import { fmtDate, fmtNum } from '../lib/format';
import { todayStr } from '../lib/schedule';
import type { Project } from '../lib/types';
import { Button, Modal, Spinner, toast } from './ui';

const hm = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '');
const sumOf = (rs: DayRep[]) => rs.reduce((s, r) => s + (r.labor ?? 0), 0);

// ---------------- thẻ Tổng quan dự án ----------------
export function ManpowerCard({ project }: { project: Project }) {
  const { profile, perms, users } = useAuth(), { days, reps } = useWeekReports(project.id), t = todayStr();
  const [day, setDay] = useState(t), [open, setOpen] = useState(false); useTick();
  const all = (reps ?? []).filter(counted), at = (d: string, s?: string) => all.filter((r) => r.date === d && (s === undefined || (r.sys || 'Chưa chọn hệ') === s));
  const systems = [...new Set(all.map((r) => r.sys || 'Chưa chọn hệ'))].sort((a, b) => sysOrder(a) - sysOrder(b) || a.localeCompare(b, 'vi')), now = at(day), total = sumOf(now), max = Math.max(1, ...systems.map((s) => sumOf(at(day, s))));
  const prevDay = [...days].reverse().find((d) => d < day && at(d).length), diff = prevDay ? total - sumOf(at(prevDay)) : null, due = dueOf(project), late = nowMins() >= mins(due);
  const waiting = day === t && isWorkday(t) ? Object.entries(project.members ?? {}).filter(([u, r]) => REPORT_ROLES.includes(r) && !now.some((x) => x.createdBy === u)).map(([u]) => users[u]?.displayName ?? '') : [];
  const canReport = can(profile, project, perms, 'dailyReports', 'create'), didToday = (reps ?? []).some((r) => r.date === t && r.createdBy === profile?.uid && counted(r)), week = days.slice(1);
  return (
    <section className="card">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-4"><div className="min-w-[180px] flex-1"><h2 className="font-semibold">Nhân lực từng hệ</h2><p className="text-xs text-slate-500">Theo báo cáo ngày. Bấm vào ngày ở bảng dưới để xem lại.</p></div>
        {canReport && <Button size="sm" variant={didToday || !REPORT_ROLES.includes(project.members?.[profile!.uid] ?? '') ? 'secondary' : undefined} onClick={() => setOpen(true)}><Users className="h-3.5 w-3.5" />{didToday ? 'Sửa nhân lực hôm nay' : 'Báo nhân lực hôm nay'}</Button>}</div>
      {!reps ? <Spinner /> : <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-baseline gap-x-3"><p className="text-3xl font-semibold">{fmtNum(total)} <span className="text-base font-normal text-slate-600">người {day === t ? 'hôm nay' : `ngày ${fmtDate(day)}`}</span></p>{now.length > 0 && diff !== null && <p className="text-sm text-slate-600">{diff === 0 ? 'Bằng' : `${diff > 0 ? 'Tăng' : 'Giảm'} ${Math.abs(diff)} người so với`} ngày {fmtDate(prevDay)}</p>}</div>
        {waiting.length > 0 && <p className={clsx('rounded-lg px-3 py-2 text-sm', late ? 'bg-rose-50 text-rose-800' : 'bg-amber-50 text-amber-900')}>{late ? `Đã quá ${due}, chưa báo` : `Chưa báo (hạn ${due})`}: {waiting.join(', ')}</p>}
        {!systems.length ? <p className="py-2 text-sm text-slate-500">Chưa có số liệu trong 7 ngày qua. Cán bộ hiện trường bấm "Báo nhân lực hôm nay" để bắt đầu.</p> : <>
          <ul className="space-y-3">{systems.map((s) => { const rs = at(day, s), n = sumOf(rs), teams = new Map<string, number>(); rs.forEach((r) => (r.crew ?? []).forEach((c) => Number(c.n) > 0 && teams.set(c.team || 'Chưa ghi tổ', (teams.get(c.team || 'Chưa ghi tổ') ?? 0) + Number(c.n)))); return (
            <li key={s} className="grid grid-cols-[minmax(90px,150px)_1fr_auto] items-center gap-x-3 text-sm"><span className="truncate font-medium" title={s}>{s}</span><span className="h-3 rounded bg-slate-100"><span className="block h-full rounded bg-brand-500" style={{ width: `${(n / max) * 100}%` }} /></span><b className="min-w-[70px] text-right tabular-nums">{!rs.length ? <span className="font-normal text-slate-500">Chưa báo</span> : n ? fmtNum(n) : <span className="font-normal text-slate-500">Nghỉ</span>}</b>
              {teams.size > 0 && <span className="col-span-2 col-start-2 text-xs text-slate-600">{[...teams].map(([k, v]) => `${k}: ${v}`).join(', ')} · {[...new Set(rs.map((r) => users[r.createdBy]?.displayName))].join(', ')}{rs[0].crewAt && ` báo lúc ${hm(rs[0].crewAt)}`}</span>}</li>); })}</ul>
          <div className="overflow-x-auto"><table className="w-full text-sm tabular-nums"><thead><tr><th className="py-1.5 pr-2 text-left text-xs font-medium text-slate-500">7 ngày qua</th>{week.map((d) => <th key={d} className="p-0"><button onClick={() => setDay(d)} aria-pressed={day === d} className={clsx('w-full whitespace-nowrap rounded-t-lg px-2 py-1.5 text-xs font-medium', day === d ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100')}>{d === t ? 'Hôm nay' : `${d.slice(8)}/${d.slice(5, 7)}`}</button></th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">{systems.map((s) => <tr key={s}><td className="max-w-[140px] truncate py-1.5 pr-2">{s}</td>{week.map((d) => { const rs = at(d, s); return <td key={d} className={clsx('px-2 py-1.5 text-center', day === d && 'bg-brand-50')}>{rs.length ? sumOf(rs) : <span className="text-slate-300">–</span>}</td>; })}</tr>)}<tr className="font-semibold"><td className="py-1.5 pr-2">Tổng</td>{week.map((d) => <td key={d} className={clsx('px-2 py-1.5 text-center', day === d && 'bg-brand-50')}>{at(d).length ? sumOf(at(d)) : <span className="font-normal text-slate-300">–</span>}</td>)}</tr></tbody></table></div></>}
      </div>}
      {open && reps && <ManpowerModal project={project} reps={reps} onClose={() => setOpen(false)} />}
    </section>
  );
}

// ---------------- báo nhanh ----------------
function ManpowerLoader({ project, onClose }: { project: Project; onClose: () => void }) { const { reps } = useWeekReports(project.id); return reps ? <ManpowerModal project={project} reps={reps} onClose={onClose} /> : null; }
function ManpowerModal({ project, reps, onClose }: { project: Project; reps: DayRep[]; onClose: () => void }) {
  const { profile } = useAuth(), me = profile!.uid, t = todayStr(), teams = useGlobal<{ id: string; name: string; proj?: string }>('teams') ?? [];
  const mine = reps.filter((r) => r.createdBy === me && r.sys), today = mine.filter((r) => r.date === t && (counted(r) || (r.labor ?? 0) > 0)), lastD = mine.filter((r) => r.date < t && counted(r)).map((r) => r.date).sort().pop(), src = today.length ? today : mine.filter((r) => r.date === lastD);
  const [rows, setRows] = useState<Entry[]>(() => { const x = src.flatMap((r) => (r.crew?.length ? r.crew : [{ team: '', n: 0 }]).map((c) => ({ sys: r.sys!, team: c.team, n: String(c.n) }))); return x.length ? x : [{ sys: '', team: '', n: '' }]; });
  const [busy, setBusy] = useState(false), set = (i: number, p: Partial<Entry>) => setRows(rows.map((r, k) => (k === i ? { ...r, ...p } : r))), total = rows.reduce((s, r) => s + (Number(r.n) || 0), 0);
  async function save() {
    const xs = rows.filter((r) => r.sys || r.team || r.n);
    if (!xs.length) return toast('Nhập ít nhất một hệ', 'err'); if (xs.some((r) => !r.sys)) return toast('Chọn hệ cho từng dòng', 'err');
    const bad = xs.find((r) => r.n.trim() === '' || !Number.isInteger(Number(r.n)) || Number(r.n) < 0); if (bad) return toast(`Hệ ${bad.sys}: nhập số người (nghỉ thì ghi 0)`, 'err'); const nt = xs.find((r) => Number(r.n) > 0 && !r.team.trim()); if (nt) return toast(`Hệ ${nt.sys}: ghi tên tổ đội`, 'err');
    // hệ đã báo mà bị bỏ khỏi bảng thì ghi 0
    const gone = today.filter((r) => ['Nháp', 'Trả lại'].includes(r.status) && !xs.some((x) => x.sys === r.sys)).map((r) => r.sys!);
    const list = [...new Set([...xs.map((r) => r.sys), ...gone])].map((sys) => { const crew = xs.filter((r) => r.sys === sys && Number(r.n) > 0).map((r) => ({ team: r.team.trim(), n: Number(r.n) })); return { sys, crew, off: !crew.length }; });
    setBusy(true);
    try { const locked = await saveManpower(project, me, reps, list); if (locked.length) toast(`Hệ ${locked.join(', ')} đã gửi duyệt nên không sửa ở đây`, 'err'); else toast('Đã báo nhân lực. Cuối ngày viết tiếp công việc và ảnh ở Báo cáo ngày.'); onClose(); }
    catch (e: any) { toast(e.code === 'permission-denied' ? 'Bạn không có quyền lập báo cáo ngày' : e.message, 'err'); } finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={`Báo nhân lực ngày ${fmtDate(t)}`} footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={busy} onClick={save}>Báo {total} người</Button></>}>
      <div className="space-y-4"><p className="text-sm text-slate-600">{project.name}.{!today.length && lastD ? ` Đã điền sẵn theo ngày ${fmtDate(lastD)}, bạn chỉ cần sửa số.` : ''} Hệ nào nghỉ thì ghi 0.</p>
        <datalist id="mp-t">{teams.filter((x) => !x.proj || x.proj === project.id).map((x) => <option key={x.id} value={x.name} />)}</datalist>
        <div className="space-y-2">{rows.map((r, i) => <div key={i} className="grid grid-cols-[1fr_1fr_76px_auto] gap-2"><select aria-label={`Hệ ${i + 1}`} className="input" value={r.sys} onChange={(e) => set(i, { sys: e.target.value })}><option value="">Chọn hệ</option>{[...new Set([...SYSTEMS, ...(r.sys ? [r.sys] : [])])].map((s) => <option key={s}>{s}</option>)}</select><input aria-label={`Tổ đội ${i + 1}`} className="input" list="mp-t" placeholder="Tổ đội" value={r.team} onChange={(e) => set(i, { team: e.target.value })} /><input aria-label={`Số người ${i + 1}`} inputMode="numeric" className="input text-right" placeholder="Người" value={r.n} onChange={(e) => set(i, { n: e.target.value })} /><button aria-label="Bỏ dòng" className="px-1 text-slate-400 hover:text-rose-600" onClick={() => setRows(rows.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" /></button></div>)}</div>
        <Button size="sm" variant="secondary" onClick={() => setRows([...rows, { sys: rows[rows.length - 1]?.sys ?? '', team: '', n: '' }])}><Plus className="h-3.5 w-3.5" />Thêm tổ đội, hệ</Button>
        <RemindMe due={dueOf(project)} /></div>
    </Modal>
  );
}
const hasNoti = () => typeof Notification !== 'undefined';
function RemindMe({ due }: { due: string }) {
  const [st, setSt] = useState(hasNoti() ? Notification.permission : 'denied');
  return <div className="rounded-xl bg-slate-50 p-3 text-sm"><p className="font-medium">Nhắc tôi mỗi sáng</p><p className="mb-2 text-xs text-slate-600">Lịch điện thoại đổ chuông cả khi không mở app. Thông báo trình duyệt chỉ hiện khi app đang mở.</p><div className="flex flex-wrap gap-2">
    <a className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50" href={googleCal(due)} target="_blank" rel="noreferrer"><CalendarPlus className="h-3.5 w-3.5" />Thêm vào Google Calendar</a><Button size="sm" variant="secondary" onClick={() => downloadIcs(due)}><CalendarPlus className="h-3.5 w-3.5" />Lịch iPhone, Outlook</Button>
    {st === 'default' ? <Button size="sm" variant="secondary" onClick={async () => setSt(await Notification.requestPermission())}><BellRing className="h-3.5 w-3.5" />Bật thông báo trình duyệt</Button> : st === 'granted' && <span className="inline-flex items-center gap-1 text-xs text-emerald-800"><BellRing className="h-3.5 w-3.5" />Đã bật thông báo trình duyệt</span>}</div></div>;
}

// ---------------- thanh nhắc trên mọi trang ----------------
const KEY = 'ceme-nhac-nhan-luc';
export function ManpowerReminder({ projects }: { projects: Project[] | null }) {
  const list = useManpowerDue(projects), [open, setOpen] = useState<Project | null>(null), now = nowMins(), t = todayStr();
  // thông báo trình duyệt: trước hạn 30 phút và đúng hạn, mỗi mốc một lần
  useEffect(() => {
    if (!list.length || !hasNoti() || Notification.permission !== 'granted') return;
    for (const p of list) for (const [k, at] of [['het', mins(dueOf(p))], ['truoc', mins(dueOf(p)) - 30]] as const) if (now >= at && now < at + 30) {
      const id = `${t}:${p.id}:${k}`; try { const seen: string[] = JSON.parse(localStorage.getItem(KEY) ?? '[]'); if (seen.includes(id)) continue; localStorage.setItem(KEY, JSON.stringify([...seen, id].slice(-30))); const n = new Notification(k === 'het' ? 'Đến hạn báo nhân lực' : 'Nhớ báo nhân lực', { body: `${p.name}: báo số người từng hệ trước ${dueOf(p)}`, tag: id, icon: '/favicon.png' }); n.onclick = () => { window.focus(); setOpen(p); }; } catch { /* một số điện thoại không hỗ trợ */ }
    }
  });
  return <>{now >= 360 && list.map((p) => { const left = mins(dueOf(p)) - now, late = left <= 0; return (
    <div key={p.id} role="status" className={clsx('no-print flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-6 py-2 text-sm', late ? 'border-rose-200 bg-rose-50 text-rose-900' : 'border-amber-200 bg-amber-50 text-amber-900')}><Clock className="h-4 w-4" /><span className="min-w-[200px] flex-1"><b>{p.name}</b>: {late ? `đã quá ${dueOf(p)}, bạn chưa báo nhân lực hôm nay` : `báo nhân lực từng hệ trước ${dueOf(p)}, còn ${left >= 60 ? `${Math.floor(left / 60)} giờ ${left % 60} phút` : `${left} phút`}`}</span><Button size="sm" onClick={() => setOpen(p)}>Báo nhân lực</Button></div>); })}
    {open && <ManpowerLoader project={open} onClose={() => setOpen(null)} />}</>;
}
export const manpowerOn = (p: Project) => !p.office && moduleEnabled(p, 'dailyReports');
export { DEFAULT_DUE };

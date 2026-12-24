/** Chuông thông báo: chấm công, tăng ca, đơn nghỉ phép (chờ duyệt / để biết), luân chuyển vật tư, cấp phát thiết bị và sinh nhật */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { Bell, CalendarX2, Check, Clock, MapPin, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { S, S_COLOR, errText, hm, otHours, type Att, type Leave } from '../lib/attendance';
import { BirthdayRow, useBirthdayNotices } from './BirthdayNotices';
import { AnnounceRow, type AnnState } from './Announcements';
import type { Flow } from '../lib/flows';
import { FlowRow } from './FlowUi';
import { useDecide, type Notice } from '../lib/useAttendance';
import { fmtDate } from '../lib/format';
import type { Project } from '../lib/types';
import { Avatar, Badge, Button, Modal, toast } from './ui';

export const leaveText = (l: Leave) => `${l.type}: ${fmtDate(l.from)}${l.to !== l.from ? ` – ${fmtDate(l.to)}` : ''}${l.half ? ` (${l.half.toLowerCase()})` : ''}, ${String(l.days).replace('.', ',')} ngày`;
export const offPunches = (a: Att) => ([['Vào', a.ci], ['Ra', a.co]] as const).filter(([, p]) => p?.kind === 'off').map(([n, p]) => ({ n, p: p! }));

/** nút Duyệt / Từ chối dùng chung */
export function DecideButtons({ project, kind, r }: { project: Project; kind: 'att' | 'leave'; r: Att | Leave }) {
  const { decide } = useDecide(project); const [busy, setBusy] = useState(false);
  const go = async (st: string, note = '') => { setBusy(true); try { await decide(kind, r, st, note); toast(st); } catch (e) { toast(errText(e), 'err'); } finally { setBusy(false); } };
  return <div className="flex shrink-0 gap-1.5"><Button size="sm" variant="secondary" className="text-rose-600" disabled={busy} onClick={() => { const n = prompt('Lý do từ chối'); if (n?.trim()) go(S.no, n.trim()); }}><X className="h-3.5 w-3.5" />Từ chối</Button><Button size="sm" disabled={busy} onClick={() => go(S.yes)}><Check className="h-3.5 w-3.5" />Duyệt</Button></div>;
}

/** một dòng mô tả tăng ca */
export const OtLine = ({ r }: { r: Att }) => (r.ot ? <p className="mt-0.5"><Clock className="mr-1 inline h-3.5 w-3.5 text-slate-400" />Tăng ca {otHours(r.otStatus === S.yes ? r.otMins ?? r.ot.mins : r.ot.mins)} giờ{r.otStatus === S.yes && r.otMins !== undefined && r.otMins !== r.ot.mins ? ` (đề nghị ${otHours(r.ot.mins)})` : ''}: {r.ot.reason} <Badge className={S_COLOR[r.otStatus ?? S.wait]}>{r.otStatus}</Badge>{r.otStatus !== S.wait && r.otNote ? <span className="text-slate-500"> {r.otNote}</span> : null}</p> : null);

/** duyệt tăng ca: sửa được số giờ (chỉ giảm) trước khi duyệt */
export function OtDecide({ project, r }: { project: Project; r: Att }) {
  const { decideOt } = useDecide(project), max = r.ot!.mins / 60; const [h, setH] = useState(String(Math.round(max * 100) / 100)), [busy, setBusy] = useState(false);
  useEffect(() => setH(String(Math.round(max * 100) / 100)), [max]);
  const go = async (st: string, m: number, note = '') => { setBusy(true); try { await decideOt(r, st, m, note); toast(st === S.yes ? `Đã duyệt ${otHours(m)} giờ tăng ca` : st); } catch (e) { toast(errText(e), 'err'); } finally { setBusy(false); } };
  const ok = () => { const m = Math.round(Number(h.replace(',', '.')) * 60); if (!(m > 0)) return toast('Nhập số giờ lớn hơn 0, hoặc bấm Từ chối', 'err'); if (m > r.ot!.mins + 1) return toast(`Không vượt số giờ đề nghị (${otHours(r.ot!.mins)})`, 'err'); go(S.yes, Math.min(m, r.ot!.mins)); };
  return <div className="flex shrink-0 items-center gap-1.5"><input aria-label="Số giờ duyệt" inputMode="decimal" className="input !w-16 !py-1 text-right" value={h} onChange={(e) => setH(e.target.value)} /><span className="text-xs text-slate-500">giờ</span>
    <Button size="sm" variant="secondary" className="text-rose-600" disabled={busy} onClick={() => { const n = prompt('Lý do từ chối tăng ca'); if (n?.trim()) go(S.no, 0, n.trim()); }}><X className="h-3.5 w-3.5" />Từ chối</Button><Button size="sm" disabled={busy} onClick={ok}><Check className="h-3.5 w-3.5" />Duyệt</Button></div>;
}

export function NoticeRow({ n, onGo }: { n: Notice; onGo?: () => void }) {
  const { users, profile } = useAuth(), { seen } = useDecide(n.p), who = users[n.r.createdBy], mine = n.r.createdBy === profile?.uid;
  return (
    <div className="flex flex-wrap items-start gap-3 px-4 py-3">
      <Avatar name={who?.displayName} src={who?.photoURL} size={32} />
      <div className="min-w-[200px] flex-1 text-sm">
        <p><b>{mine ? 'Của bạn' : who?.displayName}</b> <span className="text-slate-500">· {n.p.code}</span> {(n.kind === 'leave' || (n.kind === 'att' && offPunches(n.r).length > 0)) && <Badge className={S_COLOR[n.r.status]}>{n.r.status}</Badge>}{n.kind === 'ot' && <span className="text-slate-500">{fmtDate(n.r.date)}, ra ca {hm(n.r.co?.at)}</span>}</p>
        {n.kind === 'ot' ? <OtLine r={n.r} /> : n.kind === 'leave' ? <><p className="mt-0.5 flex items-center gap-1"><CalendarX2 className="h-3.5 w-3.5 text-slate-400" />{leaveText(n.r)}</p><p className="text-slate-500">Lý do: {n.r.reason}</p></>
          : <>{offPunches(n.r).map((x) => <p key={x.n} className="mt-0.5"><MapPin className="mr-1 inline h-3.5 w-3.5 text-slate-400" />{x.n} ca {x.p.net ? 'bằng vị trí mạng' : 'ngoài dự án'} {hm(x.p.at)} ngày {fmtDate(n.r.date)}: {x.p.reason}</p>)}{!n.decide && n.r.ot && <><OtLine r={n.r} /><p className="text-xs text-slate-500">Ngày {fmtDate(n.r.date)}</p></>}</>}
        {n.kind !== 'ot' && n.r.status !== S.wait && n.r.decidedBy && <p className="text-slate-500">{users[n.r.decidedBy]?.displayName}{n.r.decideNote ? `: ${n.r.decideNote}` : ''}</p>}
        <Link to={`/projects/${n.p.id}/timesheets?v=${n.kind === 'leave' ? 'leave' : n.decide ? 'track' : 'punch'}`} onClick={onGo} className="text-xs font-medium text-brand-600 hover:underline">Mở trong dự án</Link>
      </div>
      {n.kind === 'ot' ? <OtDecide project={n.p} r={n.r} /> : n.decide ? <DecideButtons project={n.p} kind={n.kind} r={n.r} /> : <Button size="sm" variant="secondary" onClick={() => seen(n.kind, n.r.id).catch((e) => toast(errText(e), 'err'))}>Đã xem</Button>}
    </div>
  );
}

export function NoticeBell({ list, flows, ann, dark }: { list: Notice[]; flows: Flow[]; ann: AnnState; dark?: boolean }) {
  const [open, setOpen] = useState(false), bd = useBirthdayNotices(), total = list.length + bd.list.length + flows.length + ann.list.length;
  return (
    <>
      <button aria-label={`Thông báo${total ? `: ${total} mục` : ''}`} title="Thông báo" onClick={() => setOpen(true)} className={clsx('relative rounded-lg p-2', dark ? 'text-slate-300 hover:bg-white/10' : 'text-slate-600 hover:bg-slate-100')}>
        <Bell className="h-5 w-5" />{total > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-rose-600 px-1 text-center text-[11px] font-semibold leading-[18px] text-white">{total > 99 ? '99+' : total}</span>}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Thông báo"><div className="-mx-5 divide-y divide-slate-100 text-slate-800">{ann.list.map((a) => <AnnounceRow key={a.id} a={a} s={ann} />)}{flows.map((n) => <FlowRow key={n.key} n={n} onGo={() => setOpen(false)} />)}{bd.list.map((n) => <BirthdayRow key={n.key} n={n} onSeen={() => bd.mark(n.key)} onGo={() => setOpen(false)} />)}{total ? list.map((n) => <NoticeRow key={n.p.id + n.kind + n.r.id} n={n} onGo={() => setOpen(false)} />) : <p className="px-5 py-8 text-center text-sm text-slate-500">Không có thông báo mới.</p>}</div></Modal>
    </>
  );
}

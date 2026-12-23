import { Suspense, lazy, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { GeoPoint, addDoc, doc, query, runTransaction, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import clsx from 'clsx';
import { AlertTriangle, CalendarDays, CalendarX2, CheckCircle2, ChevronLeft, ChevronRight, Clock, Crosshair, Eye, LogIn, LogOut, MapPin, MapPinOff, Plus, Save, Settings, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { can, canManageProject } from '../../lib/permissions';
import { db } from '../../lib/firebase';
import { fmtDate } from '../../lib/format';
import { addDays, todayStr, uid as newId } from '../../lib/schedule';
import { PROJECT_ROLES, isOfficeRole, roleDef } from '../../config/roles';
import type { Project } from '../../lib/types';
import * as A from '../../lib/attendance';
import type { Att, Leave } from '../../lib/attendance';
import { usePosition, useQuery, useDecide } from '../../lib/useAttendance';
import { DecideButtons, OtDecide, OtLine, leaveText, offPunches } from '../../components/Notices';
import { Avatar, Badge, Button, EmptyState, Modal, Spinner, toast } from '../../components/ui';
import TimesheetPage, { CODES } from './TimesheetPage';

const MapView = lazy(() => import('../../components/MapView'));
const Map_ = (p: any) => <Suspense fallback={<div className={clsx('rounded-xl bg-slate-100', p.className ?? 'h-72')} />}><MapView {...p} /></Suspense>;
const S = A.S;
const mapLink = (p: { latitude: number; longitude: number }) => `https://www.google.com/maps?q=${p.latitude},${p.longitude}`;
const shiftMonth = (m: string, n: number) => { const d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const dowOf = (d: string) => ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][new Date(`${d}T00:00:00`).getDay()];

export default function AttendancePage({ project }: { project: Project }) {
  const { profile, perms } = useAuth();
  const [sp, setSp] = useSearchParams();
  const member = !!project.members?.[profile?.uid ?? ''], manage = canManageProject(profile, project), seeAll = can(profile, project, perms, 'timesheets', 'view');
  const tabs = [
    ...(member ? [{ k: 'punch', label: 'Chấm công', icon: MapPin }] : []), { k: 'leave', label: 'Đơn nghỉ phép', icon: CalendarX2 },
    ...(seeAll ? [{ k: 'track', label: 'Theo dõi', icon: Eye }] : []), { k: 'month', label: 'Bảng công tháng', icon: CalendarDays }, ...(manage ? [{ k: 'set', label: 'Cài đặt', icon: Settings }] : []),
  ];
  const v = tabs.find((t) => t.k === sp.get('v'))?.k ?? tabs[0].k;
  return (
    <div className="space-y-4">
      <div className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">{tabs.map((t) => <button key={t.k} onClick={() => setSp({ v: t.k })} className={clsx('flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm', v === t.k ? 'bg-white font-medium text-brand-700 shadow-sm' : 'text-slate-600 hover:text-slate-900')}><t.icon className="h-4 w-4" />{t.label}</button>)}</div>
      {!project.office && (v === 'punch' || v === 'leave') && isOfficeRole(project.members?.[profile?.uid ?? '']) && <p className="rounded-lg bg-blue-50 px-4 py-2.5 text-sm text-blue-900">Bạn là cán bộ văn phòng: hằng ngày chấm công và làm đơn nghỉ ở <b>Văn phòng công ty</b>. Chỉ chấm ở đây khi trực tiếp làm việc tại công trường này.</p>}
      {v === 'punch' && <PunchTab project={project} />}
      {v === 'leave' && <LeaveTab project={project} member={member} seeAll={seeAll} />}
      {v === 'track' && <TrackTab project={project} />}
      {v === 'month' && <TimesheetPage project={project} />}
      {v === 'set' && <SettingsTab project={project} />}
    </div>
  );
}

// ===================== CHẤM CÔNG =====================
const REASONS = ['Họp tại công ty', 'Làm việc với chủ đầu tư / TVGS', 'Đi nhận, kiểm tra vật tư', 'Nghiệm thu tại nhà máy', 'Hỗ trợ dự án khác'];

function PunchTab({ project }: { project: Project }) {
  const { profile, userList } = useAuth(), me = profile!.uid, cfg = A.attOf(project), hasSite = Object.keys(cfg.sites).length > 0;
  const [now, setNow] = useState(new Date()); useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  const [month, setMonth] = useState(todayStr().slice(0, 7)), [ask, setAsk] = useState<{ off: boolean; ot: number; net: boolean } | null>(null), [busy, setBusy] = useState(false);
  const { pos, busy: locating, err, start } = usePosition(); useEffect(() => { start(); }, []);
  const today = todayStr(), yest = addDays(today, -1);
  const recent = useQuery<Att>(() => query(A.attCol(project.id), where('createdBy', '==', me), where('date', 'in', [today, yest])), [project.id, me, today]);
  const list = useQuery<Att>(() => query(A.attCol(project.id), where('createdBy', '==', me), where('month', '==', month)), [project.id, me, month]);
  const night = recent?.find((r) => r.date === yest && !r.co && now.getHours() < 6);
  const cur = night ?? recent?.find((r) => r.date === today), near = pos && hasSite ? A.nearest(cfg, pos.pt) : null;
  const weak = !!pos && pos.acc > cfg.maxAcc, inside = !!near?.inside && !weak;

  const otNow = cur && project.att ? A.otMinutes(cur.date, cur.ci?.at, cfg, now) : 0;
  /** bấm nút: ngoài phạm vi hoặc quá ca thì hỏi thêm, còn lại ghi luôn */
  const press = (away: boolean) => (away || otNow > 0 ? setAsk({ off: away, ot: otNow, net: away && weak }) : punch());
  async function punch(reason = '', place = '', ot?: { mins: number; reason: string }) {
    if (!pos) return; if (!navigator.onLine) return toast('Đang mất mạng, chưa chấm công được', 'err');
    if (Date.now() - pos.t > 120000) { start(); return toast('Vị trí đã cũ, đang định vị lại. Bấm lại sau vài giây.', 'err'); }
    if (cur?.co && !confirm(`Bạn đã ra ca lúc ${A.hm(cur.co.at)}. Ghi lại giờ ra mới?`)) return;
    setBusy(true);
    try {
      const p = { at: serverTimestamp(), pt: pos.pt, acc: pos.acc, dist: near ? Math.round(near.dist) : -1, siteName: near?.name ?? '', ...(reason ? { kind: 'off', reason, place, net: weak } : { kind: 'site', site: near!.id }) };
      const to = [...new Set([...(reason ? A.receivers(project, userList, me, 'off') : []), ...(ot ? A.receivers(project, userList, me, 'ot') : [])])];
      const date = cur?.date ?? today, ref = doc(A.attCol(project.id), `${me}_${date}`);
      // giao dịch: bắt buộc có mạng, không ghi đè lượt vào ca đã có
      await runTransaction(db, async (tx) => {
        const s = await tx.get(ref);
        if (!s.exists()) tx.set(ref, { createdBy: me, projectId: project.id, date, month: date.slice(0, 7), ci: p, status: reason ? S.wait : S.ok, notify: to, unread: to, createdAt: serverTimestamp() });
        else { const o = s.data() as Att; tx.update(ref, { co: p, ...(reason ? { status: S.wait } : {}), ...(ot ? { ot, otStatus: S.wait } : {}), ...(to.length ? { notify: [...new Set([...(o.notify ?? []), ...to])], unread: [...new Set([...(o.unread ?? []), ...to])] } : {}) }); }
      });
      setAsk(null); toast(reason || ot ? `Đã gửi ${A.approverLabel(project, me)} duyệt` : cur ? 'Đã ra ca' : 'Đã vào ca');
    } catch (e) { toast(A.errText(e), 'err'); } finally { setBusy(false); }
  }

  const verb = cur ? 'ra ca' : 'vào ca';
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(320px,400px)_1fr]">
      <div className="card space-y-4 p-5 text-center">
        <div><p className="text-4xl font-semibold tabular-nums tracking-tight">{now.toLocaleTimeString('vi-VN', { hour12: false })}</p><p className="text-sm text-slate-500">{dowOf(today)}, {fmtDate(today)} · Giờ làm {cfg.inAt} – {cfg.outAt}</p></div>
        <div className="grid grid-cols-2 gap-2 text-sm">{([['Vào ca', cur?.ci], ['Ra ca', cur?.co]] as const).map(([l, p]) => <div key={l} className={clsx('rounded-xl p-3', p ? 'bg-emerald-50' : 'bg-slate-50')}><p className="text-xs text-slate-500">{l}{night ? ' (ca hôm qua)' : ''}</p><p className="text-xl font-semibold tabular-nums">{p ? A.hm(p.at) : '--:--'}</p>{p && <p className="truncate text-xs text-slate-500">{A.whereOf(p)}</p>}</div>)}</div>
        {cur && cur.status !== S.ok && <p className="text-sm"><Badge className={A.S_COLOR[cur.status]}>{cur.status}</Badge>{cur.decideNote ? ` ${cur.decideNote}` : ''}</p>}

        <div className={clsx('rounded-xl border p-3 text-left text-sm', err ? 'border-rose-200 bg-rose-50 text-rose-800' : inside ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-900')} aria-live="polite">
          <div className="flex items-start gap-2">{inside ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" /> : err ? <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" /> : pos ? <MapPinOff className="mt-0.5 h-5 w-5 shrink-0" /> : <Crosshair className="mt-0.5 h-5 w-5 shrink-0 animate-pulse" />}
            <div className="flex-1">{err || (!pos ? 'Đang xác định vị trí của bạn…' : !hasSite ? 'Dự án chưa cài đặt vị trí chấm công. Báo Chỉ huy trưởng vào tab Cài đặt để thêm.'
              : weak ? <><b>Đang dùng vị trí theo mạng, sai số {A.fmtDist(pos.acc)}</b><br />Chưa đủ chính xác để chấm tự động (cần dưới {cfg.maxAcc} m). Bật Wi-Fi rồi định vị lại, dùng điện thoại, hoặc chấm bằng vị trí mạng để {A.approverLabel(project, me)} duyệt.</>
              : inside ? <><b>Trong phạm vi {near!.name}</b><br />Cách tâm {A.fmtDist(near!.dist)}, cho phép {A.fmtDist(near!.r)}</> : <><b>Ngoài phạm vi dự án</b><br />Cách {near!.name} {A.fmtDist(near!.dist)}, cho phép {A.fmtDist(near!.r)}</>)}
              {pos && <span className="text-xs opacity-70"> · sai số {pos.acc} m</span>}</div></div>
          <button className="mt-1 pl-7 text-xs font-medium underline disabled:opacity-50" disabled={locating} onClick={start}>{locating ? 'Đang định vị…' : 'Định vị lại'}</button>
        </div>

        <button disabled={!inside || busy || recent === null} onClick={() => press(false)} className={clsx('flex w-full items-center justify-center gap-2 rounded-2xl py-5 text-lg font-semibold text-white shadow-sm transition disabled:cursor-not-allowed disabled:bg-slate-300', cur ? 'bg-orange-600 hover:bg-orange-700' : 'bg-emerald-600 hover:bg-emerald-700')}>{cur ? <LogOut className="h-6 w-6" /> : <LogIn className="h-6 w-6" />}{cur ? (cur.co ? 'Ghi lại giờ ra' : 'Ra ca') : 'Vào ca'}</button>
        {otNow > 0 && <p className="text-sm text-orange-700">Đã quá giờ hết ca {cfg.outAt}. Ra ca bây giờ được đề nghị <b>{A.otHours(otNow)} giờ tăng ca</b>.</p>}
        {!inside && pos && <Button variant="secondary" className="w-full" disabled={busy || recent === null} onClick={() => press(true)}><MapPinOff className="h-4 w-4" />{weak ? 'Chấm bằng vị trí mạng' : 'Chấm công ngoài dự án'} ({verb})</Button>}
        {hasSite && pos && <Map_ className="h-52" sites={Object.entries(cfg.sites).map(([id, s]) => ({ id, name: s.name, lat: s.pt.latitude, lng: s.pt.longitude, r: s.r }))} active={near?.id} me={{ lat: pos.pt.latitude, lng: pos.pt.longitude, acc: pos.acc }} />}
      </div>

      <div className="card">
        <MonthBar title="Lịch sử của tôi" month={month} onChange={setMonth} />
        {!list ? <Spinner /> : !list.length ? <EmptyState icon={Clock} title="Chưa có lượt chấm công trong tháng" /> : <div className="overflow-x-auto"><table className="w-full"><thead className="bg-slate-50"><tr><th className="th">Ngày</th><th className="th">Vào</th><th className="th">Ra</th><th className="th">Có mặt</th><th className="th">Công</th><th className="th">Tình trạng</th></tr></thead>
          <tbody className="divide-y divide-slate-100">{[...list].sort((a, b) => b.date.localeCompare(a.date)).map((r) => <tr key={r.id}><td className="td whitespace-nowrap">{dowOf(r.date)}, {fmtDate(r.date)}</td><PunchCell p={r.ci} /><PunchCell p={r.co} /><td className="td">{A.fmtHours(A.hours(r))}</td><td className="td"><Code c={A.codeOf(r, cfg)} /></td><td className="td"><StatusCell r={r} cfg={cfg} /></td></tr>)}</tbody></table></div>}
      </div>
      {ask && <PunchModal net={ask.net ? `Máy không có GPS, vị trí theo mạng sai số ${A.fmtDist(pos?.acc ?? 0)}` : ''} off={ask.off} ot={ask.ot} outAt={cfg.outAt} onClose={() => setAsk(null)} verb={verb} to={A.approverLabel(project, me)} busy={busy} onSend={punch} />}
    </div>
  );
}
/** hỏi thêm khi chấm ngoài phạm vi và / hoặc ra ca quá giờ */
function PunchModal({ net, off, ot, outAt, onClose, verb, to, busy, onSend }: { net: string; off: boolean; ot: number; outAt: string; onClose: () => void; verb: string; to: string; busy: boolean; onSend: (r: string, p: string, ot?: { mins: number; reason: string }) => void }) {
  const [reason, setReason] = useState(net), [place, setPlace] = useState(''), [work, setWork] = useState(''), [mins] = useState(ot);
  const bad = off && reason.trim().length < 5, R = off ? reason.trim() : '', L = off ? place.trim() : '';
  return (
    <Modal open onClose={onClose} title={off ? `${net ? 'Chấm bằng vị trí mạng' : 'Chấm công ngoài dự án'} – ${verb}` : 'Ra ca quá giờ'} footer={<>
      <Button variant="secondary" onClick={onClose}>Hủy</Button>
      {mins > 0 && <Button variant="secondary" disabled={busy || bad} onClick={() => onSend(R, L)}>Ra ca, không tính tăng ca</Button>}
      <Button loading={busy} disabled={bad || (mins > 0 && work.trim().length < 5)} onClick={() => onSend(R, L, mins > 0 ? { mins, reason: work.trim() } : undefined)}>Gửi {to} duyệt</Button></>}>
      <div className="space-y-3">
        {off && <><p className="text-sm text-slate-600">Vị trí hiện tại của bạn được gửi kèm. Ngày này chỉ tính công sau khi {to} duyệt.</p>
          {!net && <div className="flex flex-wrap gap-1.5">{REASONS.map((r) => <button key={r} onClick={() => setReason(r)} className={clsx('rounded-full border px-3 py-1 text-sm', reason === r ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 hover:bg-slate-50')}>{r}</button>)}</div>}
          <div><label className="label" htmlFor="off-r">{net ? 'Lý do' : 'Lý do ở ngoài dự án'} *</label><textarea id="off-r" className="input min-h-[72px]" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Nói rõ công việc đang làm" /></div>
          <div><label className="label" htmlFor="off-p">Nơi làm việc</label><input id="off-p" className="input" value={place} onChange={(e) => setPlace(e.target.value)} placeholder="VD: Nhà máy tủ điện, KCN Thăng Long" /></div></>}
        {mins > 0 && <div className="space-y-2 rounded-xl border border-orange-200 bg-orange-50 p-3"><p className="flex items-center gap-2 text-sm text-orange-900"><Clock className="h-4 w-4" />Hết ca lúc {outAt}. Đề nghị <b>{A.otHours(mins)} giờ tăng ca</b></p>
          <label className="label" htmlFor="ot-w">Nội dung công việc tăng ca *</label><textarea id="ot-w" className="input min-h-[72px]" value={work} onChange={(e) => setWork(e.target.value)} placeholder="VD: Lắp ống sprinkler tầng 12 cho kịp nghiệm thu" /></div>}
      </div>
    </Modal>
  );
}
const PunchCell = ({ p }: { p?: A.Punch }) => <td className="td whitespace-nowrap">{p ? <a href={mapLink(p.pt)} target="_blank" rel="noreferrer" title={p.kind === 'site' ? `${p.siteName}, cách ${A.fmtDist(p.dist ?? 0)}. Bấm để xem trên bản đồ` : `${A.whereOf(p)}: ${p.reason}. Bấm để xem trên bản đồ`} className={clsx('font-medium tabular-nums hover:underline', p.kind === 'off' && 'text-amber-700')}>{A.hm(p.at)}{p.kind === 'off' && <MapPinOff className="ml-1 inline h-3.5 w-3.5" />}</a> : <span className="text-slate-300">--:--</span>}</td>;
const Code = ({ c }: { c: string }) => (c && CODES[c] ? <b title={CODES[c].label} className={clsx('inline-block min-w-[24px] rounded px-1.5 text-center text-xs leading-6', CODES[c].color)}>{c}</b> : null);
const StatusCell = ({ r, cfg }: { r: Att; cfg: A.AttConfig }) => <><Badge className={A.S_COLOR[r.status]}>{r.status}</Badge>{A.flags(r, cfg).map((f) => <span key={f} className="ml-1.5 text-xs text-amber-700">{f}</span>)}{offPunches(r).map((x) => <p key={x.n} className="mt-0.5 text-xs text-slate-500">{x.n}: {x.p.reason}{x.p.place ? ` (${x.p.place})` : ''}</p>)}{r.decideNote && <p className="text-xs text-rose-600">{r.decideNote}</p>}<div className="text-xs text-slate-600"><OtLine r={r} /></div></>;
const MonthBar = ({ title, month, onChange }: { title: string; month: string; onChange: (m: string) => void }) => <div className="flex flex-wrap items-center gap-1 border-b border-slate-100 px-4 py-2.5"><p className="flex-1 font-semibold">{title}</p><button aria-label="Tháng trước" className="rounded-lg p-2 hover:bg-slate-100" onClick={() => onChange(shiftMonth(month, -1))}><ChevronLeft className="h-4 w-4" /></button><input aria-label="Tháng" type="month" className="input w-auto" value={month} onChange={(e) => e.target.value && onChange(e.target.value)} /><button aria-label="Tháng sau" className="rounded-lg p-2 hover:bg-slate-100" onClick={() => onChange(shiftMonth(month, 1))}><ChevronRight className="h-4 w-4" /></button></div>;

// ===================== ĐƠN NGHỈ PHÉP =====================
function LeaveTab({ project, member, seeAll }: { project: Project; member: boolean; seeAll: boolean }) {
  const { profile, users } = useAuth(), me = profile!.uid, { decide } = useDecide(project);
  const [form, setForm] = useState(false), [f, setF] = useState('all');
  const list = useQuery<Leave>(() => (seeAll ? query(A.leaveCol(project.id)) : query(A.leaveCol(project.id), where('createdBy', '==', me))), [project.id, me, seeAll]);
  const act = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast(ok); } catch (e) { toast(A.errText(e), 'err'); } };
  const rows = [...(list ?? [])].filter((l) => (f === 'all' ? true : f === 'mine' ? l.createdBy === me : l.status === f)).sort((a, b) => +(b.status === S.wait) - +(a.status === S.wait) || b.from.localeCompare(a.from));
  const y = todayStr().slice(0, 4), used = (list ?? []).filter((l) => l.createdBy === me && l.status === S.yes && l.type === 'Nghỉ phép năm' && l.from.startsWith(y)).reduce((s, l) => s + l.days, 0);
  return (
    <div className="card">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3"><p className="font-semibold">Đơn nghỉ phép</p>{member && <span className="text-sm text-slate-500">Bạn đã nghỉ {String(used).replace('.', ',')} ngày phép năm {y}</span>}<span className="flex-1" />
        {seeAll && <select aria-label="Lọc" className="input w-auto" value={f} onChange={(e) => setF(e.target.value)}><option value="all">Tất cả</option><option value="mine">Đơn của tôi</option>{[S.wait, S.yes, S.no].map((x) => <option key={x}>{x}</option>)}</select>}
        {member && <Button onClick={() => setForm(true)}><Plus className="h-4 w-4" />Tạo đơn</Button>}</div>
      {!list ? <Spinner /> : !rows.length ? <EmptyState icon={CalendarX2} title="Chưa có đơn nghỉ phép" desc={`Đơn gửi ${A.approverLabel(project, me)} duyệt.`} /> : <ul className="divide-y divide-slate-100">{rows.map((l) => { const own = l.createdBy === me, ap = A.canDecide(profile, project, l.createdBy); return (
        <li key={l.id} className="flex flex-wrap items-start gap-3 px-4 py-3"><Avatar name={users[l.createdBy]?.displayName} src={users[l.createdBy]?.photoURL} size={34} />
          <div className="min-w-[220px] flex-1 text-sm"><p><b>{users[l.createdBy]?.displayName ?? l.createdBy}</b> <span className="text-xs text-slate-500">{roleDef(project.members?.[l.createdBy])?.label}</span> <Badge className={A.S_COLOR[l.status]}>{l.status}</Badge></p><p className="mt-0.5">{leaveText(l)}</p><p className="text-slate-600">Lý do: {l.reason}</p>{l.handover && <p className="text-slate-500">Bàn giao cho: {users[l.handover]?.displayName}</p>}
            {l.decidedBy ? <p className="text-xs text-slate-500">{l.status} bởi {users[l.decidedBy]?.displayName}{l.decideNote ? `: ${l.decideNote}` : ''}</p> : l.status === S.wait && <p className="text-xs text-slate-500">Chờ {A.approverLabel(project, l.createdBy)} duyệt{l.notify?.length ? ` · Đã thông báo: ${l.notify.map((u) => users[u]?.displayName).filter(Boolean).join(', ')}` : ''}</p>}</div>
          {l.status === S.wait && ap && !own && <DecideButtons project={project} kind="leave" r={l} />}
          {l.status === S.wait && own && <Button size="sm" variant="ghost" className="text-rose-600" onClick={() => confirm('Rút đơn này?') && act(() => updateDoc(doc(A.leaveCol(project.id), l.id), { status: S.cancel, unread: [] }), 'Đã rút đơn')}>Rút đơn</Button>}
          {l.status === S.yes && ap && <Button size="sm" variant="ghost" onClick={() => { const n = prompt('Lý do hủy đơn đã duyệt'); if (n?.trim()) act(() => decide('leave', l, S.cancel, n.trim()), 'Đã hủy đơn'); }}>Hủy đơn</Button>}</li>); })}</ul>}
      {form && <LeaveForm project={project} onClose={() => setForm(false)} mine={(list ?? []).filter((l) => l.createdBy === me)} />}
    </div>
  );
}
function LeaveForm({ project, onClose, mine }: { project: Project; onClose: () => void; mine: Leave[] }) {
  const { profile, users, userList } = useAuth(), me = profile!.uid, t = addDays(todayStr(), 1);
  const [f, setF] = useState({ type: A.LEAVE_TYPES[0], from: t, to: t, half: '' as Leave['half'], reason: '', handover: '' }), [busy, setBusy] = useState(false);
  const set = (x: Partial<typeof f>) => setF((o) => { const n = { ...o, ...x }; if (n.from > n.to) { if (x.from) n.to = n.from; else n.from = n.to; } if (n.from !== n.to) n.half = ''; return n; });
  const n = A.leaveDays(f.from, f.to, f.half), clash = mine.find((l) => ([S.wait, S.yes] as string[]).includes(l.status) && l.from <= f.to && f.from <= l.to), to = A.receivers(project, userList, me, 'leave');
  async function send() { setBusy(true); try { await addDoc(A.leaveCol(project.id), { ...f, reason: f.reason.trim(), days: n, createdBy: me, projectId: project.id, status: S.wait, notify: to, unread: to, createdAt: serverTimestamp() }); toast('Đã gửi đơn'); onClose(); } catch (e) { toast(A.errText(e), 'err'); } finally { setBusy(false); } }
  return (
    <Modal open onClose={onClose} title="Tạo đơn nghỉ phép" footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={busy} disabled={!n || !!clash || f.reason.trim().length < 5} onClick={send}>Gửi đơn</Button></>}>
      <div className="space-y-3">
        <div><label className="label" htmlFor="lv-t">Loại nghỉ</label><select id="lv-t" className="input" value={f.type} onChange={(e) => set({ type: e.target.value })}>{A.LEAVE_TYPES.map((x) => <option key={x}>{x}</option>)}</select></div>
        <div className="grid grid-cols-2 gap-3"><div><label className="label" htmlFor="lv-a">Từ ngày</label><input id="lv-a" type="date" className="input" value={f.from} onChange={(e) => e.target.value && set({ from: e.target.value })} /></div><div><label className="label" htmlFor="lv-b">Đến ngày</label><input id="lv-b" type="date" className="input" value={f.to} onChange={(e) => e.target.value && set({ to: e.target.value })} /></div></div>
        {f.from === f.to && <div className="flex flex-wrap gap-4 text-sm">{([['', 'Cả ngày'], ['Sáng', 'Buổi sáng'], ['Chiều', 'Buổi chiều']] as const).map(([k, l]) => <label key={k} className="flex items-center gap-1.5"><input type="radio" name="half" className="accent-brand-600" checked={f.half === k} onChange={() => set({ half: k })} />{l}</label>)}</div>}
        <p className="text-sm">Số ngày nghỉ: <b>{String(n).replace('.', ',')}</b> <span className="text-slate-500">(không tính Chủ nhật)</span></p>
        {clash && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">Trùng với đơn {leaveText(clash)} ({clash.status.toLowerCase()}).</p>}
        <div><label className="label" htmlFor="lv-r">Lý do *</label><textarea id="lv-r" className="input min-h-[72px]" value={f.reason} onChange={(e) => set({ reason: e.target.value })} /></div>
        <div><label className="label" htmlFor="lv-h">Bàn giao công việc cho</label><select id="lv-h" className="input" value={f.handover} onChange={(e) => set({ handover: e.target.value })}><option value="">Không</option>{Object.keys(project.members).filter((u) => u !== me).map((u) => <option key={u} value={u}>{users[u]?.displayName ?? u}</option>)}</select></div>
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">Người duyệt: <b>{A.approverLabel(project, me)}</b><br />Thông báo cho: {to.map((u) => users[u]?.displayName).filter(Boolean).join(', ') || 'không ai'}</p>
      </div>
    </Modal>
  );
}

// ===================== THEO DÕI =====================
function TrackTab({ project }: { project: Project }) {
  const { profile, users } = useAuth(), cfg = A.attOf(project);
  const [mode, setMode] = useState<'day' | 'month'>('day'), [date, setDate] = useState(todayStr()), month = date.slice(0, 7);
  const atts = useQuery<Att>(() => query(A.attCol(project.id), where('month', '==', month)), [project.id, month]);
  const wait = useQuery<Att>(() => query(A.attCol(project.id), where('status', '==', S.wait)), [project.id]);
  const waitOt = useQuery<Att>(() => query(A.attCol(project.id), where('otStatus', '==', S.wait)), [project.id]);
  const leaves = useQuery<Leave>(() => query(A.leaveCol(project.id), where('status', '==', S.yes)), [project.id]);
  if (!atts || !leaves || !wait || !waitOt) return <Spinner />;
  // cán bộ văn phòng chỉ hiện ở công trường khi tháng này có chấm công tại đây
  const mem = Object.keys(project.members ?? {}).filter((u) => project.office || !isOfficeRole(project.members[u]) || atts.some((a) => a.createdBy === u)).sort((a, b) => (roleDef(project.members[a])?.order ?? 99) - (roleDef(project.members[b])?.order ?? 99));
  const day = (u: string) => atts.find((a) => a.createdBy === u && a.date === date), n = (f: (u: string) => boolean) => mem.filter(f).length;
  const days = Array.from({ length: new Date(+month.slice(0, 4), +month.slice(5), 0).getDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  return (
    <div className="space-y-4">
      {wait.length > 0 && <div className="card border-amber-200"><p className="border-b border-amber-100 bg-amber-50 px-4 py-2.5 font-semibold text-amber-900">Chấm công chờ duyệt ({wait.length})</p><ul className="divide-y divide-slate-100">{wait.map((r) => <li key={r.id} className="flex flex-wrap items-start gap-3 px-4 py-3"><Avatar name={users[r.createdBy]?.displayName} src={users[r.createdBy]?.photoURL} size={34} /><div className="min-w-[220px] flex-1 text-sm"><b>{users[r.createdBy]?.displayName}</b> <span className="text-slate-500">{dowOf(r.date)}, {fmtDate(r.date)}</span>{offPunches(r).map((x) => <p key={x.n}>{x.n} ca {A.hm(x.p.at)}: {x.p.reason}{x.p.place ? ` (${x.p.place})` : ''}{(x.p.dist ?? -1) >= 0 && <span className="text-slate-500"> · cách {x.p.siteName} {A.fmtDist(x.p.dist!)}</span>} <a className="text-brand-600 hover:underline" href={mapLink(x.p.pt)} target="_blank" rel="noreferrer">Xem bản đồ</a></p>)}</div>
        {A.canDecide(profile, project, r.createdBy) ? <DecideButtons project={project} kind="att" r={r} /> : <span className="text-xs text-slate-500">Chờ {A.approverLabel(project, r.createdBy)}</span>}</li>)}</ul></div>}
      {waitOt.length > 0 && <div className="card border-orange-200"><p className="border-b border-orange-100 bg-orange-50 px-4 py-2.5 font-semibold text-orange-900">Tăng ca chờ duyệt ({waitOt.length})</p><ul className="divide-y divide-slate-100">{waitOt.map((r) => <li key={r.id} className="flex flex-wrap items-start gap-3 px-4 py-3"><Avatar name={users[r.createdBy]?.displayName} src={users[r.createdBy]?.photoURL} size={34} /><div className="min-w-[220px] flex-1 text-sm"><b>{users[r.createdBy]?.displayName}</b> <span className="text-slate-500">{dowOf(r.date)}, {fmtDate(r.date)} · vào {A.hm(r.ci.at)}, ra {A.hm(r.co?.at)}</span><OtLine r={r} /></div>{A.canDecide(profile, project, r.createdBy) ? <OtDecide project={project} r={r} /> : <span className="text-xs text-slate-500">Chờ {A.approverLabel(project, r.createdBy)}</span>}</li>)}</ul></div>}
      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
          <div className="flex rounded-lg bg-slate-100 p-0.5 text-sm">{(['day', 'month'] as const).map((k) => <button key={k} onClick={() => setMode(k)} className={clsx('rounded-md px-3 py-1', mode === k && 'bg-white font-medium shadow-sm')}>{k === 'day' ? 'Theo ngày' : 'Theo tháng'}</button>)}</div>
          {mode === 'day' ? <><button aria-label="Hôm trước" className="rounded-lg p-2 hover:bg-slate-100" onClick={() => setDate(addDays(date, -1))}><ChevronLeft className="h-4 w-4" /></button><input aria-label="Ngày" type="date" className="input w-auto" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /><button aria-label="Hôm sau" className="rounded-lg p-2 hover:bg-slate-100" onClick={() => setDate(addDays(date, 1))}><ChevronRight className="h-4 w-4" /></button>
            <span className="text-sm text-slate-600">Có mặt <b>{n((u) => !!day(u))}</b>/{mem.length} · Nghỉ phép <b>{n((u) => !!A.leaveOn(leaves, u, date))}</b> · Chưa chấm <b>{n((u) => !day(u) && !A.leaveOn(leaves, u, date))}</b></span></>
            : <input aria-label="Tháng" type="month" className="input w-auto" value={month} onChange={(e) => e.target.value && setDate(`${e.target.value}-01`)} />}
        </div>
        <div className="overflow-x-auto">{mode === 'day' ? <table className="w-full"><thead className="bg-slate-50"><tr><th className="th">Nhân sự</th><th className="th">Vào</th><th className="th">Ra</th><th className="th">Có mặt</th><th className="th">Vị trí</th><th className="th">Tình trạng</th></tr></thead><tbody className="divide-y divide-slate-100">{mem.map((u) => { const r = day(u), l = A.leaveOn(leaves, u, date); return <tr key={u}><td className="td"><div className="flex items-center gap-2"><Avatar name={users[u]?.displayName} src={users[u]?.photoURL} size={28} /><div><p className="font-medium">{users[u]?.displayName ?? u}</p><p className="text-xs text-slate-500">{roleDef(project.members[u])?.label}</p></div></div></td><PunchCell p={r?.ci} /><PunchCell p={r?.co} /><td className="td">{A.fmtHours(A.hours(r))}</td><td className="td text-sm">{r ? (r.ci.kind === 'site' ? `${r.ci.siteName} (${A.fmtDist(r.ci.dist ?? 0)})` : A.whereOf(r.ci)) : ''}</td><td className="td">{l && <Badge className="mr-1.5 bg-violet-100 text-violet-700">{l.type}{l.half ? ` (${l.half.toLowerCase()})` : ''}</Badge>}{r ? <StatusCell r={r} cfg={cfg} /> : !l && <span className="text-xs text-slate-400">Chưa chấm công</span>}</td></tr>; })}</tbody></table>
          : <table className="w-full text-center text-xs"><thead className="bg-slate-50"><tr><th className="th sticky left-0 bg-slate-50">Nhân sự</th>{days.map((d) => <th key={d} className={clsx('px-0.5 py-1 font-normal', dowOf(d) === 'CN' && 'text-rose-500')}>{dowOf(d)}<br /><b>{+d.slice(8)}</b></th>)}<th className="th text-right">Công</th><th className="th text-right">Tăng ca (giờ)</th></tr></thead><tbody className="divide-y divide-slate-100">{mem.map((u) => { const c = A.monthCodes(u, month, atts, leaves, cfg); return <tr key={u}><td className="td sticky left-0 whitespace-nowrap bg-white text-left text-sm">{users[u]?.displayName ?? u}</td>{days.map((d) => { const k = c[+d.slice(8)], r = atts.find((a) => a.createdBy === u && a.date === d); return <td key={d} className="px-0.5 py-1">{k ? <Code c={k} /> : r ? <span title={r.status === S.wait ? 'Chờ duyệt' : r.status === S.no ? 'Bị từ chối' : r.co ? 'Chưa đủ giờ' : 'Chưa ra ca'} className={clsx('inline-block h-2.5 w-2.5 rounded-full', r.status === S.wait ? 'bg-amber-400' : 'bg-rose-400')} /> : null}</td>; })}<td className="td text-right text-sm font-semibold">{String(Object.values(c).reduce((s, k) => s + (CODES[k]?.w ?? 0), 0)).replace('.', ',')}</td><td className="td text-right text-sm">{A.otHours(atts.filter((a) => a.createdBy === u).reduce((s, a) => s + A.otDone(a), 0))}</td></tr>; })}</tbody></table>}</div>
        {mode === 'month' && <p className="flex flex-wrap gap-3 border-t border-slate-100 px-4 py-2 text-xs text-slate-500">{Object.entries(CODES).filter(([k]) => k !== 'K').map(([k, v]) => <span key={k}><Code c={k} /> {v.label}</span>)}<span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-amber-400" />Chờ duyệt</span><span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-rose-400" />Chưa ra ca, chưa đủ giờ hoặc bị từ chối</span></p>}
      </div>
    </div>
  );
}

// ===================== CÀI ĐẶT =====================
function PlaceSearch({ hint, onPick }: { hint: string; onPick: (p: A.Place) => void }) {
  const [q, setQ] = useState(hint), [list, setList] = useState<A.Place[] | null>(null), [busy, setBusy] = useState(false);
  async function go() { if (q.trim().length < 3 || busy) return; setBusy(true); try { setList(await A.searchPlace(q.trim())); } catch (e: any) { toast(e?.message?.includes('fetch') ? 'Không kết nối được dịch vụ tìm địa chỉ' : e.message, 'err'); } finally { setBusy(false); } }
  return (
    <div><label className="label" htmlFor="st-q">Tìm địa chỉ hoặc địa danh gần công trường</label>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); go(); }}><input id="st-q" className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="VD: Cổ Loa, Đông Anh" /><Button type="submit" loading={busy}>Tìm</Button></form>
      {list && (list.length ? <ul className="mt-2 max-h-56 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200">{list.map((p, i) => <li key={i}><button className="w-full px-3 py-2 text-left hover:bg-brand-50" onClick={() => { onPick(p); setList(null); }}><p className="text-sm font-medium">{p.name}</p><p className="line-clamp-2 text-xs text-slate-500">{p.detail}</p></button></li>)}</ul>
        : <p className="mt-2 text-xs text-slate-600">Không tìm thấy. Thử tên đường, thôn, xã hoặc khu đô thị gần đó, rồi bấm trên bản đồ vào đúng công trường.</p>)}</div>
  );
}

function SettingsTab({ project }: { project: Project }) {
  const { users, userList } = useAuth(); const cfg = A.attOf(project);
  const [f, setF] = useState(cfg), [sel, setSel] = useState(Object.keys(cfg.sites)[0] ?? ''), [busy, setBusy] = useState(false), [paste, setPaste] = useState('');
  const { pos, busy: locating, err, start } = usePosition(), [want, setWant] = useState(false), [focus, setFocus] = useState(0), [rough, setRough] = useState(0);
  const site = f.sites[sel], dirs = userList.filter((u) => u.role === 'director' && u.active !== false), dirty = JSON.stringify(f) !== JSON.stringify(cfg);
  const cht = Object.entries(project.members ?? {}).filter(([, r]) => r === 'cht').map(([u]) => users[u]?.displayName).join(', ');
  const put = (id: string, x: Partial<A.Site>) => setF((o) => ({ ...o, sites: { ...o.sites, [id]: { ...o.sites[id], ...x } } }));
  const add = (lat = site?.pt.latitude ?? 21.0285, lng = site?.pt.longitude ?? 105.8542) => { const id = newId(); setF((o) => ({ ...o, sites: { ...o.sites, [id]: { name: Object.keys(o.sites).length ? `Vị trí ${Object.keys(o.sites).length + 1}` : 'Công trường', pt: new GeoPoint(lat, lng), r: 200 } } })); setSel(id); };
  const move = (lat: number, lng: number) => (site ? put(sel, { pt: new GeoPoint(lat, lng) }) : add(lat, lng));
  /** lệch quá mức này là vị trí theo IP: không dùng để đặt công trường */
  const IP_ACC = 500;
  // có vị trí đủ tốt là đặt ngay và đưa bản đồ về đó; GPS chính xác hơn thì cập nhật tiếp
  useEffect(() => { if (!want || !pos) return; setRough(pos.acc); if (pos.acc > IP_ACC) return; move(pos.pt.latitude, pos.pt.longitude); setFocus((n) => n + 1); }, [pos]);
  useEffect(() => { if (want && !locating && (pos || err)) { setWant(false); if (pos && pos.acc <= IP_ACC) toast(`Đã lấy vị trí hiện tại (sai số ${A.fmtDist(pos.acc)})`); } }, [locating, err]);
  async function save() {
    if (Object.values(f.sites).some((s) => !s.name.trim())) return toast('Nhập tên cho các vị trí', 'err');
    if (f.outAt <= f.inAt) return toast('Giờ hết ca phải sau giờ vào ca', 'err');
    if (f.half > f.full) return toast('Giờ tính nửa công phải nhỏ hơn giờ đủ công', 'err');
    setBusy(true); try { await updateDoc(doc(db, 'projects', project.id), { att: f }); toast('Đã lưu cài đặt chấm công'); } catch (e) { toast(A.errText(e), 'err'); } finally { setBusy(false); }
  }
  const num = (k: 'grace' | 'full' | 'half' | 'maxAcc', label: string, unit: string, min: number, max: number, step = 1) => <div><label className="label" htmlFor={`at-${k}`}>{label}</label><div className="flex items-center gap-2"><input id={`at-${k}`} type="number" min={min} max={max} step={step} className="input" value={f[k]} onChange={(e) => setF({ ...f, [k]: Math.min(max, Math.max(min, Number(e.target.value) || min)) })} /><span className="text-sm text-slate-500">{unit}</span></div></div>;
  const N = f.notify, setN = (x: Partial<typeof N>) => setF({ ...f, notify: { ...N, ...x } }), ck = (on: boolean, l: string, go: () => void, key = l) => <label key={key} className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-brand-600" checked={on} onChange={go} />{l}</label>;
  return (
    <div className="space-y-4">
      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3"><MapPin className="h-4 w-4 text-brand-600" /><p className="flex-1 font-semibold">Vị trí và phạm vi chấm công</p><Button size="sm" variant="secondary" onClick={() => add()}><Plus className="h-3.5 w-3.5" />Thêm vị trí</Button></div>
        <div className="grid gap-4 p-4 lg:grid-cols-[340px_1fr]">
          <div className="space-y-3">
            <PlaceSearch hint={[project.office ? '' : project.name, project.location].filter(Boolean).join(', ')} onPick={(p) => { move(p.lat, p.lng); setRough(0); setFocus((n) => n + 1); }} />
            {Object.entries(f.sites).map(([id, s]) => <button key={id} onClick={() => { setSel(id); setFocus((n) => n + 1); }} className={clsx('flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm', id === sel ? 'border-brand-500 bg-brand-50' : 'border-slate-200 hover:bg-slate-50')}><MapPin className="h-4 w-4 text-brand-600" /><span className="flex-1 font-medium">{s.name || '(chưa đặt tên)'}</span><span className="text-xs text-slate-500">{A.fmtDist(s.r)}</span></button>)}
            {site ? <div className="space-y-3 border-t border-slate-100 pt-3">
              <div><label className="label" htmlFor="st-n">Tên vị trí</label><div className="flex gap-1"><input id="st-n" className="input" value={site.name} onChange={(e) => put(sel, { name: e.target.value })} /><button aria-label="Xóa vị trí" className="rounded-lg px-2 text-slate-400 hover:text-rose-600" onClick={() => { if (!confirm(`Xóa vị trí "${site.name}"?`)) return; const { [sel]: _, ...r } = f.sites; setF({ ...f, sites: r }); setSel(Object.keys(r)[0] ?? ''); }}><Trash2 className="h-4 w-4" /></button></div></div>
              <div><label className="label" htmlFor="st-r">Bán kính cho phép: <b>{site.r} m</b></label><input id="st-r" type="range" min={30} max={1000} step={10} className="w-full accent-brand-600" value={site.r} onChange={(e) => put(sel, { r: +e.target.value })} /></div>
              <p className="text-xs text-slate-500">Tọa độ: {site.pt.latitude.toFixed(6)}, {site.pt.longitude.toFixed(6)}</p></div> : <p className="text-sm text-slate-500">Chưa có vị trí. Tìm địa chỉ, bấm lên bản đồ hoặc dán tọa độ để thêm.</p>}
            <Button variant="secondary" className="w-full" loading={want && locating} onClick={() => { setRough(0); setWant(true); start(); }}><Crosshair className="h-4 w-4" />Lấy vị trí tôi đang đứng</Button>{err && <p className="text-xs text-rose-600">{err}</p>}
            {rough > IP_ACC && !(want && locating) && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">Máy này chỉ định vị được theo mạng, lệch đến <b>{A.fmtDist(rough)}</b>, nên không dùng để đặt công trường. Hãy tìm địa chỉ ở trên, hoặc mở trang này bằng điện thoại khi đang ở công trường.</p>}
            {rough > 50 && rough <= IP_ACC && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Vị trí lấy theo mạng, có thể lệch đến <b>{A.fmtDist(rough)}</b>. Kéo chấm xanh hoặc bấm lên bản đồ vào đúng công trường trước khi lưu.</p>}
            <div><label className="label" htmlFor="st-p">Dán tọa độ hoặc link Google Maps</label><div className="flex gap-2"><input id="st-p" className="input" placeholder="21.137800, 105.864500" value={paste} onChange={(e) => setPaste(e.target.value)} /><Button variant="secondary" onClick={() => { const c = A.parseCoord(paste); if (!c) return toast('Không đọc được tọa độ. Trên Google Maps, bấm chuột phải vào công trường rồi bấm dòng số trên cùng để sao chép. Link rút gọn không dùng được.', 'err'); move(...c); setPaste(''); setRough(0); setFocus((n) => n + 1); }}>Đặt</Button></div></div>
          </div>
          <div><Map_ className="h-[420px]" focus={focus} sites={Object.entries(f.sites).map(([id, s]) => ({ id, name: s.name, lat: s.pt.latitude, lng: s.pt.longitude, r: s.r }))} active={sel} onMove={(id: string, a: number, b: number) => { setSel(id); setRough(0); put(id, { pt: new GeoPoint(a, b) }); }} onPick={(a: number, b: number) => { setRough(0); move(a, b); }} /><p className="mt-1.5 text-xs text-slate-500">Chọn <b>Ảnh vệ tinh</b> ở góc bản đồ để nhìn khu đất, rồi bấm lên bản đồ hoặc kéo chấm xanh vào giữa công trường. Vòng tròn là phạm vi được chấm công.</p></div>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-4"><p className="mb-3 flex items-center gap-2 font-semibold"><Clock className="h-4 w-4 text-brand-600" />Giờ làm và cách tính công</p><div className="grid grid-cols-2 gap-3">{(['inAt', 'outAt'] as const).map((k) => <div key={k}><label className="label" htmlFor={k}>{k === 'inAt' ? 'Giờ vào ca' : 'Giờ hết ca'}</label><input id={k} type="time" className="input" value={f[k]} onChange={(e) => e.target.value && setF({ ...f, [k]: e.target.value })} /></div>)}
          {num('full', 'Đủ công khi có mặt từ', 'giờ', 1, 24, 0.5)}{num('half', 'Nửa công khi có mặt từ', 'giờ', 0.5, 24, 0.5)}{num('grace', 'Cho phép muộn / sớm', 'phút', 0, 120)}{num('maxAcc', 'Sai số vị trí tối đa', 'm', 20, 1000, 10)}</div><p className="mt-2 text-xs text-slate-500">Giờ có mặt tính từ lúc vào ca đến lúc ra ca, gồm cả nghỉ trưa. Đi muộn, về sớm chỉ ghi chú để theo dõi. Laptop không GPS định vị qua Wi-Fi: để sai số tối đa 200 m trở lên thì dễ chấm hơn nhưng kém chặt hơn.</p>
          <div className="mt-4 border-t border-slate-100 pt-3">{ck(f.ot.on, 'Tính tăng ca khi ra ca quá giờ hết ca', () => setF({ ...f, ot: { ...f.ot, on: !f.ot.on } }))}
            {f.ot.on && <><div className="mt-3 grid grid-cols-2 gap-3"><div><label className="label" htmlFor="ot-min">Bắt đầu tính khi quá ca từ</label><div className="flex items-center gap-2"><input id="ot-min" type="number" min={1} max={240} className="input" value={f.ot.min} onChange={(e) => setF({ ...f, ot: { ...f.ot, min: Math.min(240, Math.max(1, Math.round(Number(e.target.value)) || 1)) } })} /><span className="text-sm text-slate-500">phút</span></div></div>
              <div><label className="label" htmlFor="ot-r">Làm tròn xuống theo</label><select id="ot-r" className="input" value={f.ot.round} onChange={(e) => setF({ ...f, ot: { ...f.ot, round: +e.target.value } })}>{[1, 5, 10, 15, 30, 60].map((x) => <option key={x} value={x}>{x} phút</option>)}</select></div></div>
              <p className="mt-2 text-xs text-slate-500">Ví dụ ra ca quá 100 phút: đề nghị {100 >= f.ot.min ? A.otHours(Math.floor(100 / f.ot.round) * f.ot.round) : 0} giờ. Chỉ huy trưởng duyệt thì mới tính.</p></>}</div></div>
        <div className="card p-4"><p className="mb-1 font-semibold">Duyệt và thông báo</p><p className="mb-3 text-sm text-slate-600">Người duyệt: <b>{cht ? `Chỉ huy trưởng (${cht})` : 'Giám đốc dự án (dự án chưa có Chỉ huy trưởng)'}</b>. Đơn của chính Chỉ huy trưởng do Giám đốc dự án duyệt.</p>
          <p className="label">Thông báo khi có</p><div className="mb-3 flex flex-wrap gap-x-5 gap-y-2">{ck(N.leave, 'Đơn nghỉ phép', () => setN({ leave: !N.leave }))}{ck(N.off, 'Chấm công ngoài dự án', () => setN({ off: !N.off }))}{ck(N.ot, 'Tăng ca', () => setN({ ot: !N.ot }))}</div>
          <p className="label">Gửi cho bộ phận</p><div className="mb-3 grid grid-cols-2 gap-2">{PROJECT_ROLES.filter((r) => r.key !== 'cht').map((r) => ck(N.roles.includes(r.key), r.label, () => setN({ roles: N.roles.includes(r.key) ? N.roles.filter((x) => x !== r.key) : [...N.roles, r.key] }), r.key))}</div>
          <p className="label">Gửi cho Giám đốc dự án</p><div className="grid grid-cols-2 gap-2">{dirs.length ? dirs.map((d) => { const cur = N.dirs ?? dirs.map((x) => x.uid); return ck(cur.includes(d.uid), d.displayName, () => { const n = cur.includes(d.uid) ? cur.filter((x) => x !== d.uid) : [...cur, d.uid]; setN({ dirs: n.length === dirs.length ? null : n }); }, d.uid); }) : <p className="text-sm text-slate-500">Chưa có tài khoản nào mang vai trò Giám đốc dự án.</p>}</div></div>
      </div>
      <div className="sticky bottom-3 flex justify-end"><Button loading={busy} disabled={!dirty} onClick={save} className="shadow-lg"><Save className="h-4 w-4" />Lưu cài đặt chấm công</Button></div>
    </div>
  );
}

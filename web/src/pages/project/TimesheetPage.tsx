import { useEffect, useMemo, useState } from 'react';
import { arrayUnion, doc, getDocs, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import clsx from 'clsx';
import { CheckCircle2, ChevronLeft, ChevronRight, Eye, Inbox, MapPin, Save, Send, Undo2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { itemsCol } from '../../lib/hooks';
import { can, isDirector } from '../../lib/permissions';
import { fmtDateTime } from '../../lib/format';
import { getModule } from '../../config/modules';
import { roleDef } from '../../config/roles';
import type { ItemRecord, Project } from '../../lib/types';
import { todayStr } from '../../lib/schedule';
import { attCol, attOf, leaveCol, monthCodes, otDone, type Att, type Leave } from '../../lib/attendance';
import { Avatar, Badge, Button, EmptyState, Modal, Spinner, toast } from '../../components/ui';

const MOD = 'timesheets';
export const CODES: Record<string, { label: string; color: string; w: number }> = {
  X: { label: 'Đủ công', color: 'bg-emerald-500 text-white', w: 1 },
  N: { label: 'Nửa công', color: 'bg-sky-400 text-white', w: 0.5 },
  P: { label: 'Nghỉ phép', color: 'bg-amber-400 text-white', w: 0 },
  KL: { label: 'Nghỉ không lương', color: 'bg-slate-400 text-white', w: 0 },
  K: { label: 'Nghỉ không phép', color: 'bg-rose-500 text-white', w: 0 },
};
const CYCLE = ['', 'X', 'N', 'P', 'KL', 'K'];
type Sheet = ItemRecord & { month: string; days: Record<string, string>; ot: Record<string, number>; status: string; back?: string; note?: string };

const daysIn = (m: string) => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
const shiftMonth = (m: string, n: number) => { const d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const dow = (m: string, d: number) => new Date(+m.slice(0, 4), +m.slice(5, 7) - 1, d).getDay();
export function totals(s?: Partial<Sheet>) {
  const t = { cong: 0, X: 0, N: 0, P: 0, KL: 0, K: 0, ot: 0 };
  Object.values(s?.days ?? {}).forEach((c) => { if (CODES[c]) { t.cong += CODES[c].w; (t as any)[c]++; } });
  Object.values(s?.ot ?? {}).forEach((h) => (t.ot += +h || 0));
  return t;
}

export default function TimesheetPage({ project }: { project: Project }) {
  const { profile, perms, users } = useAuth();
  const [month, setMonth] = useState(todayStr().slice(0, 7));
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const [view, setView] = useState<Sheet | null>(null);
  const canAll = can(profile, project, perms, MOD, 'view') || can(profile, project, perms, MOD, 'approve');
  const canApprove = can(profile, project, perms, MOD, 'approve');
  const dir = isDirector(profile);
  const mod = getModule(MOD)!;

  useEffect(() => {
    if (!profile) return;
    setSheets(null);
    const cons = canAll ? [where('month', '==', month)] : [where('month', '==', month), where('createdBy', '==', profile.uid)];
    return onSnapshot(query(itemsCol(project.id, MOD), ...cons),
      (s) => setSheets(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Sheet)), () => setSheets([]));
  }, [project.id, month, canAll, profile?.uid]);

  const mine = sheets?.find((s) => s.createdBy === profile?.uid);
  const isMember = !!project.members?.[profile?.uid ?? ''];

  async function act(s: Sheet, to: string, note = '') {
    try {
      await updateDoc(doc(itemsCol(project.id, MOD), s.id), {
        status: to, ...(to === 'Trả lại' ? { back: note } : {}), updatedAt: serverTimestamp(), updatedBy: profile!.uid,
        ...(to === 'Đã duyệt' ? { approvedBy: profile!.uid, approvedAt: serverTimestamp() } : {}),
        history: arrayUnion({ at: new Date().toISOString(), by: profile!.uid, action: to, note }),
      });
      toast(`Đã chuyển: ${to}`);
    } catch (e: any) { toast(e.code === 'permission-denied' ? 'Không có quyền' : e.message, 'err'); }
  }

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center gap-2 p-3">
        <button className="rounded-lg p-2 hover:bg-slate-100" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft className="h-4 w-4" /></button>
        <input type="month" className="input w-auto" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        <button className="rounded-lg p-2 hover:bg-slate-100" onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight className="h-4 w-4" /></button>
        <div className="flex flex-wrap gap-2 text-xs">{Object.entries(CODES).map(([k, v]) => <span key={k} className="flex items-center gap-1"><b className={clsx('rounded px-1.5', v.color)}>{k}</b>{v.label}</span>)}</div>
        <span className="flex-1" />
      </div>

      {sheets === null ? <Spinner /> : <>
        {isMember && <MySheet project={project} month={month} sheet={mine} />}

        {canAll && (
          <div className="card">
            <p className="border-b border-slate-100 px-4 py-3 font-semibold">Bảng công dự án – tháng {month.slice(5)}/{month.slice(0, 4)}</p>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-slate-50"><tr><th className="th">Nhân sự</th><th className="th text-right">Công</th><th className="th text-right">Phép</th><th className="th text-right">K.phép</th><th className="th text-right">Tăng ca</th><th className="th">Trạng thái</th><th className="th" /></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {Object.keys(project.members ?? {}).map((u) => {
                    const s = sheets.find((x) => x.createdBy === u), t = totals(s);
                    return (
                      <tr key={u}>
                        <td className="td"><div className="flex items-center gap-2"><Avatar name={users[u]?.displayName} size={26} /><div><p className="font-medium">{users[u]?.displayName ?? u}</p><p className="text-xs text-slate-500">{roleDef(project.members[u])?.label}</p></div></div></td>
                        <td className="td text-right font-semibold">{s ? t.cong : ''}</td><td className="td text-right">{s ? t.P : ''}</td><td className="td text-right">{s ? t.K : ''}</td><td className="td text-right">{s ? t.ot : ''}</td>
                        <td className="td">{s ? <Badge className={mod.statusColors?.[s.status]}>{s.status}</Badge> : <span className="text-xs text-slate-400">Chưa chấm</span>}</td>
                        <td className="td"><div className="flex justify-end gap-1.5">
                          {s && <Button size="sm" variant="ghost" onClick={() => setView(s)}><Eye className="h-3.5 w-3.5" />Xem</Button>}
                          {s && canApprove && s.status === 'Chờ duyệt' && <>
                            <Button size="sm" variant="secondary" className="text-rose-600" onClick={() => { const r = prompt('Lý do trả lại'); if (r?.trim()) act(s, 'Trả lại', r.trim()); }}><Undo2 className="h-3.5 w-3.5" />Trả lại</Button>
                            <Button size="sm" onClick={() => act(s, 'Đã duyệt')}><CheckCircle2 className="h-3.5 w-3.5" />Duyệt</Button>
                          </>}
                          {s && dir && s.status === 'Đã duyệt' && <Button size="sm" onClick={() => act(s, 'Đã nhận')}><Inbox className="h-3.5 w-3.5" />Đã nhận</Button>}
                        </div></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">Luồng: nhân viên Gửi duyệt → Chỉ huy (quyền Duyệt) Duyệt hoặc Trả lại → Giám đốc dự án bấm Đã nhận. Nhân viên chỉ xem được bảng công của chính mình.</p>
          </div>
        )}
        {!isMember && !canAll && <div className="card"><EmptyState icon={Inbox} title="Bạn không thuộc dự án này" /></div>}
      </>}

      {view && (
        <Modal open wide onClose={() => setView(null)} title={`Bảng công ${users[view.createdBy]?.displayName ?? ''} – ${month.slice(5)}/${month.slice(0, 4)}`}>
          <Grid month={month} sheet={view} />
          {view.back && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">Lý do trả lại: {view.back}</p>}
          {view.history?.length ? <p className="mt-3 text-xs text-slate-400">{view.history.map((h: any) => `${h.action} – ${users[h.by]?.displayName ?? ''} ${new Date(h.at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}`).join(' · ')}</p> : null}
        </Modal>
      )}
    </div>
  );
}

function MySheet({ project, month, sheet }: { project: Project; month: string; sheet?: Sheet }) {
  const { profile } = useAuth();
  const [days, setDays] = useState<Record<string, string>>({});
  const [ot, setOt] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { setDays(sheet?.days ?? {}); setOt(sheet?.ot ?? {}); }, [sheet?.id, sheet?.updatedAt?.seconds, month]);
  const status = sheet?.status ?? 'Nháp';
  const locked = ['Chờ duyệt', 'Đã duyệt', 'Đã nhận'].includes(status);
  const t = totals({ days, ot });
  const id = `${profile!.uid}_${month}`;

  async function save(send: boolean) {
    setBusy(true);
    try {
      const h = { at: new Date().toISOString(), by: profile!.uid, action: send ? 'Gửi duyệt' : 'Lưu', note: '' };
      const data = { days, ot, status: send ? 'Chờ duyệt' : status === 'Trả lại' ? 'Trả lại' : 'Nháp', updatedAt: serverTimestamp(), updatedBy: profile!.uid };
      if (sheet) await updateDoc(doc(itemsCol(project.id, MOD), id), { ...data, history: arrayUnion(h) });
      else await setDoc(doc(itemsCol(project.id, MOD), id), { ...data, month, history: [h], projectId: project.id, module: MOD, createdBy: profile!.uid, createdAt: serverTimestamp() });
      toast(send ? 'Đã gửi bảng công' : 'Đã lưu');
    } catch (e: any) { toast(e.code === 'permission-denied' ? 'Không có quyền chấm công ở dự án này' : e.message, 'err'); } finally { setBusy(false); }
  }
  function fillWorkdays() {
    const n = daysIn(month), d: Record<string, string> = { ...days }, today = todayStr();
    for (let i = 1; i <= n; i++) { const ds = `${month}-${String(i).padStart(2, '0')}`; if (ds <= today && dow(month, i) !== 0 && !d[i]) d[i] = 'X'; }
    setDays(d);
  }

  /** lấy công từ lượt chấm theo vị trí + đơn nghỉ đã duyệt; ngày không có số liệu thì giữ nguyên */
  async function fromPunch() {
    setBusy(true);
    try {
      const me = where('createdBy', '==', profile!.uid);
      const [a, l] = await Promise.all([getDocs(query(attCol(project.id), me, where('month', '==', month))), getDocs(query(leaveCol(project.id), me))]);
      const atts = a.docs.map((d) => ({ id: d.id, ...d.data() }) as Att), o: Record<string, number> = {};
      atts.forEach((x) => { const m = otDone(x); if (m) o[+x.date.slice(8)] = Math.round((m / 60) * 100) / 100; });
      const c = monthCodes(profile!.uid, month, atts, l.docs.map((d) => ({ id: d.id, ...d.data() }) as Leave), attOf(project));
      const n = Object.keys(c).length; if (n) setDays((x) => ({ ...x, ...c })); const k = Object.keys(o).length; if (k) setOt((x) => ({ ...x, ...o })); toast(n || k ? `Đã lấy ${n} ngày công${k ? `, ${k} ngày tăng ca đã duyệt` : ''}. Kiểm tra rồi bấm Lưu hoặc Gửi duyệt.` : 'Tháng này chưa có ngày nào đủ công từ chấm công', n || k ? 'ok' : 'err');
    } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  }

  return (
    <div className="card">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
        <p className="font-semibold">Bảng công của tôi</p>
        <Badge className={getModule(MOD)!.statusColors?.[status]}>{status}</Badge>
        <span className="text-sm text-slate-500">Công: <b>{t.cong}</b> · Phép: {t.P} · K.phép: {t.K} · Tăng ca: {t.ot} giờ</span>
        <span className="flex-1" />
        {!locked && <>
          <Button size="sm" variant="secondary" loading={busy} onClick={fromPunch}><MapPin className="h-3.5 w-3.5" />Lấy từ chấm công</Button>
          <Button size="sm" variant="ghost" onClick={fillWorkdays}>Điền X các ngày làm việc</Button>
          <Button size="sm" variant="secondary" loading={busy} onClick={() => save(false)}><Save className="h-3.5 w-3.5" />Lưu</Button>
          <Button size="sm" loading={busy} onClick={() => save(true)}><Send className="h-3.5 w-3.5" />Gửi duyệt</Button>
        </>}
      </div>
      {status === 'Trả lại' && sheet?.back && <p className="mx-4 mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">Bị trả lại: {sheet.back} – sửa rồi gửi lại.</p>}
      <div className="p-4">
        <Grid month={month} sheet={{ days, ot }} editable={!locked}
          onDay={(d) => setDays((x) => ({ ...x, [d]: CYCLE[(CYCLE.indexOf(x[d] ?? '') + 1) % CYCLE.length] }))}
          onOt={(d, v) => setOt((x) => ({ ...x, [d]: v }))} />
        {!locked && <p className="mt-2 text-xs text-slate-500">Bấm vào ô ngày để đổi: trống → X → N → P → KL → K. Nhập giờ tăng ca ở dòng dưới.</p>}
        {sheet?.updatedAt && <p className="mt-1 text-xs text-slate-400">Cập nhật {fmtDateTime(sheet.updatedAt)}</p>}
      </div>
    </div>
  );
}

function Grid({ month, sheet, editable, onDay, onOt }: { month: string; sheet: Partial<Sheet>; editable?: boolean; onDay?: (d: string) => void; onOt?: (d: string, v: number) => void }) {
  const n = daysIn(month);
  const ds = useMemo(() => Array.from({ length: n }, (_, i) => i + 1), [n]);
  const W = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  return (
    <div className="overflow-x-auto">
      <table className="border-collapse text-center text-xs">
        <tbody>
          <tr>{ds.map((d) => <td key={d} className={clsx('min-w-[34px] px-0.5 pb-1 text-slate-500', dow(month, d) === 0 && 'text-rose-500')}>{W[dow(month, d)]}<br /><b>{d}</b></td>)}</tr>
          <tr>{ds.map((d) => { const c = sheet.days?.[d] ?? ''; return (
            <td key={d} className="p-0.5"><button disabled={!editable} onClick={() => onDay?.(String(d))}
              className={clsx('h-8 w-8 rounded-md border text-sm font-bold', c.length > 1 && '!text-xs', c ? CODES[c].color + ' border-transparent' : dow(month, d) === 0 ? 'border-slate-200 bg-slate-100' : 'border-slate-200 bg-white', editable && 'hover:ring-2 hover:ring-brand-300')}>{c}</button></td>
          ); })}</tr>
          <tr>{ds.map((d) => (
            <td key={d} className="p-0.5">{editable
              ? <input type="number" min={0} step="any" className="h-7 w-8 rounded border border-slate-200 text-center text-[11px]" value={sheet.ot?.[d] || ''} onChange={(e) => onOt?.(String(d), Number(e.target.value) || 0)} />
              : <span className="text-[11px] text-slate-500">{sheet.ot?.[d] || ''}</span>}</td>
          ))}</tr>
        </tbody>
      </table>
      <p className="mt-1 text-[11px] text-slate-400">Dòng dưới: giờ tăng ca</p>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc, arrayUnion } from 'firebase/firestore';
import clsx from 'clsx';
import { CheckCircle2, ChevronLeft, ChevronRight, Printer, Save, Send, Undo2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { itemsCol, useItems } from '../../lib/hooks';
import { can } from '../../lib/permissions';
import { fmtDate, fmtDateTime, fmtNum } from '../../lib/format';
import { COMPANY } from '../../lib/firebase';
import { getModule } from '../../config/modules';
import type { ItemRecord, Project } from '../../lib/types';
import { LAG, STATE, addDays, days, isBehind, periodReport, r1, reportLine, todayStr, type SchedTask } from '../../lib/schedule';
import { Badge, Button, EmptyState, Spinner, toast } from '../../components/ui';

const MOD = 'weeklyReports';
type Week = ItemRecord & { pt: 'week' | 'month'; from: string; to: string; why: Record<string, string>; status: string; sentBy?: string; sentAt?: any; okBy?: string; okAt?: any };

export default function WeeklyReportPage({ project }: { project: Project }) {
  const { profile, perms, users } = useAuth();
  const { items: sched } = useItems(project.id, 'schedule');
  const { items: weeks } = useItems(project.id, MOD);
  const mod = getModule(MOD)!;
  const [pt, setPt] = useState<'week' | 'month'>('week');
  const [date, setDate] = useState(todayStr());
  const [why, setWhy] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const tasks = (sched ?? []) as SchedTask[];
  const D = useMemo(() => periodReport(tasks, pt, date), [tasks, pt, date]);
  const id = `${pt}_${D.from}`;
  const w = (weeks ?? []).find((x) => x.id === id) as Week | undefined;
  const status = w?.status ?? 'Nháp';
  const canWrite = can(profile, project, perms, MOD, 'create') || can(profile, project, perms, MOD, 'edit');
  const canOk = can(profile, project, perms, MOD, 'approve');
  const editable = canWrite && status !== 'Đã xác nhận';
  useEffect(() => setWhy(w?.why ?? {}), [id, w?.why]);

  const behind = D.act.filter(isBehind);
  const missing = behind.filter((r) => !why[r.t.id]?.trim());

  async function write(next?: string, extra: Record<string, any> = {}) {
    setBusy(true);
    try {
      const ref = doc(itemsCol(project.id, MOD), id);
      const h = { at: new Date().toISOString(), by: profile!.uid, action: next ?? 'Lưu', note: '' };
      if (!w) {
        await setDoc(ref, { pt, from: D.from, to: D.to, why, status: next === 'Gửi' ? 'Đã gửi' : 'Nháp', history: [h], ...extra,
          projectId: project.id, module: MOD, createdBy: profile!.uid, createdAt: serverTimestamp() });
      } else {
        const st = next === 'Gửi' ? 'Đã gửi' : next === 'Xác nhận' ? 'Đã xác nhận' : next === 'Trả lại' ? 'Nháp' : status;
        await updateDoc(ref, { why, status: st, ...extra, updatedAt: serverTimestamp(), updatedBy: profile!.uid, history: arrayUnion(h) });
      }
      toast(next === 'Gửi' ? 'Đã gửi chỉ huy trưởng xác nhận' : next === 'Xác nhận' ? 'Đã xác nhận báo cáo' : next === 'Trả lại' ? 'Đã trả lại để sửa' : 'Đã lưu');
    } catch (e: any) { toast(e.code === 'permission-denied' ? 'Không có quyền thực hiện' : e.message, 'err'); } finally { setBusy(false); }
  }

  if (!sched || !weeks) return <Spinner />;
  const shift = (n: number) => setDate(pt === 'week' ? addDays(D.from, 7 * n) : addDays(n > 0 ? D.to : D.from, n));

  return (
    <div className="space-y-4">
      <div className="card no-print flex flex-wrap items-center gap-2 p-3">
        <div className="flex rounded-lg border border-slate-300 p-0.5">
          {(['week', 'month'] as const).map((k) => (
            <button key={k} onClick={() => setPt(k)} className={clsx('rounded-md px-3 py-1.5 text-sm', pt === k ? 'bg-brand-600 text-white' : 'text-slate-600')}>{k === 'week' ? 'Tuần' : 'Tháng'}</button>
          ))}
        </div>
        <button className="rounded-lg p-2 hover:bg-slate-100" onClick={() => shift(-1)}><ChevronLeft className="h-4 w-4" /></button>
        <input type="date" className="input w-auto" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        <button className="rounded-lg p-2 hover:bg-slate-100" onClick={() => shift(1)}><ChevronRight className="h-4 w-4" /></button>
        <span className="text-sm text-slate-500">{fmtDate(D.from)} – {fmtDate(D.to)}</span>
        <Badge className={mod.statusColors?.[status]}>{status}</Badge>
        <span className="flex-1" />
        <Button variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" />In</Button>
        {editable && <Button variant="secondary" loading={busy} onClick={() => write()}><Save className="h-4 w-4" />Lưu lý do</Button>}
        {editable && status === 'Nháp' && <Button loading={busy} onClick={() => missing.length ? toast(`Còn ${missing.length} hạng mục chậm chưa ghi lý do: ${missing[0].t.name}`, 'err') : write('Gửi', { sentBy: profile!.uid, sentAt: serverTimestamp() })}><Send className="h-4 w-4" />Gửi CHT xác nhận</Button>}
        {canOk && status === 'Đã gửi' && <>
          <Button variant="secondary" className="text-rose-600" loading={busy} onClick={() => write('Trả lại')}><Undo2 className="h-4 w-4" />Trả lại</Button>
          <Button loading={busy} onClick={() => write('Xác nhận', { okBy: profile!.uid, okAt: serverTimestamp(), approvedBy: profile!.uid })}><CheckCircle2 className="h-4 w-4" />Xác nhận</Button>
        </>}
      </div>

      {!tasks.length ? <div className="card"><EmptyState icon={Printer} title="Chưa có kế hoạch tiến độ" desc="Báo cáo tuần/tháng được tính từ Tiến độ thi công." /></div> : (
        <div className="card print-paper space-y-4 p-6 text-sm">
          <div className="text-center">
            <p className="text-xs uppercase text-slate-500">{COMPANY}</p>
            <h2 className="mt-1 text-lg font-bold uppercase">Báo cáo tiến độ thi công theo {pt === 'week' ? 'tuần' : 'tháng'}</h2>
            <p>Kỳ báo cáo: {fmtDate(D.from)} – {fmtDate(D.to)}</p>
          </div>
          <p>Dự án: <b>{project.name}</b> ({project.code}){project.location && ` – ${project.location}`}</p>
          <p className="rounded-lg bg-slate-50 p-3">{reportLine(D)}</p>
          {missing.length > 0 && editable && <p className="no-print rounded-lg bg-amber-50 px-3 py-2 text-amber-800">Có <b>{missing.length}</b> hạng mục chậm kế hoạch – bắt buộc ghi lý do (cột cuối bảng A) trước khi gửi.</p>}

          <h3 className="font-semibold">A. Hạng mục đang thực hiện</h3>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs [&_td]:border [&_td]:border-slate-200 [&_td]:px-2 [&_td]:py-1.5 [&_th]:border [&_th]:border-slate-200 [&_th]:bg-slate-50 [&_th]:px-2 [&_th]:py-1.5">
              <thead><tr><th>TT</th><th>Hệ</th><th>Công việc</th><th>Vị trí</th><th>Tổ đội</th><th>ĐVT</th><th>KL KH</th><th>Kế hoạch</th><th>Trong kỳ</th><th>Lũy kế</th><th>% TH</th><th>% KH</th><th>Chênh</th><th>Ghi chú</th><th>Tình trạng</th><th className="min-w-[180px]">Lý do chưa đạt kế hoạch</th></tr></thead>
              <tbody>
                {D.act.length === 0 && <tr><td colSpan={16} className="text-center text-slate-400">Không có hạng mục nào đang thực hiện trong kỳ.</td></tr>}
                {D.act.map((r, i) => {
                  const bh = isBehind(r);
                  return (
                    <tr key={r.t.id} className={r.st === 'over' ? 'bg-rose-50' : r.st === 'late' ? 'bg-amber-50' : ''}>
                      <td>{i + 1}</td><td>{r.t.sys}</td><td className="min-w-[160px]">{r.t.name}</td><td>{r.t.loc}</td><td>{r.t.team}</td><td>{r.t.unit}</td>
                      <td className="text-right">{fmtNum(r.t.qty ?? 0)}</td><td className="whitespace-nowrap">{fmtDate(r.t.start).slice(0, 5)} – {fmtDate(r.t.end).slice(0, 5)}</td>
                      <td className="text-right">{fmtNum(r1(r.per))}</td><td className="text-right">{fmtNum(r1(r.cum))}</td>
                      <td className="text-right">{Math.round(r.p)}%</td><td className="text-right">{Math.round(r.pl)}%</td>
                      <td className={clsx('text-right', r.p - r.pl < -LAG && 'font-semibold text-rose-600')}>{r.p - r.pl >= 0 ? '+' : ''}{Math.round(r.p - r.pl)}</td>
                      <td>{r.notes}</td><td className="whitespace-nowrap">{STATE[r.st].label}</td>
                      <td>{editable && bh ? (
                        <input className={clsx('input no-print-border py-1 text-xs', !why[r.t.id]?.trim() && 'border-rose-400')} placeholder="Bắt buộc: lý do chậm" value={why[r.t.id] ?? ''} onChange={(e) => setWhy({ ...why, [r.t.id]: e.target.value })} />
                      ) : why[r.t.id] || (bh ? <span className="text-rose-600">Chưa ghi lý do</span> : '')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <h3 className="font-semibold">B. Hạng mục đã hoàn thành 100%</h3>
          {D.done.length === 0 ? <p className="text-slate-400">Chưa có hạng mục hoàn thành.</p> : (
            <table className="w-full border-collapse text-xs [&_td]:border [&_td]:border-slate-200 [&_td]:px-2 [&_td]:py-1.5 [&_th]:border [&_th]:border-slate-200 [&_th]:bg-slate-50 [&_th]:px-2 [&_th]:py-1.5">
              <thead><tr><th>TT</th><th>Hệ</th><th>Công việc</th><th>Vị trí</th><th>Tổ đội</th><th>Khối lượng</th><th>Kế hoạch</th><th>Ngày hoàn thành</th><th>Ghi chú</th></tr></thead>
              <tbody>{D.done.map((x, i) => { const late = x.fin && x.fin > x.t.end; return (
                <tr key={x.t.id}><td>{i + 1}</td><td>{x.t.sys}</td><td>{x.t.name}</td><td>{x.t.loc}</td><td>{x.t.team}</td><td className="text-right">{fmtNum(x.t.qty ?? 0)} {x.t.unit}</td>
                  <td>{fmtDate(x.t.start)} – {fmtDate(x.t.end)}</td><td>{fmtDate(x.fin)}</td>
                  <td>{x.inPeriod && <Badge className={STATE.ok.color}>Hoàn thành trong kỳ</Badge>} {late && <Badge className={STATE.late.color}>Trễ {days(x.t.end, x.fin)} ngày</Badge>}</td></tr>
              ); })}</tbody>
            </table>
          )}

          <h3 className="font-semibold">C. Kế hoạch kỳ tới ({fmtDate(D.nf)} – {fmtDate(D.nt)})</h3>
          {D.next.length === 0 ? <p className="text-slate-400">Không còn công việc nào phải làm trong kỳ tới.</p> : (
            <table className="w-full border-collapse text-xs [&_td]:border [&_td]:border-slate-200 [&_td]:px-2 [&_td]:py-1.5 [&_th]:border [&_th]:border-slate-200 [&_th]:bg-slate-50 [&_th]:px-2 [&_th]:py-1.5">
              <thead><tr><th>Hệ</th><th>Công việc</th><th>Vị trí</th><th>Tổ đội</th><th>Kế hoạch</th><th>KL còn lại</th><th>Lưu ý</th></tr></thead>
              <tbody>{D.next.map((x) => (
                <tr key={x.t.id}><td>{x.t.sys}</td><td>{x.t.name}</td><td>{x.t.loc}</td><td>{x.t.team}</td><td>{fmtDate(x.t.start)} – {fmtDate(x.t.end)}</td>
                  <td className="text-right">{fmtNum(r1(x.left))} {x.t.unit}</td>
                  <td>{x.late ? 'Tồn từ kỳ trước, đã quá hạn' : x.soon ? 'Phải xong trước kỳ tới' : x.t.start >= D.nf ? 'Bắt đầu trong kỳ tới' : x.t.end <= D.nt ? 'Phải xong trong kỳ tới' : 'Tiếp tục thi công'}</td></tr>
              ))}</tbody>
            </table>
          )}

          <div className="grid grid-cols-3 gap-4 pt-6 text-center">
            {[['Người lập', w?.sentBy], ['Cán bộ hiện trường', undefined], ['Chỉ huy trưởng', w?.okBy]].map(([t, u], i) => (
              <div key={i}><p className="font-semibold">{t}</p><p className="text-xs italic text-slate-400">(Ký, ghi rõ họ tên)</p><p className="mt-12">{u ? users[u]?.displayName : ''}</p></div>
            ))}
          </div>
          {w && <p className="no-print text-xs text-slate-400">
            {w.sentAt && <>Gửi bởi {users[w.sentBy ?? '']?.displayName} · {fmtDateTime(w.sentAt)}</>}{w.okAt && <> · Xác nhận bởi {users[w.okBy ?? '']?.displayName} · {fmtDateTime(w.okAt)}</>}
          </p>}
        </div>
      )}
    </div>
  );
}

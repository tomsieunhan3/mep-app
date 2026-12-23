/**
 * BẢNG ĐIỀU HÀNH: số tổng → tiến độ từng dự án → việc cần xử lý trước → nhân lực → bảng chi tiết theo loại việc.
 * Thêm một loại việc = thêm 1 dòng ở COLS + 1 phép tính trong load().
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { getDocs, query, where, type Query } from 'firebase/firestore';
import { EQ, TR, eqCol, trCol } from '../lib/flows';
import clsx from 'clsx';
import { AlertTriangle, Building2, CheckCircle2, ChevronRight, Clock, Gauge, HardHat, Hourglass, Minus, RefreshCw, TrendingDown, type LucideIcon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { itemsCol, useProjects } from '../lib/hooks';
import { counted } from '../lib/manpower';
import { attCol } from '../lib/attendance';
import { isDirector, moduleEnabled, projectRoleOf } from '../lib/permissions';
import { MANAGER_ROLE, isOfficeRole } from '../config/roles';
import { fmtDate } from '../lib/format';
import { addDays, r1, summary, todayStr, type SchedTask } from '../lib/schedule';
import type { ItemRecord, Project } from '../lib/types';
import { Avatar, Button, EmptyState, PageHeader, Spinner } from '../components/ui';

type Row = {
  p: Project; act?: number; plan?: number; week?: number; late?: number; over?: number; req?: number; issues?: number; safe?: number; safeWait?: number; trWait?: number; eqWait?: number; dwg?: number;
  rec?: number; jobs?: number; letters?: number; tsWait?: number; drWait?: number; labor?: Record<string, number>; present?: number; staff: number;
};
type Key = 'over' | 'late' | 'jobs' | 'letters' | 'rec' | 'dwg' | 'issues' | 'safe' | 'safeWait' | 'trWait' | 'eqWait' | 'req' | 'drWait' | 'tsWait';

/** w = mức ưu tiên trong danh sách "Cần xử lý trước"; act = nhóm "quá hạn / vướng" hay "chờ duyệt" */
const COLS: { key: Key; label: string; say: string; tab: string; group: 'late' | 'wait'; w: number }[] = [
  { key: 'over', label: 'Tiến độ quá hạn', say: 'công việc tiến độ quá hạn', tab: 'schedule', group: 'late', w: 3 },
  { key: 'late', label: 'Tiến độ chậm', say: 'công việc chậm tiến độ', tab: 'schedule', group: 'late', w: 2 },
  { key: 'jobs', label: 'Việc giao quá hạn', say: 'việc giao quá hạn', tab: 'tasks', group: 'late', w: 2 },
  { key: 'letters', label: 'Công văn quá hạn', say: 'công văn quá hạn xử lý', tab: 'rfis', group: 'late', w: 3 },
  { key: 'rec', label: 'Hồ sơ trễ, bị trả', say: 'hồ sơ trễ hoặc không được duyệt', tab: 'records', group: 'late', w: 3 },
  { key: 'dwg', label: 'Bản vẽ cần sửa', say: 'bản vẽ bị yêu cầu sửa', tab: 'shopDrawings', group: 'late', w: 2 },
  { key: 'issues', label: 'Vướng mắc mở', say: 'vướng mắc chưa đóng', tab: 'issues', group: 'late', w: 2 },
  { key: 'safe', label: 'Tồn tại an toàn', say: 'tồn tại an toàn chưa đóng', tab: 'safety', group: 'late', w: 3 },
  { key: 'req', label: 'Đề xuất vật tư', say: 'đề xuất vật tư chờ duyệt', tab: 'materialRequests', group: 'wait', w: 2 },
  { key: 'drWait', label: 'Báo cáo ngày', say: 'báo cáo ngày chờ duyệt', tab: 'dailyReports', group: 'wait', w: 1 },
  { key: 'safeWait', label: 'Nhật ký an toàn', say: 'nhật ký an toàn chờ duyệt', tab: 'safety', group: 'wait', w: 1 },
  { key: 'trWait', label: 'Luân chuyển vật tư', say: 'phiếu luân chuyển vật tư chờ duyệt', tab: 'transfers', group: 'wait', w: 2 },
  { key: 'eqWait', label: 'Cấp phát thiết bị', say: 'đề xuất thiết bị chưa cấp xong', tab: 'equip', group: 'wait', w: 1 },
  { key: 'tsWait', label: 'Bảng công', say: 'bảng công chờ duyệt', tab: 'timesheets', group: 'wait', w: 1 },
];
const LATE = COLS.filter((c) => c.group === 'late'), WAIT = COLS.filter((c) => c.group === 'wait');

async function all(pid: string, m: string): Promise<ItemRecord[] | null> {
  try { const s = await getDocs(query(itemsCol(pid, m))); return s.docs.map((d) => ({ id: d.id, ...d.data() }) as ItemRecord); } catch { return null; }
}

/** xếp loại tiến độ theo chênh lệch thực hiện – kế hoạch (điểm %) */
function health(r: Row): { label: string; icon: LucideIcon; cls: string; bad: boolean } {
  if (r.act === undefined) return { label: 'Không có quyền xem', icon: Minus, cls: 'bg-slate-100 text-slate-600', bad: false };
  if (!r.act && !r.plan) return { label: 'Chưa có tiến độ', icon: Minus, cls: 'bg-slate-100 text-slate-600', bad: false };
  const d = r.act - r.plan!;
  if (d < -10) return { label: 'Chậm nhiều', icon: AlertTriangle, cls: 'bg-rose-100 text-rose-800', bad: true };
  if (d < -2) return { label: 'Hơi chậm', icon: TrendingDown, cls: 'bg-amber-100 text-amber-900', bad: true };
  return { label: d > 5 ? 'Vượt kế hoạch' : 'Đúng kế hoạch', icon: CheckCircle2, cls: 'bg-emerald-100 text-emerald-800', bad: false };
}
const vn = (n: number) => String(r1(n)).replace('.', ',');
const sum = (rows: Row[], ks: Key[]) => rows.reduce((t, r) => t + ks.reduce((a, k) => a + (r[k] ?? 0), 0), 0);

export default function ControlBoard() {
  const { profile, users } = useAuth();
  const projects = useProjects();
  const [rows, setRows] = useState<Row[] | null>(null), [at, setAt] = useState('');
  const scope = (projects ?? []).filter((p) => !p.office && p.status !== 'done' && (isDirector(profile) || ['cht', 'chp', 'tk'].includes(projectRoleOf(profile, p) ?? '')));

  const cnt = (q: Query | false) => (q ? getDocs(q).then((s) => s.docs.length, () => undefined) : undefined);
  const load = useCallback(async () => {
    if (!projects) return;
    const d = todayStr();
    const out = await Promise.all(scope.map(async (p): Promise<Row> => {
      const get = (m: string) => (moduleEnabled(p, m) ? all(p.id, m) : null);
      const [sch, req, iss, dwg, rec, jobs, let_, dr, ts, sf, att, tr, eq] = await Promise.all([
        get('schedule'), get('materialRequests'), get('issues'), get('shopDrawings'), get('records'), get('tasks'), get('rfis'), get('dailyReports'), get('timesheets'), get('safety'),
        moduleEnabled(p, 'timesheets') ? getDocs(query(attCol(p.id), where('date', '==', d))).then((s) => s.docs.length, () => undefined) : undefined,
        cnt(moduleEnabled(p, 'transfers') && query(trCol(p.id), where('status', '==', TR.wait))), cnt(moduleEnabled(p, 'equip') && query(eqCol(p.id), where('status', 'in', [EQ.cht, EQ.dir, EQ.work, EQ.give]))),
      ]);
      const r: Row = { p, trWait: tr, eqWait: eq, present: att, staff: Object.values(p.members ?? {}).filter((x) => !isOfficeRole(x)).length };
      if (sch) { const s = summary(sch as SchedTask[], d); r.act = s.act; r.plan = s.plan; r.late = s.n.late; r.over = s.n.over; r.week = s.act - summary(sch as SchedTask[], addDays(d, -7)).act; }
      if (req) r.req = req.filter((x) => x.status === 'Chờ duyệt').length;
      if (iss) r.issues = iss.filter((x) => x.status !== 'Đóng').length;
      if (dwg) r.dwg = dwg.filter((x) => x.status === 'Yêu cầu sửa').length;
      if (rec) r.rec = rec.filter((x) => ['Trả lại', 'Không duyệt – trình lại'].includes(x.status) || (x.due && x.due < d && ['Chưa làm', 'Đang làm', 'Trình ký', 'Đang chuẩn bị', 'Trình nội bộ'].includes(x.status))).length;
      if (jobs) r.jobs = jobs.filter((x) => x.dueDate && x.dueDate < d && !['Hoàn thành', 'Tạm dừng'].includes(x.status)).length;
      if (let_) r.letters = let_.filter((x) => x.replyDue && x.replyDue < d && !['Đã xử lý', 'Đóng', 'Đã trả lời'].includes(x.status)).length;
      if (sf) { r.safe = sf.filter((x) => x.kind === 'haz' && x.status !== 'Đóng').length; r.safeWait = sf.filter((x) => x.kind === 'log' && x.status === 'Chờ duyệt').length; }
      if (ts) r.tsWait = ts.filter((x) => x.status === 'Chờ duyệt').length;
      if (dr) {
        r.drWait = dr.filter((x) => x.status === 'Chờ duyệt').length; r.labor = {};
        for (const x of dr) if (counted(x) && x.date) r.labor[x.date] = (r.labor[x.date] ?? 0) + (x.labor ?? 0); // cộng quân số mọi hệ trong ngày
      }
      return r;
    }));
    const no = (r: Row) => +!(r.act || r.plan); // chưa có tiến độ → xuống cuối
    setRows(out.sort((a, b) => no(a) - no(b) || ((a.act ?? 0) - (a.plan ?? 0)) - ((b.act ?? 0) - (b.plan ?? 0))));
    setAt(new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }));
  }, [projects, scope.map((p) => p.id).join()]);

  useEffect(() => { load(); }, [load]);

  if (!projects) return <Spinner />;
  const R = rows ?? [], bad = R.filter((r) => health(r).bad), nLate = sum(R, LATE.map((c) => c.key)), nWait = sum(R, WAIT.map((c) => c.key));
  const present = R.reduce((t, r) => t + (r.present ?? 0), 0), staff = R.filter((r) => r.present !== undefined).reduce((t, r) => t + r.staff, 0);
  const top = R.flatMap((r) => COLS.filter((c) => (r[c.key] ?? 0) > 0).map((c) => ({ r, c, n: r[c.key]! }))).sort((a, b) => b.c.w - a.c.w || b.n - a.n);
  const parts = (cs: typeof COLS) => cs.map((c) => ({ c, n: sum(R, [c.key]) })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 2).map((x) => `${x.n} ${x.c.label.toLowerCase()}`).join(', ');
  return (
    <div>
      <PageHeader title="Bảng điều hành" subtitle={at ? `Tình hình các dự án đang triển khai, cập nhật lúc ${at}` : 'Tình hình các dự án đang triển khai'}
        actions={<Button variant="secondary" onClick={() => { setRows(null); load(); }}><RefreshCw className="h-4 w-4" />Làm mới</Button>} />
      {!scope.length ? <div className="card"><EmptyState icon={Gauge} title="Không có dự án để điều hành" desc="Bảng điều hành dành cho Giám đốc dự án, Thư ký, Chỉ huy trưởng và Chỉ huy phó." /></div>
        : rows === null ? <Spinner /> : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <Tile icon={Building2} label="Dự án đang theo dõi" value={R.length} note={`${R.filter((r) => r.p.status === 'active').length} đang thi công`} />
              <Tile icon={TrendingDown} label="Dự án chậm tiến độ" value={bad.length} of={R.length} tone={bad.length ? 'bad' : 'ok'} note={bad.length ? bad.slice(0, 2).map((r) => r.p.name).join(', ') + (bad.length > 2 ? '…' : '') : 'Không có dự án chậm'} />
              <Tile icon={AlertTriangle} label="Quá hạn, vướng mắc" value={nLate} tone={nLate ? 'bad' : 'ok'} note={parts(LATE) || 'Không có việc tồn'} />
              <Tile icon={Hourglass} label="Đang chờ duyệt" value={nWait} tone={nWait ? 'warn' : 'ok'} note={parts(WAIT) || 'Đã duyệt hết'} />
              <Tile wide icon={HardHat} label="Cán bộ có mặt hôm nay" value={present} of={staff} note="Theo chấm công tại dự án" />
            </div>

            <div className="grid items-start gap-5 xl:grid-cols-[1.6fr_1fr]">
              <div className="space-y-5"><section className="card">
                <Head title="Tiến độ từng dự án" note="Dự án chậm nhất ở trên cùng">
                  <span className="flex items-center gap-1.5"><i className="h-2.5 w-5 rounded-sm bg-brand-500" />Thực hiện</span><span className="flex items-center gap-1.5"><i className="h-3.5 w-[3px] rounded-sm bg-slate-900" />Kế hoạch đến hôm nay</span></Head>
                <ul className="divide-y divide-slate-100">{R.map((r) => <Progress key={r.p.id} r={r} cht={users[Object.entries(r.p.members ?? {}).find(([, x]) => x === MANAGER_ROLE)?.[0] ?? '']} />)}</ul>
              </section>
              <Labor rows={R} /></div>

                <section className="card">
                  <Head title="Cần xử lý trước" note="Quá hạn lên đầu, bấm để mở đúng chỗ" />
                  {top.length ? <ul className="divide-y divide-slate-100">{top.slice(0, 8).map(({ r, c, n }) => (
                    <li key={r.p.id + c.key}><Link to={`/projects/${r.p.id}/${c.tab}`} className="group flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
                      <span className={clsx('flex h-9 min-w-[36px] items-center justify-center rounded-lg px-1.5 text-base font-semibold tabular-nums', c.group === 'late' ? 'bg-rose-50 text-rose-800' : 'bg-amber-50 text-amber-900')}>{n}</span>
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{c.say[0].toUpperCase() + c.say.slice(1)}</span><span className="block truncate text-xs text-slate-500">{r.p.name}</span></span>
                      {c.group === 'late' ? <AlertTriangle className="h-4 w-4 text-rose-500" aria-label="Quá hạn, vướng mắc" /> : <Clock className="h-4 w-4 text-amber-600" aria-label="Chờ duyệt" />}<ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-slate-600" />
                    </Link></li>))}</ul> : <p className="flex items-center gap-2 px-4 py-6 text-sm text-slate-600"><CheckCircle2 className="h-5 w-5 text-emerald-600" />Không có việc quá hạn hay chờ duyệt.</p>}
                  {top.length > 8 && <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">Còn {top.length - 8} mục khác ở bảng chi tiết bên dưới.</p>}
                </section>
            </div>

            <Detail rows={R} />
          </div>
        )}
    </div>
  );
}

const Head = ({ title, note, children }: { title: string; note?: string; children?: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-100 px-4 py-3"><div className="min-w-[200px] flex-1"><h2 className="font-semibold">{title}</h2>{note && <p className="text-xs text-slate-500">{note}</p>}</div>{children && <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">{children}</div>}</div>
);

function Tile({ icon: I, label, value, of, note, tone, wide }: { wide?: boolean; icon: LucideIcon; label: string; value: number; of?: number; note: string; tone?: 'bad' | 'warn' | 'ok' }) {
  return (
    <div className={clsx('card p-4', wide && 'col-span-2 lg:col-span-1')}><div className="flex items-start gap-2"><p className="flex-1 text-sm text-slate-600">{label}</p><I className={clsx('h-5 w-5 shrink-0', tone === 'bad' ? 'text-rose-600' : tone === 'warn' ? 'text-amber-600' : tone === 'ok' ? 'text-emerald-600' : 'text-brand-600')} /></div>
      <p className="mt-1 text-3xl font-semibold">{value}{of !== undefined && <span className="text-lg font-normal text-slate-500"> / {of}</span>}</p><p className="mt-1 line-clamp-2 text-xs text-slate-500">{note}</p></div>
  );
}

function Progress({ r, cht }: { r: Row; cht?: { displayName: string; photoURL?: string | null } }) {
  const h = health(r), has = r.act !== undefined && !!(r.act || r.plan), d = (r.act ?? 0) - (r.plan ?? 0);
  return (
    <li><Link to={`/projects/${r.p.id}${r.act !== undefined ? '/schedule' : ''}`} className="grid items-center gap-x-5 gap-y-2 px-4 py-3.5 hover:bg-slate-50 sm:grid-cols-[minmax(150px,220px)_1fr_auto]">
      <div className="min-w-0"><p className="truncate font-semibold">{r.p.name}</p><p className="flex items-center gap-1.5 truncate text-xs text-slate-500">{cht ? <><Avatar name={cht.displayName} src={cht.photoURL} size={18} />{cht.displayName}</> : 'Chưa có chỉ huy trưởng'}</p></div>
      {has ? <div>
        <div className="relative h-3 rounded bg-slate-100" role="img" aria-label={`Thực hiện ${vn(r.act!)}%, kế hoạch ${vn(r.plan!)}%`}><div className="h-full rounded bg-brand-500" style={{ width: `${Math.min(100, r.act!)}%` }} /><div className="absolute -bottom-1 -top-1 w-[3px] -translate-x-1/2 rounded-sm bg-slate-900 ring-2 ring-white" style={{ left: `${Math.min(100, r.plan!)}%` }} /></div>
        <p className="mt-2 flex flex-wrap gap-x-4 text-xs text-slate-600"><span>Thực hiện <b className="text-slate-900">{vn(r.act!)}%</b></span><span>Kế hoạch <b className="text-slate-900">{vn(r.plan!)}%</b></span><span>7 ngày qua <b className="text-slate-900">+{vn(Math.max(0, r.week ?? 0))}%</b></span></p></div>
        : <p className="text-sm text-slate-500">{r.act === undefined ? 'Phân hệ tiến độ đang tắt hoặc bạn không có quyền xem' : 'Chưa nhập công việc tiến độ'}</p>}
      <div className="sm:w-36 sm:text-right"><span className={clsx('inline-flex whitespace-nowrap items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium', h.cls)}><h.icon className="h-3.5 w-3.5" />{h.label}</span>{has && Math.abs(d) >= 0.1 && <p className="mt-1 text-xs text-slate-600">{d < 0 ? 'Kém' : 'Hơn'} {vn(Math.abs(d))} điểm %</p>}</div>
    </Link></li>
  );
}

/** quân số thi công 14 ngày (báo cáo ngày, gồm cả nhân lực báo đầu giờ), rê chuột xem từng dự án */
function Labor({ rows }: { rows: Row[] }) {
  const t = todayStr(), ds = Array.from({ length: 14 }, (_, i) => addDays(t, i - 13));
  const v = ds.map((d) => { const by = rows.filter((r) => r.labor?.[d] !== undefined).map((r) => ({ n: r.p.name, v: r.labor![d] })); return { d, by, n: by.reduce((s, x) => s + x.v, 0) }; });
  const max = Math.max(1, ...v.map((x) => x.n)), last = [...v].reverse().find((x) => x.by.length), iMax = v.findIndex((x) => x.n === max);
  return (
    <section className="card"><Head title="Nhân lực thi công 14 ngày qua" note={last ? `Gần nhất: ${last.n} người, ngày ${fmtDate(last.d)}` : 'Số người mỗi ngày, theo báo cáo ngày'} />
      {last ? <div className="px-4 pb-3 pt-7"><div className="flex h-28 items-end gap-[2px] border-b border-slate-300">{v.map((x, i) => (
        <div key={x.d} tabIndex={0} aria-label={`${fmtDate(x.d)}: ${x.by.length ? `${x.n} người` : 'chưa có báo cáo'}`} className="group relative flex h-full flex-1 items-end justify-center outline-none">
          <div className="w-full max-w-[24px] rounded-t bg-brand-500 group-hover:bg-brand-700 group-focus:bg-brand-700" style={{ height: `${(x.n / max) * 100}%` }}>{(i === iMax || x === last) && <span className="absolute left-1/2 -translate-x-1/2 -translate-y-[18px] text-xs font-semibold text-slate-700 group-hover:invisible">{x.n}</span>}</div>
          <div className={clsx('pointer-events-none absolute bottom-full z-10 mb-1 hidden w-max max-w-[220px] rounded-lg bg-slate-900 px-3 py-2 text-xs text-white shadow-lg group-hover:block group-focus:block', i < 4 ? 'left-0' : i > 9 ? 'right-0' : 'left-1/2 -translate-x-1/2')}><p className="font-semibold">{fmtDate(x.d)}: {x.by.length ? `${x.n} người` : 'chưa có báo cáo'}</p>{x.by.map((b) => <p key={b.n} className="flex justify-between gap-4 text-slate-200"><span className="truncate">{b.n}</span><span>{b.v}</span></p>)}</div>
        </div>))}</div>
        <div className="mt-1 flex gap-[2px] text-center text-[11px] text-slate-500">{ds.map((d, i) => <span key={d} className="flex-1 whitespace-nowrap">{(13 - i) % 3 === 0 ? `${d.slice(8)}/${d.slice(5, 7)}` : ''}</span>)}</div></div>
        : <p className="px-4 py-6 text-sm text-slate-500">Chưa có báo cáo ngày nào trong 14 ngày qua.</p>}
    </section>
  );
}

/** ô càng đậm càng nhiều việc tồn */
const heat = (n: number) => (n >= 10 ? 'bg-rose-300 text-rose-950' : n >= 5 ? 'bg-rose-200 text-rose-950' : n >= 2 ? 'bg-rose-100 text-rose-900' : 'bg-rose-50 text-rose-900');
function Detail({ rows }: { rows: Row[] }) {
  const cell = (c: (typeof COLS)[number], n?: number) => (n === undefined ? <span className="text-slate-400" title="Phân hệ đang tắt hoặc bạn không có quyền xem">–</span> : n);
  return (
    <section className="card"><Head title="Chi tiết theo loại việc" note="Bấm vào số để mở đúng phần việc của dự án"><span className="flex items-center gap-1">Ít {['bg-rose-50', 'bg-rose-100', 'bg-rose-200', 'bg-rose-300'].map((c) => <i key={c} className={clsx('h-3.5 w-5 rounded-sm', c)} />)} Nhiều</span></Head>
      <div className="overflow-x-auto"><table className="w-full border-separate border-spacing-[2px] px-2 pb-2 text-sm">
        <thead><tr><th /><th colSpan={LATE.length} className="pt-2 text-xs font-medium text-slate-500">Quá hạn, vướng mắc</th><th colSpan={WAIT.length} className="pt-2 text-xs font-medium text-slate-500">Chờ duyệt</th></tr>
          <tr><th className="px-2 py-1.5 text-left text-xs font-medium text-slate-600">Dự án</th>{COLS.map((c) => <th key={c.key} className="min-w-[76px] px-1 py-1.5 align-bottom text-xs font-medium leading-tight text-slate-600">{c.label}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r.p.id}><th className="max-w-[200px] truncate px-2 py-1 text-left font-medium"><Link to={`/projects/${r.p.id}`} className="hover:text-brand-700 hover:underline">{r.p.name}</Link></th>
          {COLS.map((c) => { const n = r[c.key]; return <td key={c.key} className="h-9 p-0 text-center tabular-nums">{n ? <Link to={`/projects/${r.p.id}/${c.tab}`} title={`${r.p.name}: ${n} ${c.say}`} className={clsx('flex h-9 items-center justify-center rounded font-semibold hover:ring-2 hover:ring-rose-500', heat(n))}>{n}</Link> : <span className="flex h-9 items-center justify-center rounded bg-slate-50 text-slate-500">{cell(c, n)}</span>}</td>; })}</tr>)}
          {rows.length > 1 && <tr><th className="px-2 py-2 text-left font-semibold">Tổng</th>{COLS.map((c) => <td key={c.key} className="py-2 text-center font-semibold tabular-nums">{sum(rows, [c.key])}</td>)}</tr>}</tbody></table></div>
    </section>
  );
}

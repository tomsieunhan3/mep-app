import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getDocs, query } from 'firebase/firestore';
import clsx from 'clsx';
import { Gauge, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { itemsCol, useProjects } from '../lib/hooks';
import { isDirector, moduleEnabled, projectRoleOf } from '../lib/permissions';
import { fmtDate } from '../lib/format';
import { summary, state, todayStr, r1, type SchedTask } from '../lib/schedule';
import { PROJECT_STATUS, type ItemRecord, type Project } from '../lib/types';
import { Badge, Button, EmptyState, PageHeader, Spinner } from '../components/ui';

type Row = {
  p: Project; act?: number; plan?: number; late?: number; over?: number; req?: number; issues?: number; dwg?: number;
  rec?: number; jobs?: number; letters?: number; labor?: number; laborDate?: string; tsWait?: number;
};

/** Các cột của bảng điều hành. Thêm cột = thêm 1 dòng + 1 phép tính trong load(). */
const COLS: { key: keyof Row; label: string; tab: string; hint: string }[] = [
  { key: 'late', label: 'Chậm TĐ', tab: 'schedule', hint: 'Công việc chậm tiến độ' },
  { key: 'over', label: 'Quá hạn', tab: 'schedule', hint: 'Công việc tiến độ quá hạn' },
  { key: 'req', label: 'Đề xuất chờ duyệt', tab: 'materialRequests', hint: 'Đề xuất vật tư chờ duyệt' },
  { key: 'issues', label: 'Vướng mắc mở', tab: 'issues', hint: 'Vướng mắc kỹ thuật chưa đóng' },
  { key: 'dwg', label: 'Bản vẽ cần sửa', tab: 'shopDrawings', hint: 'Shop drawing bị yêu cầu sửa' },
  { key: 'rec', label: 'Hồ sơ không duyệt / trễ', tab: 'records', hint: 'Hồ sơ đệ trình & trình duyệt không được duyệt hoặc quá hạn trình' },
  { key: 'jobs', label: 'Việc giao quá hạn', tab: 'tasks', hint: 'Giao việc quá hạn chưa hoàn thành' },
  { key: 'letters', label: 'Công văn quá hạn', tab: 'rfis', hint: 'Công văn quá hạn xử lý' },
  { key: 'tsWait', label: 'Bảng công chờ duyệt', tab: 'timesheets', hint: 'Bảng công chờ duyệt' },
];

async function all(pid: string, m: string): Promise<ItemRecord[] | null> {
  try { const s = await getDocs(query(itemsCol(pid, m))); return s.docs.map((d) => ({ id: d.id, ...d.data() }) as ItemRecord); } catch { return null; }
}

export default function ControlBoard() {
  const { profile } = useAuth();
  const projects = useProjects();
  const [rows, setRows] = useState<Row[] | null>(null);
  const scope = (projects ?? []).filter((p) => p.status !== 'done' && (isDirector(profile) || ['cht', 'chp'].includes(projectRoleOf(profile, p) ?? '')));

  const load = useCallback(async () => {
    if (!projects) return;
    const d = todayStr();
    const out = await Promise.all(scope.map(async (p): Promise<Row> => {
      const on = (m: string) => moduleEnabled(p, m);
      const [sch, req, iss, dwg, rec, jobs, let_, dr, ts] = await Promise.all([
        on('schedule') ? all(p.id, 'schedule') : null, on('materialRequests') ? all(p.id, 'materialRequests') : null,
        on('issues') ? all(p.id, 'issues') : null, on('shopDrawings') ? all(p.id, 'shopDrawings') : null,
        on('records') ? all(p.id, 'records') : null, on('tasks') ? all(p.id, 'tasks') : null,
        on('rfis') ? all(p.id, 'rfis') : null, on('dailyReports') ? all(p.id, 'dailyReports') : null,
        on('timesheets') ? all(p.id, 'timesheets') : null,
      ]);
      const r: Row = { p };
      if (sch) { const s = summary(sch as SchedTask[], d); r.act = s.act; r.plan = s.plan; r.late = s.n.late; r.over = s.n.over; void state; }
      if (req) r.req = req.filter((x) => x.status === 'Chờ duyệt').length;
      if (iss) r.issues = iss.filter((x) => x.status !== 'Đóng').length;
      if (dwg) r.dwg = dwg.filter((x) => x.status === 'Yêu cầu sửa').length;
      if (rec) r.rec = rec.filter((x) => ['Trả lại', 'Không duyệt – trình lại'].includes(x.status) || (x.due && x.due < d && ['Chưa làm', 'Đang làm', 'Trình ký', 'Đang chuẩn bị', 'Trình nội bộ'].includes(x.status))).length;
      if (jobs) r.jobs = jobs.filter((x) => x.dueDate && x.dueDate < d && !['Hoàn thành', 'Tạm dừng'].includes(x.status)).length;
      if (let_) r.letters = let_.filter((x) => x.replyDue && x.replyDue < d && !['Đã xử lý', 'Đóng', 'Đã trả lời'].includes(x.status)).length;
      if (ts) r.tsWait = ts.filter((x) => x.status === 'Chờ duyệt').length;
      if (dr) { const ok = dr.filter((x) => x.status === 'Đã duyệt'); const lastD = ok.map((x) => x.date).sort().pop(); if (lastD) { r.labor = ok.filter((x) => x.date === lastD).reduce((t, x) => t + (x.labor ?? 0), 0); r.laborDate = lastD; } } // cộng quân số mọi hệ trong ngày gần nhất
      return r;
    }));
    setRows(out.sort((a, b) => ((a.act ?? 0) - (a.plan ?? 0)) - ((b.act ?? 0) - (b.plan ?? 0))));
  }, [projects, scope.map((p) => p.id).join()]);

  useEffect(() => { load(); }, [load]);

  if (!projects) return <Spinner />;
  return (
    <div>
      <PageHeader title="Bảng điều hành" subtitle="Tình hình các dự án đang triển khai – dự án chậm nhất ở trên cùng"
        actions={<Button variant="secondary" onClick={() => { setRows(null); load(); }}><RefreshCw className="h-4 w-4" />Làm mới</Button>} />
      {!scope.length ? <div className="card"><EmptyState icon={Gauge} title="Không có dự án để điều hành" desc="Bảng điều hành dành cho Giám đốc dự án, Chỉ huy trưởng và Chỉ huy phó." /></div>
        : rows === null ? <Spinner /> : (
          <div className="card overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50"><tr>
                <th className="th">Dự án</th><th className="th min-w-[170px]">Tiến độ TH / KH</th>
                {COLS.map((c) => <th key={c.key} className="th text-center" title={c.hint}>{c.label}</th>)}
                <th className="th text-right">Nhân lực gần nhất</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => {
                  const diff = (r.act ?? 0) - (r.plan ?? 0);
                  return (
                    <tr key={r.p.id} className="hover:bg-slate-50">
                      <td className="td"><Link to={`/projects/${r.p.id}`} className="font-semibold text-brand-700 hover:underline">{r.p.code}</Link>
                        <p className="max-w-[220px] truncate text-xs text-slate-500">{r.p.name}</p><Badge className={PROJECT_STATUS[r.p.status]?.color}>{PROJECT_STATUS[r.p.status]?.label}</Badge></td>
                      <td className="td">{r.act === undefined ? <span className="text-slate-300">—</span> : <>
                        <div className="relative h-2.5 rounded-full bg-slate-100">
                          <div className={clsx('h-full rounded-full', diff < -10 ? 'bg-rose-500' : diff < 0 ? 'bg-amber-500' : 'bg-emerald-500')} style={{ width: `${r.act}%` }} />
                          {r.plan! > 0 && r.plan! < 100 && <div className="absolute -top-1 -bottom-1 w-0.5 bg-slate-900" style={{ left: `${r.plan}%` }} />}
                        </div>
                        <p className="mt-1 text-xs"><b>{r1(r.act)}%</b> / {r1(r.plan!)}% <span className={diff < 0 ? 'text-rose-600' : 'text-emerald-600'}>({diff >= 0 ? '+' : ''}{r1(diff)})</span></p></>}
                      </td>
                      {COLS.map((c) => { const v = r[c.key] as number | undefined; return (
                        <td key={c.key} className="td text-center">{v === undefined ? <span className="text-slate-300">—</span>
                          : <Link to={`/projects/${r.p.id}/${c.tab}`} className={clsx('inline-block min-w-[28px] rounded-full px-2 py-0.5 text-sm font-semibold', v > 0 ? 'bg-rose-100 text-rose-700 hover:bg-rose-200' : 'text-slate-400')}>{v}</Link>}</td>
                      ); })}
                      <td className="td text-right">{r.labor !== undefined ? <><b>{r.labor}</b> người<p className="text-xs text-slate-400">{fmtDate(r.laborDate)}</p></> : <span className="text-slate-300">—</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">Bấm vào số để mở đúng phân hệ của dự án. Vạch đen trên thanh tiến độ là mức kế hoạch. "—" là phân hệ đang tắt hoặc bạn không có quyền xem.</p>
          </div>
        )}
    </div>
  );
}

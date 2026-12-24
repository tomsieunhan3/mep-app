import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { getDocs, query, where, type QueryConstraint } from 'firebase/firestore';
import { CalendarClock, ClipboardCheck, Inbox, ListChecks, PackageCheck, RefreshCw, Send, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { itemsCol, useProjects } from '../lib/hooks';
import { can, isDirector, moduleEnabled } from '../lib/permissions';
import { fmtDate, today } from '../lib/format';
import { getModule, type ModuleDef } from '../config/modules';
import type { ItemRecord, Project } from '../lib/types';
import { ActionButtons } from '../components/ActionButtons';
import { Avatar, Badge, Button, PageHeader, Spinner, StatCard } from '../components/ui';
import { ProjectCard } from './Projects';
import { BirthdayCard } from '../components/BirthdayCard';
import { FlowTasks } from '../components/FlowUi';
import { DailyCard } from '../components/Onboard';
import { PunchReminder } from '../components/PunchReminder';

type Row = ItemRecord & { _p: Project; _m: ModuleDef };

/** Các "hộp việc" trên trang Việc của tôi. Thêm hộp mới = thêm 1 phần tử. */
const BOXES: {
  key: string; title: string; icon: any; tone: 'brand' | 'green' | 'amber' | 'rose'; module: string;
  /** điều kiện để người này có hộp này ở dự án đó */
  enabled: (ctx: { can: (a: 'view' | 'approve' | 'edit') => boolean; uid: string; dir: boolean }) => boolean;
  /** hộp chỉ chứa bản ghi của chính mình → không cần quyền Xem cả phân hệ */
  own?: boolean;
  where: (uid: string) => QueryConstraint[];
  filter?: (r: ItemRecord, uid: string) => boolean;
}[] = [
  { key: 'mine', title: 'Việc được giao cho tôi', icon: ListChecks, tone: 'brand', module: 'tasks', own: true,
    enabled: () => true, where: (uid) => [where('assignee', '==', uid)],
    filter: (r) => !['Hoàn thành', 'Tạm dừng'].includes(r.status) },
  { key: 'confirm', title: 'Việc chờ tôi xác nhận', icon: ClipboardCheck, tone: 'amber', module: 'tasks',
    enabled: (c) => c.can('approve'), where: () => [where('status', '==', 'Đã báo xong')] },
  { key: 'sent', title: 'Việc tôi đã giao đang làm', icon: Send, tone: 'green', module: 'tasks',
    enabled: () => true, where: (uid) => [where('createdBy', '==', uid)],
    filter: (r, uid) => r.assignee !== uid && ['Đã giao', 'Đã nhận', 'Làm lại'].includes(r.status) },
  { key: 'req', title: 'Đề xuất vật tư chờ duyệt', icon: PackageCheck, tone: 'rose', module: 'materialRequests',
    enabled: (c) => c.can('approve'), where: () => [where('status', '==', 'Chờ duyệt')] },
  { key: 'issue', title: 'Đề xuất đã gửi phòng VT – chờ vật tư về', icon: PackageCheck, tone: 'amber', module: 'materialRequests',
    enabled: (c) => c.can('edit') && !c.can('approve'), where: () => [where('status', '==', 'Đã gửi')] },
  { key: 'reqBack', title: 'Đề xuất của tôi bị trả lại', icon: PackageCheck, tone: 'rose', module: 'materialRequests', own: true,
    enabled: () => true, where: (uid) => [where('createdBy', '==', uid), where('status', '==', 'Mới lập')], filter: (r) => !!r.rej },
  { key: 'dr', title: 'Báo cáo ngày chờ duyệt', icon: ClipboardCheck, tone: 'amber', module: 'dailyReports',
    enabled: (c) => c.can('approve'), where: () => [where('status', '==', 'Chờ duyệt')] },
  { key: 'drBack', title: 'Báo cáo ngày bị trả lại', icon: ClipboardCheck, tone: 'rose', module: 'dailyReports', own: true,
    enabled: () => true, where: (uid) => [where('createdBy', '==', uid), where('status', '==', 'Trả lại')] },
  { key: 'sf', title: 'Nhật ký an toàn chờ duyệt', icon: ShieldCheck, tone: 'amber', module: 'safety',
    enabled: (c) => c.can('approve'), where: () => [where('status', '==', 'Chờ duyệt')] },
  { key: 'sfBack', title: 'Nhật ký an toàn bị trả lại', icon: ShieldCheck, tone: 'rose', module: 'safety', own: true,
    enabled: () => true, where: (uid) => [where('createdBy', '==', uid), where('status', '==', 'Trả lại')] },
  { key: 'sfFix', title: 'Tồn tại an toàn tôi phải khắc phục', icon: ShieldCheck, tone: 'rose', module: 'safety', own: true,
    enabled: () => true, where: (uid) => [where('assignee', '==', uid), where('status', '==', 'Mở')] },
  { key: 'sfChk', title: 'Tồn tại an toàn đã khắc phục, chờ tôi kiểm tra', icon: ShieldCheck, tone: 'green', module: 'safety', own: true,
    enabled: () => true, where: (uid) => [where('createdBy', '==', uid), where('status', '==', 'Đã khắc phục')] },
  { key: 'wk', title: 'Báo cáo tuần chờ xác nhận', icon: ClipboardCheck, tone: 'amber', module: 'weeklyReports',
    enabled: (c) => c.can('approve'), where: () => [where('status', '==', 'Đã gửi')] },
  { key: 'iss', title: 'Vướng mắc chờ tôi trả lời', icon: ClipboardCheck, tone: 'rose', module: 'issues', own: true,
    enabled: () => true, where: (uid) => [where('assignee', '==', uid), where('status', 'in', ['Mở', 'Hỏi lại'])] },
  { key: 'issMine', title: 'Vướng mắc của tôi đã được trả lời', icon: ClipboardCheck, tone: 'green', module: 'issues', own: true,
    enabled: () => true, where: (uid) => [where('createdBy', '==', uid), where('status', '==', 'Đã trả lời')] },
  { key: 'cv', title: 'Công văn chờ tôi xử lý', icon: ClipboardCheck, tone: 'amber', module: 'rfis', own: true,
    enabled: () => true, where: (uid) => [where('assignee', '==', uid), where('status', 'in', ['Chờ xử lý', 'Đang xử lý'])] },
  { key: 'hs', title: 'Hồ sơ trình nội bộ chờ duyệt', icon: ClipboardCheck, tone: 'amber', module: 'records',
    enabled: (c) => c.can('approve'), where: () => [where('status', 'in', ['Trình nội bộ', 'Trình ký'])] },
  { key: 'hsBack', title: 'Hồ sơ không được duyệt – cần trình lại', icon: ClipboardCheck, tone: 'rose', module: 'records',
    enabled: (c) => c.can('edit'), where: () => [where('status', 'in', ['Không duyệt – trình lại', 'Trả lại'])] },
  { key: 'hsMine', title: 'Hồ sơ tôi phụ trách cần xử lý', icon: ClipboardCheck, tone: 'amber', module: 'records', own: true,
    enabled: () => true, where: (uid) => [where('assignee', '==', uid), where('status', 'in', ['Đang chuẩn bị', 'Không duyệt – trình lại', 'Đã trình TVGS/CĐT'])] },
  { key: 'ts', title: 'Bảng công chờ duyệt', icon: ClipboardCheck, tone: 'amber', module: 'timesheets',
    enabled: (c) => c.can('approve'), where: () => [where('status', '==', 'Chờ duyệt')] },
  { key: 'tsDir', title: 'Bảng công đã duyệt – chờ nhận', icon: ClipboardCheck, tone: 'green', module: 'timesheets',
    enabled: (c) => c.dir, where: () => [where('status', '==', 'Đã duyệt')] },
  { key: 'tsBack', title: 'Bảng công của tôi bị trả lại', icon: ClipboardCheck, tone: 'rose', module: 'timesheets', own: true,
    enabled: () => true, where: (uid) => [where('createdBy', '==', uid), where('status', '==', 'Trả lại')] },
  { key: 'qc', title: 'Chờ nghiệm thu', icon: ShieldCheck, tone: 'amber', module: 'qcInspections',
    enabled: (c) => c.can('approve'), where: () => [where('result', 'in', ['Chờ nghiệm thu', 'Đã khắc phục'])] },
];

export default function Dashboard() {
  const { profile, perms, users } = useAuth();
  const projects = useProjects();
  const [data, setData] = useState<Record<string, Row[]> | null>(null);

  const load = useCallback(async () => {
    if (!projects || !profile) return;
    const uid = profile.uid;
    // Giám đốc có thể có rất nhiều dự án: chỉ xét các dự án đang thi công
    const scope = (isDirector(profile) ? projects.filter((p) => p.status === 'active' || p.memberIds?.includes(uid)) : projects).slice(0, 25);
    const out: Record<string, Row[]> = {};
    await Promise.all(BOXES.flatMap((b) => scope.map(async (p) => {
      const m = getModule(b.module)!;
      if (!moduleEnabled(p, m.key)) return;
      const c = (a: 'view' | 'approve' | 'edit') => can(profile, p, perms, m.key, a);
      if (!c('view') && !b.own) return;
      if (!b.enabled({ can: c, uid, dir: isDirector(profile) })) return;
      const s = await getDocs(query(itemsCol(p.id, m.key), ...b.where(uid))).catch(() => null);
      const rows = (s?.docs ?? []).map((d) => ({ id: d.id, ...d.data(), _p: p, _m: m }) as Row).filter((r) => !b.filter || b.filter(r, uid));
      (out[b.key] ??= []).push(...rows);
    })));
    for (const k in out) out[k].sort((a, b) => (a.dueDate || a.neededDate || a.date || '9').localeCompare(b.dueDate || b.neededDate || b.date || '9'));
    setData(out);
  }, [projects, profile, perms]);

  useEffect(() => { load(); }, [load]);

  if (!projects) return <Spinner />;
  const hour = new Date().getHours();
  const boxes = BOXES.filter((b) => data?.[b.key]?.length);
  const total = (k: string) => data?.[k]?.length ?? 0;

  return (
    <div>
      <PageHeader
        title={`${hour < 12 ? 'Chào buổi sáng' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối'}, ${profile?.displayName.split(' ').slice(-1)[0]} 👋`}
        subtitle="Những việc cần bạn xử lý hôm nay"
        actions={<Button variant="secondary" onClick={() => { setData(null); load(); }}><RefreshCw className="h-4 w-4" />Làm mới</Button>}
      />

      <PunchReminder projects={projects} />
      <DailyCard projects={projects} />
      <FlowTasks projects={projects} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={ListChecks} label="Việc của tôi chưa xong" value={data ? total('mine') : '…'} />
        <StatCard icon={CalendarClock} label="Việc quá hạn" tone="rose"
          value={data ? (data.mine ?? []).filter((r) => r.dueDate && r.dueDate < today()).length : '…'} />
        <StatCard icon={ClipboardCheck} label="Chờ tôi xác nhận / duyệt" tone="amber"
          value={data ? ['confirm', 'req', 'qc', 'dr', 'sf', 'sfChk', 'wk', 'iss', 'cv', 'hs', 'ts', 'tsDir'].reduce((a, k) => a + total(k), 0) : '…'} />
        <StatCard icon={Send} label="Việc tôi đã giao" tone="green" value={data ? total('sent') : '…'} />
      </div>

      {data === null ? <Spinner /> : boxes.length === 0 ? (
        <div className="card mb-6 flex flex-col items-center py-12 text-center">
          <div className="mb-3 rounded-2xl bg-emerald-50 p-3 text-emerald-600"><Inbox className="h-7 w-7" /></div>
          <p className="font-medium">Không có việc nào cần xử lý 🎉</p>
          <p className="text-sm text-slate-500">Việc mới được giao hoặc cần duyệt sẽ hiện ở đây.</p>
        </div>
      ) : (
        <div className="mb-8 grid gap-5 xl:grid-cols-2">
          {boxes.map((b) => (
            <Box key={b.key} title={b.title} icon={b.icon} count={data[b.key].length}>
              {data[b.key].slice(0, 15).map((r) => {
                const due = r.dueDate || r.neededDate || r.date;
                const late = r.dueDate && r.dueDate < today();
                const st = r[r._m.statusField!];
                const who = b.key === 'sent' ? users[r.assignee] : b.key === 'issMine' ? users[r.assignee] : users[r.createdBy];
                return (
                  <div key={`${r._p.id}-${r.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <Avatar name={who?.displayName} src={who?.photoURL} size={30} />
                    <div className="min-w-0 flex-1">
                      <Link to={`/projects/${r._p.id}/${r._m.key}`} className="block truncate text-sm font-medium hover:text-brand-700">
                        {/^\d{4}-\d{2}-\d{2}$/.test(String(r[r._m.titleField])) ? `${r._m.label} ${fmtDate(r[r._m.titleField])}` : r[r._m.titleField] || r._m.label}{typeof r.qty === 'number' ? ` – ${r.qty} ${r.unit ?? ''}` : ''}
                      </Link>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                        <span className="font-medium text-brand-600">{r._p.code}</span>
                        <span>{b.key === 'sent' ? `Giao cho ${who?.displayName ?? '—'}` : `Từ ${who?.displayName ?? '—'}`}</span>
                        {due && <span className={late ? 'flex items-center gap-1 text-rose-600' : 'flex items-center gap-1'}><CalendarClock className="h-3 w-3" />{fmtDate(due)}</span>}
                        {st && <Badge className={r._m.statusColors?.[st]}>{st}</Badge>}
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <ActionButtons size="sm" project={r._p} module={r._m} record={r} onDone={load} />
                    </div>
                  </div>
                );
              })}
            </Box>
          ))}
        </div>
      )}

      <BirthdayCard />
      <h2 className="mb-3 font-semibold">Dự án của tôi</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{projects.slice(0, 6).map((p) => <ProjectCard key={p.id} project={p} />)}</div>
    </div>
  );
}

function Box({ title, icon: Icon, count, children }: { title: string; icon: any; count: number; children: ReactNode }) {
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
        <Icon className="h-4 w-4 text-brand-600" /><p className="flex-1 font-semibold">{title}</p>
        <Badge className="bg-brand-50 text-brand-700">{count}</Badge>
      </div>
      <div className="divide-y divide-slate-100">{children}</div>
    </div>
  );
}

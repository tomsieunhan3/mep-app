import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { deleteField, getCountFromServer, updateDoc, doc, deleteDoc } from 'firebase/firestore';
import clsx from 'clsx';
import { ArrowLeft, LayoutGrid, Settings, Trash2, UserPlus, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { itemsCol, useProject } from '../lib/hooks';
import { can, canManageProject, isDirector, projectRoleOf, moduleEnabled } from '../lib/permissions';
import { db } from '../lib/firebase';
import { fmtDate } from '../lib/format';
import { GROUPS, MODULES, getModule } from '../config/modules';
import { PROJECT_ROLES, MANAGER_ROLE, roleDef } from '../config/roles';
import { PROJECT_STATUS, type Project, type ProjectStatus } from '../lib/types';
import { ModuleView } from '../components/ModuleView';
import SchedulePage from './project/SchedulePage';
import DailyReportsPage from './project/DailyReportsPage';
import WeeklyReportPage from './project/WeeklyReportPage';
import WarehousePage from './project/warehouse/WarehousePage';
import MeetingsPage from './project/MeetingsPage';
import MaterialRequestsPage from './project/MaterialRequestsPage';
import TransfersPage from './project/TransfersPage';
import EquipPage from './project/EquipPage';
import { eqCol, trCol } from '../lib/flows';
import { DEFAULT_DUE, ManpowerCard, manpowerOn } from '../components/Manpower';
import SafetyPage from './project/SafetyPage';
import AttendancePage from './project/AttendancePage';
import SubmittalsPage from './project/SubmittalsPage';
import QcPaymentPage from './project/QcPaymentPage';
import ContractsPage from './project/ContractsPage';
import { AddMemberModal } from '../components/AddMemberModal';
import { setProjectMember } from '../lib/members';
import { ProjectTeamTree } from '../components/OrgChart';
import { Avatar, Badge, Button, Modal, ProgressBar, Spinner, toast } from '../components/ui';

export default function ProjectDetail() {
  const { id, tab = 'overview' } = useParams();
  const project = useProject(id);
  const { profile, perms } = useAuth();
  // thanh tab: tự cuộn để tab đang chọn nằm giữa (không bị che ở mép phải / trái)
  const tabBar = useRef<HTMLDivElement>(null);
  const loaded = !!project;
  useEffect(() => {
    const bar = tabBar.current, el = bar?.querySelector<HTMLElement>('[data-active="1"]');
    if (!bar || !el) return;
    const left = el.getBoundingClientRect().left - bar.getBoundingClientRect().left + bar.scrollLeft - (bar.clientWidth - el.offsetWidth) / 2;
    bar.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
  }, [tab, loaded]);

  if (project === undefined) return <Spinner />;
  if (project === null) return <div className="card p-8 text-center text-slate-500">Không tìm thấy dự án hoặc bạn không có quyền truy cập.</div>;

  const manage = canManageProject(profile, project);
  const enabled = MODULES.filter((m) => moduleEnabled(project, m.key));
  const order = GROUPS.map((g) => g.key);
  const visible = enabled.filter((m) => !m.hidden && (can(profile, project, perms, m.key, 'view') || (m.key === 'qcInspections' && can(profile, project, perms, 'records', 'view'))
    // ai trong dự án cũng tự chấm công, làm đơn nghỉ và xem công của mình
    || (m.key === 'timesheets' && !!projectRoleOf(profile, project))))
    .sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
  const tabs = [
    { key: 'overview', label: 'Tổng quan', icon: LayoutGrid },
    { key: 'members', label: `Thành viên (${project.memberIds?.length ?? 0})`, icon: Users },
    ...visible.map((m) => ({ key: m.key, label: m.label, icon: m.icon })),
    ...(manage ? [{ key: 'settings', label: 'Cài đặt', icon: Settings }] : []),
  ];
  if (!tabs.some((t) => t.key === tab)) return <Navigate to={`/projects/${project.id}`} replace />;
  const st = PROJECT_STATUS[project.status] ?? PROJECT_STATUS.planning;
  const myRole = projectRoleOf(profile, project);

  return (
    <div>
      <Link to="/projects" className="no-print mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand-600"><ArrowLeft className="h-4 w-4" />Dự án</Link>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2"><span className="text-sm font-medium text-brand-600">{project.code}</span><Badge className={project.office ? 'bg-pink-100 text-pink-700' : st.color}>{project.office ? 'Văn phòng' : st.label}</Badge></div>
          <h1 className="text-xl font-semibold sm:text-2xl">{project.name}</h1>
          <p className="text-sm text-slate-500">{[project.client, project.location].filter(Boolean).join(' · ')}</p>
        </div>
        {myRole && <Badge className={roleDef(myRole)?.color}>Vai trò của bạn: {roleDef(myRole)?.label}</Badge>}
      </div>

      <div ref={tabBar} className="no-print -mx-4 mb-5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div className="flex min-w-max gap-1 border-b border-slate-200">
          {tabs.map((t) => (
            <Link key={t.key} to={`/projects/${project.id}${t.key === 'overview' ? '' : `/${t.key}`}`} data-active={tab === t.key ? '1' : undefined}
              className={clsx('flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm transition',
                tab === t.key ? 'border-brand-600 font-medium text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800')}>
              <t.icon className="h-4 w-4" />{t.label}
            </Link>
          ))}
        </div>
      </div>

      {tab === 'overview' && <Overview project={project} visible={visible.map((m) => m.key)} />}
      {tab === 'members' && <Members project={project} manage={manage} />}
      {tab === 'settings' && <ProjectSettings project={project} />}
      {getModule(tab)?.custom === 'schedule' && <SchedulePage project={project} />}
      {getModule(tab)?.custom === 'dailyReports' && <DailyReportsPage project={project} />}
      {getModule(tab)?.custom === 'safety' && <SafetyPage project={project} />}
      {getModule(tab)?.custom === 'transfers' && <TransfersPage project={project} />}
      {getModule(tab)?.custom === 'equip' && <EquipPage project={project} />}
      {getModule(tab)?.custom === 'weeklyReports' && <WeeklyReportPage project={project} />}
      {getModule(tab)?.custom === 'warehouse' && <WarehousePage project={project} />}
      {getModule(tab)?.custom === 'meetings' && <MeetingsPage project={project} />}
      {getModule(tab)?.custom === 'materialRequests' && <MaterialRequestsPage project={project} />}
      {getModule(tab)?.custom === 'timesheets' && <AttendancePage project={project} />}
      {getModule(tab)?.custom === 'submittals' && <SubmittalsPage project={project} />}
      {getModule(tab)?.custom === 'qcPay' && <QcPaymentPage project={project} />}
      {getModule(tab)?.custom === 'contracts' && <ContractsPage project={project} />}
      {getModule(tab) && !getModule(tab)!.custom && <ModuleView key={tab} project={project} module={getModule(tab)!} />}
    </div>
  );
}

function Overview({ project, visible }: { project: Project; visible: string[] }) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    visible.forEach((k) => getCountFromServer(k === 'transfers' ? trCol(project.id) : k === 'equip' ? eqCol(project.id) : itemsCol(project.id, k)).then((s) => setCounts((c) => ({ ...c, [k]: s.data().count }))).catch(() => {}));
  }, [project.id, visible.join()]);
  return (
    <div className="grid gap-5 xl:grid-cols-3">
      <div className="min-w-0 space-y-5 xl:col-span-2">
        {!project.office && <div className="card p-5">
          <div className="mb-2 flex justify-between text-sm"><span className="font-medium">Tiến độ tổng thể</span><span className="font-semibold">{project.progress ?? 0}%</span></div>
          <ProgressBar value={project.progress ?? 0} />
          <div className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <Info label="Khởi công" value={fmtDate(project.startDate) || '—'} />
            <Info label="Hoàn thành" value={fmtDate(project.endDate) || '—'} />
            <Info label="Chủ đầu tư" value={project.client || '—'} />
            <Info label="Nhân sự" value={`${project.memberIds?.length ?? 0} người`} />
          </div>
          {project.description && <p className="mt-4 whitespace-pre-wrap text-sm text-slate-600">{project.description}</p>}
        </div>}
        {manpowerOn(project) && visible.includes('dailyReports') && <ManpowerCard project={project} />}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {visible.map((k) => {
            const m = getModule(k)!;
            return (
              <Link key={k} to={`/projects/${project.id}/${k}`} className="card flex items-center gap-3 p-4 transition hover:shadow-md">
                <div className="rounded-xl bg-brand-50 p-2.5 text-brand-600"><m.icon className="h-5 w-5" /></div>
                <div><p className="text-xs text-slate-500">{m.label}</p><p className="text-lg font-semibold">{counts[k] ?? '…'}</p></div>
              </Link>
            );
          })}
        </div>
      </div>
      <ProjectTeamTree project={project} compact />
    </div>
  );
}

const Info = ({ label, value }: { label: string; value: string }) => (
  <div><p className="text-xs text-slate-500">{label}</p><p className="font-medium">{value}</p></div>
);

function Members({ project, manage }: { project: Project; manage: boolean }) {
  const { users, profile } = useAuth();
  const [adding, setAdding] = useState(false);
  const entries = Object.entries(project.members || {}).sort((a, b) => (roleDef(a[1])?.order ?? 99) - (roleDef(b[1])?.order ?? 99));
  // Chỉ Giám đốc mới bổ nhiệm / gỡ Chỉ huy trưởng
  const roleOptions = PROJECT_ROLES.filter((r) => isDirector(profile) || r.key !== MANAGER_ROLE);

  async function setMember(u: string, r: string | null) {
    try { await setProjectMember(project, u, r); toast(r ? 'Đã cập nhật vai trò' : 'Đã gỡ khỏi dự án'); }
    catch (e: any) { toast(e.code === 'permission-denied' ? 'Không có quyền' : e.message, 'err'); }
  }

  return (
    <div className="card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-4">
        <div>
          <p className="font-semibold">{entries.length} thành viên</p>
          <p className="text-xs text-slate-500">Vai trò tại công trường quyết định quyền của mỗi người trong dự án này.</p>
        </div>
        {manage && <Button onClick={() => setAdding(true)}><UserPlus className="h-4 w-4" />Thêm thành viên</Button>}
      </div>
      <ul className="divide-y divide-slate-100">
        {entries.map(([u, r]) => {
          const p = users[u];
          const locked = r === MANAGER_ROLE && !isDirector(profile);
          return (
            <li key={u} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <Avatar name={p?.displayName} src={p?.photoURL} size={36} />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{p?.displayName ?? u}</p>
                <p className="text-xs text-slate-500">{[p?.title, p?.email, p?.phone].filter(Boolean).join(' · ')}</p>
              </div>
              {manage && !locked ? (
                <>
                  <select className="input w-auto" value={r} onChange={(e) => setMember(u, e.target.value)}>
                    {roleOptions.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
                  </select>
                  <button className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" onClick={() => confirm('Gỡ thành viên khỏi dự án?') && setMember(u, null)}><Trash2 className="h-4 w-4" /></button>
                </>
              ) : <Badge className={roleDef(r)?.color}>{roleDef(r)?.label ?? r}</Badge>}
            </li>
          );
        })}
      </ul>
      <AddMemberModal project={project} open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}

function ProjectSettings({ project }: { project: Project }) {
  const { profile } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({
    name: project.name, code: project.code, client: project.client ?? '', location: project.location ?? '', drAt: project.drAt || DEFAULT_DUE,
    description: project.description ?? '', startDate: project.startDate ?? '', endDate: project.endDate ?? '',
    status: project.status, progress: project.progress ?? 0, modules: MODULES.filter((m) => !m.hidden && moduleEnabled(project, m.key)).map((m) => m.key),
  });
  const [busy, setBusy] = useState(false);
  const toggle = (k: string) => setF({ ...f, modules: f.modules.includes(k) ? f.modules.filter((x) => x !== k) : [...f.modules, k] });

  async function save() {
    if (!/^\d\d:\d\d$/.test(f.drAt)) return toast('Nhập giờ chốt báo nhân lực', 'err');
    setBusy(true);
    const { modules, ...rest } = f;
    const modulesOff = MODULES.filter((m) => !m.hidden && !modules.includes(m.key)).map((m) => m.key);
    try { await updateDoc(doc(db, 'projects', project.id), { ...rest, modulesOff, modules: deleteField() }); toast('Đã lưu cài đặt'); }
    catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="card space-y-4 p-5">
        <p className="font-semibold">Thông tin dự án</p>
        <div><label className="label">Tên dự án</label><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Mã</label><input className="input" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></div>
          <div><label className="label">Trạng thái</label>
            <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as ProjectStatus })}>
              {Object.entries(PROJECT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select></div>
          <div><label className="label">Khởi công</label><input type="date" className="input" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} /></div>
          <div><label className="label">Hoàn thành</label><input type="date" className="input" value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} /></div>
        </div>
        <div><label className="label">Chủ đầu tư / Tổng thầu</label><input className="input" value={f.client} onChange={(e) => setF({ ...f, client: e.target.value })} /></div>
        <div><label className="label">Địa điểm</label><input className="input" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} /></div>
        {!project.office && <div><label className="label" htmlFor="ps-dr">Cán bộ hiện trường báo nhân lực trước</label><input id="ps-dr" type="time" className="input w-auto" value={f.drAt} onChange={(e) => setF({ ...f, drAt: e.target.value })} /><p className="mt-1 text-xs text-slate-500">App nhắc từ 6 giờ sáng, thứ Hai đến thứ Bảy, cho đến khi đã báo.</p></div>}
        <div><label className="label">Tiến độ tổng thể: {f.progress}%</label><input type="range" min={0} max={100} className="w-full accent-brand-600" value={f.progress} onChange={(e) => setF({ ...f, progress: Number(e.target.value) })} /></div>
        <div><label className="label">Mô tả / Phạm vi gói thầu</label><textarea className="input min-h-[80px]" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
      </div>
      <div className="space-y-5">
        <div className="card p-5">
          <p className="mb-1 font-semibold">Phân hệ sử dụng</p>
          <p className="mb-3 text-sm text-slate-500">Bật/tắt các phân hệ cho dự án này.</p>
          <div className="space-y-2">
            {MODULES.filter((m) => !m.hidden).map((m) => (
              <label key={m.key} className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 p-2.5 hover:bg-slate-50">
                <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={f.modules.includes(m.key)} onChange={() => toggle(m.key)} />
                <m.icon className="h-4 w-4 text-slate-500" />
                <div><p className="text-sm font-medium">{m.label}</p><p className="text-xs text-slate-500">{m.description}</p></div>
              </label>
            ))}
          </div>
        </div>
        <div className="flex justify-between">
          {isDirector(profile) && <Button variant="danger" onClick={async () => {
            if (prompt(`Gõ mã dự án "${project.code}" để xác nhận xóa`) !== project.code) return;
            await deleteDoc(doc(db, 'projects', project.id)); nav('/projects');
          }}><Trash2 className="h-4 w-4" />Xóa dự án</Button>}
          <Button loading={busy} onClick={save} className="ml-auto">Lưu cài đặt</Button>
        </div>
      </div>
    </div>
  );
}

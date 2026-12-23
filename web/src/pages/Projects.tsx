import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { Building2, CalendarRange, MapPin, Plus, Search, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useProjects } from '../lib/hooks';
import { isDirector } from '../lib/permissions';
import { db } from '../lib/firebase';
import { fmtDate } from '../lib/format';
import { MANAGER_ROLE } from '../config/roles';
import { PROJECT_STATUS, type Project, type ProjectStatus } from '../lib/types';
import { Avatar, Badge, Button, EmptyState, Modal, PageHeader, ProgressBar, Spinner, toast } from '../components/ui';

export function ProjectCard({ project: p }: { project: Project }) {
  const { users } = useAuth();
  const cht = Object.entries(p.members || {}).find(([, r]) => r === MANAGER_ROLE)?.[0];
  const st = PROJECT_STATUS[p.status] ?? PROJECT_STATUS.planning;
  return (
    <Link to={`/projects/${p.id}`} className="card group block p-4 transition hover:-translate-y-0.5 hover:shadow-md">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium text-brand-600">{p.code}</p>
          <p className="truncate font-semibold text-slate-900 group-hover:text-brand-700">{p.name}</p>
        </div>
        <Badge className={p.office ? 'bg-pink-100 text-pink-700' : st.color}>{p.office ? 'Văn phòng' : st.label}</Badge>
      </div>
      {p.location && <p className="mb-1 flex items-center gap-1.5 text-xs text-slate-500"><MapPin className="h-3.5 w-3.5" />{p.location}</p>}
      {(p.startDate || p.endDate) && <p className="mb-3 flex items-center gap-1.5 text-xs text-slate-500"><CalendarRange className="h-3.5 w-3.5" />{fmtDate(p.startDate)} → {fmtDate(p.endDate)}</p>}
      {p.office ? <p className="mb-3 text-xs text-slate-500">Chấm công, nghỉ phép và giao việc cho cán bộ ở công ty</p> : <div className="mb-3">
        <div className="mb-1 flex justify-between text-xs"><span className="text-slate-500">Tiến độ</span><span className="font-medium">{p.progress ?? 0}%</span></div>
        <ProgressBar value={p.progress ?? 0} />
      </div>}
      <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
        {p.office ? <span>Giám đốc dự án quản lý</span> : <span className="flex items-center gap-1.5">
          <Avatar name={users[cht ?? '']?.displayName} src={users[cht ?? '']?.photoURL} size={22} />
          CHT: {users[cht ?? '']?.displayName ?? 'Chưa có'}
        </span>}
        <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5" />{p.memberIds?.length ?? 0}</span>
      </div>
    </Link>
  );
}

export default function Projects() {
  const { profile, userList } = useAuth();
  const projects = useProjects();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: '', code: '', client: '', location: '', startDate: '', endDate: '', status: 'planning' as ProjectStatus, chtId: '' });
  const [busy, setBusy] = useState(false);

  async function create() {
    if (!form.name || !form.code) return toast('Nhập tên và mã dự án', 'err');
    setBusy(true);
    try {
      const { chtId, ...rest } = form;
      const members = chtId ? { [chtId]: MANAGER_ROLE } : {};
      const ref = await addDoc(collection(db, 'projects'), {
        ...rest, progress: 0, members, memberIds: Object.keys(members), createdBy: profile!.uid, createdAt: serverTimestamp(),
      });
      setCreating(false);
      nav(`/projects/${ref.id}`);
    } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  }

  if (!projects) return <Spinner />;
  const list = projects.filter((p) => (!status || p.status === status) && (!q || `${p.name} ${p.code} ${p.client ?? ''}`.toLowerCase().includes(q.toLowerCase())));

  return (
    <div>
      <PageHeader title="Dự án" subtitle={`${projects.filter((p) => !p.office).length} dự án`}
        actions={isDirector(profile) && <Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" />Tạo dự án</Button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <input className="input pl-8" placeholder="Tìm theo tên, mã, chủ đầu tư…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Tất cả trạng thái</option>
          {Object.entries(PROJECT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </div>
      {list.length === 0 ? <div className="card"><EmptyState icon={Building2} title="Không có dự án" /></div> :
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{list.map((p) => <ProjectCard key={p.id} project={p} />)}</div>}

      <Modal open={creating} onClose={() => setCreating(false)} title="Tạo dự án mới" wide
        footer={<><Button variant="secondary" onClick={() => setCreating(false)}>Hủy</Button><Button loading={busy} onClick={create}>Tạo dự án</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className="label">Tên dự án *</label><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="VD: Tòa nhà văn phòng ABC Tower – gói thầu MEP" /></div>
          <div><label className="label">Mã dự án *</label><input className="input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="VD: ABC-T01" /></div>
          <div><label className="label">Chủ đầu tư / Tổng thầu</label><input className="input" value={form.client} onChange={(e) => setForm({ ...form, client: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className="label">Địa điểm</label><input className="input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></div>
          <div><label className="label">Ngày khởi công</label><input type="date" className="input" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></div>
          <div><label className="label">Ngày hoàn thành</label><input type="date" className="input" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></div>
          <div><label className="label">Trạng thái</label>
            <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as ProjectStatus })}>
              {Object.entries(PROJECT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select></div>
          <div><label className="label">Chỉ huy trưởng</label>
            <select className="input" value={form.chtId} onChange={(e) => setForm({ ...form, chtId: e.target.value })}>
              <option value="">— Chọn sau —</option>
              {userList.filter((u) => u.active).map((u) => <option key={u.uid} value={u.uid}>{u.displayName} – {u.email}</option>)}
            </select></div>
        </div>
      </Modal>
    </div>
  );
}

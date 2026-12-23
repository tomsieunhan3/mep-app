import { Crown } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useProjects } from '../lib/hooks';
import { ProjectTeamTree } from '../components/OrgChart';
import { OfficeStaff } from '../components/OfficeStaff';
import { Avatar, PageHeader, Spinner } from '../components/ui';

export default function OrgPage() {
  const { userList } = useAuth();
  const projects = useProjects();
  if (!projects) return <Spinner />;
  const directors = userList.filter((u) => u.role === 'director' && u.active);
  return (
    <div>
      <PageHeader title="Sơ đồ tổ chức" subtitle="Giám đốc dự án → khối văn phòng công ty và Chỉ huy trưởng, các bộ phận tại từng dự án" />
      <div className="mb-2 flex flex-col items-center">
        <div className="flex flex-wrap justify-center gap-3">
          {(directors.length ? directors : [undefined]).map((d, i) => (
            <div key={i} className="flex items-center gap-3 rounded-2xl bg-gradient-to-br from-brand-600 to-cyan-500 px-5 py-3 text-white shadow-lg">
              <Avatar name={d?.displayName} src={d?.photoURL} size={40} />
              <div><p className="flex items-center gap-1 text-xs text-white/80"><Crown className="h-3.5 w-3.5" />Giám đốc dự án</p><p className="font-semibold">{d?.displayName ?? 'Chưa phân công'}</p></div>
            </div>
          ))}
        </div>
        <div className="h-6 w-px bg-slate-300" />
      </div>
      <OfficeStaff projects={projects} />
      <div className="grid gap-4 border-t-2 border-slate-200 pt-6 lg:grid-cols-2">
        {projects.filter((p) => !p.office).map((p) => <ProjectTeamTree key={p.id} project={p} link />)}
      </div>
    </div>
  );
}

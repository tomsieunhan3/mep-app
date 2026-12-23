import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, X } from 'lucide-react';
import { PROJECT_ROLES, MANAGER_ROLE } from '../config/roles';
import { useAuth } from '../context/AuthContext';
import { canManageProject, isDirector } from '../lib/permissions';
import { setProjectMember } from '../lib/members';
import type { Project, UserProfile } from '../lib/types';
import { AddMemberModal } from './AddMemberModal';
import { Avatar, Badge, toast } from './ui';

function Person({ u, sub, onRemove }: { u?: UserProfile; sub?: string; onRemove?: () => void }) {
  return (
    <div className="group flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 shadow-sm">
      <Avatar name={u?.displayName} src={u?.photoURL} size={26} />
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-sm font-medium">{u?.displayName ?? 'Chưa có'}</p>
        {sub && <p className="truncate text-[11px] text-slate-500">{sub}</p>}
      </div>
      {onRemove && (
        <button title="Gỡ khỏi dự án" onClick={onRemove} className="hidden rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 group-hover:block"><X className="h-3.5 w-3.5" /></button>
      )}
    </div>
  );
}

/** Cây tổ chức 1 dự án: CHT → các bộ phận. Người quản lý có thể thêm/gỡ trực tiếp. */
export function ProjectTeamTree({ project, link, compact }: { project: Project; link?: boolean; compact?: boolean }) {
  const { users, profile } = useAuth();
  const manage = canManageProject(profile, project);
  const [addRole, setAddRole] = useState<string | null>(null);
  const entries = Object.entries(project.members || {});
  const managers = entries.filter(([, r]) => r === MANAGER_ROLE);
  const groups = PROJECT_ROLES.filter((r) => r.key !== MANAGER_ROLE)
    .map((r) => ({ role: r, people: entries.filter(([, x]) => x === r.key).map(([uid]) => uid) }))
    // vai trò văn phòng chỉ hiện ở công trường khi có người phụ trách, và ngược lại
    .filter((g) => !!g.role.office === !!project.office || g.people.length);

  const remove = (uid: string) => async () => {
    if (!confirm(`Gỡ ${users[uid]?.displayName ?? ''} khỏi dự án?`)) return;
    try { await setProjectMember(project, uid, null); } catch (e: any) { toast(e.message, 'err'); }
  };
  const AddBtn = ({ role }: { role: string }) => (
    <button onClick={() => setAddRole(role)} className="flex w-full items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 py-1 text-xs text-slate-500 hover:border-brand-400 hover:bg-brand-50 hover:text-brand-700">
      <Plus className="h-3.5 w-3.5" />Thêm
    </button>
  );

  return (
    <div className="card p-4">
      <div className="mb-3 flex items-center justify-between">
        {link ? <Link to={`/projects/${project.id}`} className="font-semibold hover:text-brand-700">{project.name}</Link> : <p className="font-semibold">{project.office ? 'Cán bộ văn phòng' : 'Ban chỉ huy công trường'}</p>}
        <Badge>{project.code}</Badge>
      </div>
      <div className="flex flex-col items-center">
        {!project.office && <><div className="flex w-full max-w-xs flex-col gap-1.5">
          {managers.map(([uid]) => <Person key={uid} u={users[uid]} sub="Chỉ huy trưởng" onRemove={isDirector(profile) ? remove(uid) : undefined} />)}
          {!managers.length && <Person sub="Chỉ huy trưởng" />}
          {isDirector(profile) && !managers.length && <AddBtn role={MANAGER_ROLE} />}
        </div>
        <div className="h-4 w-px bg-slate-300" /></>}
        <div className={`grid w-full gap-2 border-t border-slate-300 pt-4 ${compact ? 'grid-cols-2' : 'sm:grid-cols-2 xl:grid-cols-3'}`}>
          {groups.map(({ role, people }) => (
            <div key={role.key} className="min-w-0 rounded-lg bg-slate-50 p-2">
              <div className="mb-1.5"><Badge className={`${role.color} whitespace-normal`}>{role.label}</Badge></div>
              <div className="space-y-1.5">
                {people.map((uid) => <Person key={uid} u={users[uid]} onRemove={manage ? remove(uid) : undefined} />)}
                {!people.length && !manage && <p className="px-1 text-xs text-slate-400">Chưa phân công</p>}
                {manage && <AddBtn role={role.key} />}
              </div>
            </div>
          ))}
        </div>
      </div>
      {manage && <AddMemberModal project={project} open={!!addRole} defaultRole={addRole ?? undefined} onClose={() => setAddRole(null)} />}
    </div>
  );
}

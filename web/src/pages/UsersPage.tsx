import { useState } from 'react';
import { deleteField, doc, updateDoc, writeBatch } from 'firebase/firestore';
import { Pencil, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db } from '../lib/firebase';
import { GLOBAL_ROLES, PROJECT_ROLES, roleDef, type GlobalRole } from '../config/roles';
import { useProjects } from '../lib/hooks';
import { dobDM, isBirthdayToday } from '../lib/birthday';
import { setProjectMember } from '../lib/members';
import type { UserProfile } from '../lib/types';
import { Avatar, Badge, Button, Modal, PageHeader, toast } from '../components/ui';

export default function UsersPage() {
  const { userList, profile } = useAuth();
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<UserProfile | null>(null);
  const projects = useProjects() ?? [];
  // vai trò tại từng dự án đang chỉnh: { projectId: roleKey | '' }
  const [assign, setAssign] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const openEdit = (u: UserProfile) => {
    setEdit({ ...u });
    setAssign(Object.fromEntries(projects.map((p) => [p.id, p.members?.[u.uid] ?? ''])));
  };
  const [del, setDel] = useState<UserProfile | null>(null);
  const delIn = del ? projects.filter((p) => p.members?.[del.uid] || p.memberIds?.includes(del.uid)) : [];
  /** xóa hồ sơ trong app và gỡ khỏi mọi dự án; tài khoản đăng nhập phải xóa ở Firebase Authentication */
  async function remove() {
    if (!del) return; setSaving(true);
    try {
      const b = writeBatch(db);
      delIn.forEach((p) => b.update(doc(db, 'projects', p.id), { [`members.${del.uid}`]: deleteField(), memberIds: (p.memberIds ?? []).filter((x) => x !== del.uid) }));
      b.delete(doc(db, 'users', del.uid)); await b.commit(); toast(`Đã xóa ${del.displayName}`); setDel(null);
    } catch (e: any) { toast(e.code === 'permission-denied' ? 'Chỉ Quản trị hệ thống được xóa người dùng' : e.message, 'err'); } finally { setSaving(false); }
  }
  const list = userList.filter((u) => `${u.displayName} ${u.email}`.toLowerCase().includes(q.toLowerCase()));

  async function save() {
    if (!edit) return;
    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', edit.uid), { displayName: edit.displayName, phone: edit.phone ?? '', title: edit.title ?? '', dob: edit.dob ?? '', role: edit.role, active: edit.active });
      for (const p of projects) {
        const cur = p.members?.[edit.uid] ?? '';
        if (assign[p.id] !== undefined && assign[p.id] !== cur) await setProjectMember(p, edit.uid, assign[p.id] || null);
      }
      toast('Đã cập nhật'); setEdit(null);
    } catch (e: any) { toast(e.message, 'err'); } finally { setSaving(false); }
  }

  return (
    <div>
      <PageHeader title="Người dùng" subtitle="Người mới đăng ký sẽ ở vai trò Nhân viên. Cấp quyền Giám đốc dự án / Quản trị tại đây." />
      <div className="relative mb-4 max-w-sm">
        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
        <input className="input pl-8" placeholder="Tìm người dùng…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead className="bg-slate-50"><tr><th className="th">Họ tên</th><th className="th">Chức danh</th><th className="th">Sinh nhật</th><th className="th">Dự án tham gia</th><th className="th">Điện thoại</th><th className="th">Vai trò hệ thống</th><th className="th">Trạng thái</th><th className="th" /></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {list.map((u) => (
              <tr key={u.uid} className="hover:bg-slate-50">
                <td className="td"><div className="flex items-center gap-2.5"><Avatar name={u.displayName} src={u.photoURL} /><div><p className="font-medium">{u.displayName}</p><p className="text-xs text-slate-500">{u.email}</p></div></div></td>
                <td className="td">{u.title || '—'}</td>
                <td className="td whitespace-nowrap">{u.dob ? <>{dobDM(u.dob)}{isBirthdayToday(u) && ' 🎂'}</> : '—'}</td>
                <td className="td">
                  <div className="flex flex-wrap gap-1">
                    {projects.filter((p) => p.members?.[u.uid]).map((p) => (
                      <Badge key={p.id} className={roleDef(p.members[u.uid])?.color}>{p.code}: {roleDef(p.members[u.uid])?.short}</Badge>
                    ))}
                    {!projects.some((p) => p.members?.[u.uid]) && <span className="text-xs text-slate-400">Chưa phân công</span>}
                  </div>
                </td>
                <td className="td">{u.phone || '—'}</td>
                <td className="td"><Badge className={u.role === 'admin' ? 'bg-rose-100 text-rose-700' : u.role === 'director' ? 'bg-brand-100 text-brand-700' : undefined}>{GLOBAL_ROLES.find((r) => r.key === u.role)?.label}</Badge></td>
                <td className="td">{u.active ? <Badge className="bg-emerald-100 text-emerald-700">Hoạt động</Badge> : <Badge>Đã khóa</Badge>}</td>
                <td className="td whitespace-nowrap"><button aria-label={`Sửa ${u.displayName}`} className="rounded p-1 text-slate-400 hover:text-brand-600" onClick={() => openEdit(u)}><Pencil className="h-4 w-4" /></button>{u.uid !== profile?.uid && <button aria-label={`Xóa ${u.displayName}`} title="Xóa người dùng" className="ml-1 rounded p-1 text-slate-400 hover:text-rose-600" onClick={() => setDel(u)}><Trash2 className="h-4 w-4" /></button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Modal open={!!del} onClose={() => setDel(null)} title="Xóa người dùng"
        footer={<><Button variant="secondary" onClick={() => setDel(null)}>Hủy</Button><Button variant="danger" loading={saving} onClick={remove}><Trash2 className="h-4 w-4" />Xóa hẳn</Button></>}>
        {del && <div className="space-y-3 text-sm"><p>Xóa <b>{del.displayName}</b> ({del.email}) khỏi app{delIn.length ? <> và gỡ khỏi dự án {delIn.map((p) => p.name).join(', ')}</> : ''}? Không khôi phục được.</p>
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">Phiếu, báo cáo người này đã lập vẫn còn nhưng không hiện tên nữa. Với cán bộ thật đã nghỉ việc, nên bấm bút chì và bỏ chọn "Cho phép đăng nhập & làm việc" thay vì xóa.</p>
          <p className="text-slate-600">Tài khoản đăng nhập nằm ở Firebase Console, mục Authentication. Nếu chưa xóa ở đó, người này đăng nhập lại sẽ hiện lại ở đây với vai trò Nhân viên.</p></div>}
      </Modal>
      <Modal open={!!edit} wide onClose={() => setEdit(null)} title="Chỉnh sửa người dùng"
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Hủy</Button><Button loading={saving} onClick={save}>Lưu</Button></>}>
        {edit && (
          <div className="space-y-4">
            <div><label className="label">Họ tên</label><input className="input" value={edit.displayName} onChange={(e) => setEdit({ ...edit, displayName: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Chức danh</label><input className="input" list="title-suggest" value={edit.title ?? ''} onChange={(e) => setEdit({ ...edit, title: e.target.value })} placeholder="VD: Kỹ sư điện" />
                <datalist id="title-suggest">
                  {['Giám đốc dự án', ...PROJECT_ROLES.map((r) => r.label), 'Kỹ sư điện', 'Kỹ sư cấp thoát nước', 'Kỹ sư HVAC', 'Kỹ sư PCCC'].map((t) => <option key={t} value={t} />)}
                </datalist></div>
              <div><label className="label">Điện thoại</label><input className="input" value={edit.phone ?? ''} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></div>
              <div><label className="label">Ngày sinh</label><input type="date" className="input" value={edit.dob ?? ''} onChange={(e) => setEdit({ ...edit, dob: e.target.value })} /></div>
            </div>
            <div><label className="label">Vai trò hệ thống</label>
              <div className="space-y-2">
                {GLOBAL_ROLES.map((r) => (
                  <label key={r.key} className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 p-2.5 hover:bg-slate-50">
                    <input type="radio" className="mt-1 accent-brand-600" checked={edit.role === r.key} disabled={edit.uid === profile?.uid} onChange={() => setEdit({ ...edit, role: r.key as GlobalRole })} />
                    <div><p className="text-sm font-medium">{r.label}</p><p className="text-xs text-slate-500">{r.desc}</p></div>
                  </label>
                ))}
              </div></div>
            <div>
              <label className="label">Vai trò tại các dự án (bộ phận công trường)</label>
              <p className="mb-2 text-xs text-slate-500">Đây là phần quyết định quyền của người này tại công trường. "Chức danh" ở trên chỉ để hiển thị.</p>
              {projects.length === 0 ? <p className="text-sm text-slate-400">Chưa có dự án nào.</p> : (
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {projects.map((p) => (
                    <div key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                      <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{p.name}</p><p className="text-xs text-slate-500">{p.code}</p></div>
                      <select className="input w-auto" value={assign[p.id] ?? ''} onChange={(e) => setAssign({ ...assign, [p.id]: e.target.value })}>
                        <option value="">— Không tham gia —</option>
                        {PROJECT_ROLES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                      </select>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand-600" checked={edit.active} disabled={edit.uid === profile?.uid} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />Cho phép đăng nhập & làm việc</label>
          </div>
        )}
      </Modal>
    </div>
  );
}

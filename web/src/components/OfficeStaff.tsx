/** Khối văn phòng công ty: thư ký, cán bộ hồ sơ… phụ trách linh hoạt nhiều dự án; chấm công tại "Văn phòng công ty" */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { Building, MapPin, Pencil, Plus } from 'lucide-react';
import { MODULES } from '../config/modules';
import { PROJECT_ROLES, isOfficeRole, roleDef } from '../config/roles';
import { useAuth } from '../context/AuthContext';
import { attOf } from '../lib/attendance';
import { db } from '../lib/firebase';
import { setProjectMember } from '../lib/members';
import { isDirector } from '../lib/permissions';
import type { Project } from '../lib/types';
import { DeptButton } from './Departments';
import { Avatar, Badge, Button, Modal, toast } from './ui';

/** phân hệ dùng cho văn phòng; các phân hệ công trường khác tắt */
const KEEP = ['tasks', 'timesheets', 'meetings', 'rfis', 'documents', 'equip'];
const officeRoles = () => PROJECT_ROLES.filter((r) => r.office);

export function OfficeStaff({ projects }: { projects: Project[] }) {
  const { users, profile } = useAuth(), dir = isDirector(profile);
  const office = projects.find((p) => p.office), sites = projects.filter((p) => !p.office);
  const [edit, setEdit] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const ids = [...new Set([...Object.keys(office?.members ?? {}), ...sites.flatMap((p) => Object.entries(p.members ?? {}).filter(([, r]) => isOfficeRole(r)).map(([u]) => u))])]
    .sort((a, b) => (users[a]?.displayName ?? '').localeCompare(users[b]?.displayName ?? '', 'vi'));
  async function setup() {
    setBusy(true);
    try {
      await addDoc(collection(db, 'projects'), { name: 'Văn phòng công ty', code: 'VP', client: '', location: '', startDate: '', endDate: '', status: 'active', progress: 0, office: true, modulesOff: MODULES.map((m) => m.key).filter((k) => !KEEP.includes(k)), members: {}, memberIds: [], createdBy: profile!.uid, createdAt: serverTimestamp() });
      toast('Đã tạo Văn phòng công ty. Vào Cài đặt chấm công để đặt vị trí.');
    } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  }
  if (!dir && !ids.length) return null;
  return (
    <div className="card mb-6">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3"><Building className="h-4 w-4 text-brand-600" /><div className="flex-1"><p className="font-semibold">Khối văn phòng công ty</p><p className="text-xs text-slate-500">Làm việc tại công ty, phụ trách linh hoạt nhiều dự án</p></div>
        {dir && <DeptButton small />}{dir && <Button size="sm" onClick={() => setEdit('')}><Plus className="h-3.5 w-3.5" />Phân công</Button>}</div>
      {dir && !office && <div className="flex flex-wrap items-center gap-3 border-b border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-900"><p className="flex-1">Chưa có nơi chấm công cho cán bộ ở công ty. Tạo "Văn phòng công ty" để họ chấm công, làm đơn nghỉ phép; Giám đốc duyệt.</p><Button size="sm" variant="secondary" loading={busy} onClick={setup}>Tạo Văn phòng công ty</Button></div>}
      {office && <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-100 bg-slate-50 px-4 py-2 text-sm"><MapPin className="h-4 w-4 text-slate-400" /><Link className="font-medium text-brand-600 hover:underline" to={`/projects/${office.id}`}>{office.name}</Link>
        {dir && (Object.keys(attOf(office).sites).length ? <Link className="text-slate-600 hover:underline" to={`/projects/${office.id}/timesheets?v=track`}>Theo dõi chấm công</Link> : <Link className="font-medium text-amber-700 hover:underline" to={`/projects/${office.id}/timesheets?v=set`}>Chưa đặt vị trí chấm công, bấm để đặt</Link>)}</div>}
      {ids.length ? <ul className="divide-y divide-slate-100">{ids.map((u) => { const inP = sites.filter((p) => isOfficeRole(p.members?.[u])), roles = [...new Set([...(office?.members?.[u] ? [office.members[u]] : []), ...inP.map((p) => p.members[u])])]; return (
        <li key={u} className="flex flex-wrap items-center gap-3 px-4 py-3"><Avatar name={users[u]?.displayName} src={users[u]?.photoURL} size={36} />
          <div className="min-w-[200px] flex-1"><p className="text-sm font-medium">{users[u]?.displayName ?? u} {roles.map((r) => <Badge key={r} className={roleDef(r)?.color}>{roleDef(r)?.label}</Badge>)}</p>
            <div className="mt-1 flex flex-wrap items-center gap-1 text-xs text-slate-500">{inP.length ? <>Phụ trách: {inP.map((p) => <Link key={p.id} to={`/projects/${p.id}`} className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700 hover:bg-slate-200">{p.name}</Link>)}</> : 'Chưa phụ trách dự án nào'}{dir && office && !office.members?.[u] && <span className="text-amber-700"> · chưa thuộc Văn phòng công ty nên chưa chấm công được tại công ty</span>}</div></div>
          {dir && <Button size="sm" variant="ghost" onClick={() => setEdit(u)}><Pencil className="h-3.5 w-3.5" />Đổi dự án</Button>}</li>); })}</ul>
        : <p className="px-4 py-6 text-center text-sm text-slate-500">Chưa có cán bộ văn phòng. Bấm Phân công để thêm người; bấm Bộ phận để thêm bộ phận khác.</p>}
      {edit !== null && <AssignModal uid={edit} office={office} sites={sites} onClose={() => setEdit(null)} />}
    </div>
  );
}

function AssignModal({ uid, office, sites, onClose }: { uid: string; office?: Project; sites: Project[]; onClose: () => void }) {
  const { userList } = useAuth();
  const all = [...(office ? [office] : []), ...sites], open = sites.filter((p) => p.status !== 'done');
  const [u, setU] = useState(uid), [role, setRole] = useState(officeRoles()[0].key), [sel, setSel] = useState<Set<string>>(new Set()), [busy, setBusy] = useState(false);
  // vai trò đang giữ ở dự án: vai trò văn phòng thì sửa được, vai trò công trường (VD KTHT) thì giữ nguyên
  const cur = (p: Project) => p.members?.[u], locked = (p: Project) => !!cur(p) && !isOfficeRole(cur(p));
  useEffect(() => { const held = all.filter((p) => isOfficeRole(cur(p))); setSel(new Set([...held.map((p) => p.id), ...(u && office && !cur(office) ? [office.id] : [])])); if (held[0]) setRole(cur(held[0])!); }, [u]);
  const flip = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  async function save() {
    setBusy(true); let n = 0;
    try {
      for (const p of all) { if (locked(p)) continue; const want = sel.has(p.id) ? role : null; if ((cur(p) ?? null) !== want) { await setProjectMember(p, u, want); n++; } }
      toast(n ? 'Đã lưu phân công' : 'Không có thay đổi'); onClose();
    } catch (e: any) { toast(e.code === 'permission-denied' ? 'Bạn không có quyền' : e.message, 'err'); } finally { setBusy(false); }
  }
  const line = (p: Project) => <label key={p.id} className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-slate-50"><input type="checkbox" className="h-4 w-4 accent-brand-600" disabled={locked(p)} checked={locked(p) || sel.has(p.id)} onChange={() => flip(p.id)} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{p.name}</span><span className="text-xs text-slate-500">{p.office ? 'Chấm công và nghỉ phép tại công ty' : p.code}</span></span>{locked(p) && <span className="text-xs text-slate-500">Đang là {roleDef(cur(p))?.label}</span>}</label>;
  return (
    <Modal open onClose={onClose} title="Phân công cán bộ văn phòng" footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button disabled={!u} loading={busy} onClick={save}>Lưu</Button></>}>
      <div className="space-y-4">
        <div><label className="label" htmlFor="of-u">Nhân sự</label><select id="of-u" className="input" value={u} disabled={!!uid} onChange={(e) => setU(e.target.value)}><option value="">— Chọn —</option>{userList.filter((x) => x.active !== false || x.uid === uid).map((x) => <option key={x.uid} value={x.uid}>{x.displayName}{x.title ? ` – ${x.title}` : ''}</option>)}</select><p className="mt-1 text-xs text-slate-500">Người mới cần tự đăng ký tài khoản trước.</p></div>
        <div><p className="label">Vai trò</p><div className="flex flex-wrap gap-4">{officeRoles().map((r) => <label key={r.key} className="flex items-center gap-2 text-sm"><input type="radio" name="of-r" className="accent-brand-600" checked={role === r.key} onChange={() => setRole(r.key)} />{r.label}</label>)}</div></div>
        {u && <>
          {office && <div className="rounded-lg border border-slate-200">{line(office)}</div>}
          <div><div className="mb-1 flex items-center justify-between"><p className="label !mb-0">Dự án phụ trách</p><button className="text-xs font-medium text-brand-600 hover:underline" onClick={() => { const ids = open.filter((p) => !locked(p)).map((p) => p.id), on = ids.every((i) => sel.has(i)); setSel((s) => { const n = new Set(s); ids.forEach((i) => (on ? n.delete(i) : n.add(i))); return n; }); }}>Chọn / bỏ tất cả</button></div>
            <div className="max-h-64 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200">{sites.filter((p) => p.status !== 'done' || cur(p)).map(line)}{!sites.length && <p className="px-3 py-3 text-sm text-slate-500">Chưa có dự án.</p>}</div></div></>}
      </div>
    </Modal>
  );
}

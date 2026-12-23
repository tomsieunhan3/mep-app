/** Thêm / đổi tên / xóa bộ phận (văn phòng hoặc công trường). Lưu ở config/roles; quyền ban đầu chép từ một bộ phận có sẵn. */
import { useState } from 'react';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { Plus, Save, Trash2, UsersRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { MODULES, PERM_ACTIONS } from '../config/modules';
import { MANAGER_ROLE, PROJECT_ROLES, type CustomRole } from '../config/roles';
import { db } from '../lib/firebase';
import { useProjects } from '../lib/hooks';
import { permsPayload } from '../lib/permissions';
import type { PermMap } from '../lib/types';
import { Badge, Button, Modal, toast } from './ui';

/** quyền tối thiểu: xem việc, tài liệu, biên bản họp; tự chấm công */
const BASIC: Record<string, string[]> = { tasks: ['view'], documents: ['view', 'create'], meetings: ['view'], timesheets: ['create'] };
const MONEY = ['boq', 'contractFinance', 'boqSplit'];
const shortOf = (l: string) => l.replace(/^(cán bộ|bộ phận|phòng|nhân viên|kỹ sư)\s+/i, '').split(/\s+/).map((w) => w[0]).join('').toUpperCase().slice(0, 4);

export function DeptButton({ small }: { small?: boolean }) {
  const [open, setOpen] = useState(false);
  return <><Button size={small ? 'sm' : undefined} variant="secondary" onClick={() => setOpen(true)}><UsersRound className="h-4 w-4" />Bộ phận</Button>{open && <DeptModal onClose={() => setOpen(false)} />}</>;
}

function DeptModal({ onClose }: { onClose: () => void }) {
  const { customRoles, perms, profile } = useAuth(), projects = useProjects() ?? [];
  const [f, setF] = useState({ label: '', short: '', office: true, from: 'basic' }), [names, setNames] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false);
  const used = (k: string) => projects.filter((p) => Object.values(p.members ?? {}).includes(k)).length;
  const money = f.from !== 'basic' && MONEY.some((m) => perms[m]?.view?.includes(f.from));
  const taken = (l: string, but = '') => PROJECT_ROLES.some((r) => r.key !== but && r.label.trim().toLowerCase() === l.trim().toLowerCase());
  async function write(list: CustomRole[], change: ((p: PermMap) => PermMap) | null, ok: string) {
    setBusy(true);
    try {
      const b = writeBatch(db);
      b.set(doc(db, 'config', 'roles'), { list, updatedBy: profile!.uid, updatedAt: serverTimestamp() });
      if (change) b.set(doc(db, 'config', 'permissions'), { ...permsPayload(change(JSON.parse(JSON.stringify(perms))), profile!.uid), updatedAt: serverTimestamp() });
      await b.commit(); toast(ok); return true;
    } catch (e: any) { toast(e.code === 'permission-denied' ? 'Chỉ Giám đốc / Quản trị được sửa bộ phận' : e.message, 'err'); return false; } finally { setBusy(false); }
  }
  async function add() {
    const label = f.label.trim(); if (label.length < 2) return toast('Nhập tên bộ phận', 'err'); if (taken(label)) return toast('Đã có bộ phận tên này', 'err');
    const key = `x${Date.now().toString(36)}`;
    const done = await write([...customRoles, { key, label, short: (f.short.trim() || shortOf(label)).toUpperCase().slice(0, 4), office: f.office }], (p) => {
      for (const m of MODULES) for (const a of PERM_ACTIONS) if (f.from === 'basic' ? BASIC[m.key]?.includes(a.key) : p[m.key][a.key].includes(f.from)) p[m.key][a.key].push(key);
      return p;
    }, `Đã thêm ${label}`);
    if (done) setF({ label: '', short: '', office: f.office, from: 'basic' });
  }
  const rename = (r: CustomRole) => { const l = (names[r.key] ?? r.label).trim(); if (l.length < 2 || taken(l, r.key)) return toast('Tên trống hoặc bị trùng', 'err'); write(customRoles.map((x) => (x.key === r.key ? { ...x, label: l } : x)), null, 'Đã đổi tên'); };
  const del = (r: CustomRole) => { const n = used(r.key); if (n) return toast(`Còn người giữ vai trò này ở ${n} dự án. Chuyển họ sang vai trò khác trước.`, 'err'); if (confirm(`Xóa bộ phận "${r.label}"?`)) write(customRoles.filter((x) => x.key !== r.key), (p) => { for (const m of MODULES) for (const a of PERM_ACTIONS) p[m.key][a.key] = p[m.key][a.key].filter((x) => x !== r.key); return p; }, 'Đã xóa'); };
  const group = (office: boolean) => (
    <div><p className="label">{office ? 'Văn phòng công ty' : 'Công trường'}</p>
      <div className="mb-2 flex flex-wrap gap-1.5">{PROJECT_ROLES.filter((r) => !r.custom && !!r.office === office).map((r) => <Badge key={r.key} className={r.color}>{r.label}</Badge>)}</div>
      {customRoles.filter((r) => r.office === office).map((r) => { const v = names[r.key] ?? r.label; return <div key={r.key} className="mb-1.5 flex items-center gap-2"><input aria-label={`Tên ${r.label}`} className="input" value={v} onChange={(e) => setNames({ ...names, [r.key]: e.target.value })} />{v.trim() !== r.label && <Button size="sm" disabled={busy} onClick={() => rename(r)}><Save className="h-3.5 w-3.5" />Lưu</Button>}<button aria-label={`Xóa ${r.label}`} className="p-1.5 text-slate-400 hover:text-rose-600" onClick={() => del(r)}><Trash2 className="h-4 w-4" /></button></div>; })}</div>
  );
  return (
    <Modal open onClose={onClose} title="Các bộ phận" footer={<Button variant="secondary" onClick={onClose}>Đóng</Button>}>
      <div className="space-y-4">{group(true)}{group(false)}
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"><p className="font-semibold">Thêm bộ phận</p>
          <div className="grid grid-cols-[1fr_110px] gap-3"><div><label className="label" htmlFor="dp-l">Tên bộ phận</label><input id="dp-l" className="input" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="VD: Cán bộ kế toán" /></div><div><label className="label" htmlFor="dp-s">Viết tắt</label><input id="dp-s" className="input" value={f.short} maxLength={4} onChange={(e) => setF({ ...f, short: e.target.value })} placeholder={shortOf(f.label) || 'Tự đặt'} /></div></div>
          <div className="flex flex-wrap gap-4 text-sm">{([[true, 'Làm việc tại văn phòng công ty'], [false, 'Làm việc tại công trường']] as const).map(([v, l]) => <label key={l} className="flex items-center gap-2"><input type="radio" name="dp-o" className="accent-brand-600" checked={f.office === v} onChange={() => setF({ ...f, office: v })} />{l}</label>)}</div>
          <div><label className="label" htmlFor="dp-p">Quyền ban đầu</label><select id="dp-p" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })}><option value="basic">Cơ bản: xem việc, tài liệu, biên bản họp; chấm công</option>{PROJECT_ROLES.filter((r) => r.key !== MANAGER_ROLE).map((r) => <option key={r.key} value={r.key}>Giống {r.label}</option>)}</select>
            {money && <p className="mt-1 text-xs text-amber-800">Bộ phận này sẽ xem được cả giá trị hợp đồng, thanh toán.</p>}<p className="mt-1 text-xs text-slate-500">Chỉnh chi tiết ở trang Phân quyền sau khi thêm.</p></div>
          <Button loading={busy} onClick={add}><Plus className="h-4 w-4" />Thêm bộ phận</Button></div>
      </div>
    </Modal>
  );
}

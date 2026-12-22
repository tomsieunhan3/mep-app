import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { PROJECT_ROLES, MANAGER_ROLE } from '../config/roles';
import { isDirector } from '../lib/permissions';
import { setProjectMember } from '../lib/members';
import type { Project } from '../lib/types';
import { Button, Modal, toast } from './ui';

/** Hộp thoại thêm người vào dự án với vai trò/bộ phận */
export function AddMemberModal({ project, open, onClose, defaultRole }: { project: Project; open: boolean; onClose: () => void; defaultRole?: string }) {
  const { userList, profile } = useAuth();
  const roleOptions = PROJECT_ROLES.filter((r) => isDirector(profile) || r.key !== MANAGER_ROLE);
  const [uid, setUid] = useState('');
  const [role, setRole] = useState(defaultRole ?? roleOptions[0].key);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setUid(''); setRole(defaultRole ?? roleOptions[0].key); } }, [open, defaultRole]);

  async function add() {
    setBusy(true);
    try { await setProjectMember(project, uid, role); toast('Đã thêm vào dự án'); onClose(); }
    catch (e: any) { toast(e.code === 'permission-denied' ? 'Bạn không có quyền' : e.message, 'err'); }
    finally { setBusy(false); }
  }

  const candidates = userList.filter((u) => u.active && !project.members?.[u.uid]);
  return (
    <Modal open={open} onClose={onClose} title={`Thêm thành viên – ${project.code}`}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button disabled={!uid} loading={busy} onClick={add}>Thêm</Button></>}>
      <div className="space-y-4">
        <div><label className="label">Vai trò / Bộ phận tại công trường</label>
          <select className="input" value={role} onChange={(e) => setRole(e.target.value)}>
            {roleOptions.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
          </select></div>
        <div><label className="label">Nhân sự</label>
          <select className="input" value={uid} onChange={(e) => setUid(e.target.value)}>
            <option value="">— Chọn —</option>
            {candidates.map((u) => <option key={u.uid} value={u.uid}>{u.displayName} – {u.email}</option>)}
          </select>
          {candidates.length === 0 && <p className="mt-1 text-xs text-amber-600">Tất cả người dùng đã ở trong dự án. Nhân sự mới cần tự đăng ký tài khoản trước.</p>}
        </div>
      </div>
    </Modal>
  );
}

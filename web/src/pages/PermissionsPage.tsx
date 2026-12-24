import { useEffect, useState } from 'react';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { RotateCcw, Save, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db } from '../lib/firebase';
import { defaultPermissions, permsPayload } from '../lib/permissions';
import { MODULES, PERM_ACTIONS, type PermAction } from '../config/modules';
import { PROJECT_ROLES, MANAGER_ROLE } from '../config/roles';
import type { PermMap } from '../lib/types';
import { Badge, Button, PageHeader, toast } from '../components/ui';
import { TabsConfig } from '../components/Onboard';
import { DeptButton } from '../components/Departments';
import { SystemsSettings } from '../components/SystemsSettings';

export default function PermissionsPage() {
  const { perms, permsInitialized, profile } = useAuth();
  const [draft, setDraft] = useState<PermMap>(perms);
  const [tabsOpen, setTabsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => setDraft(perms), [perms]);
  const roles = PROJECT_ROLES.filter((r) => r.key !== MANAGER_ROLE);

  const toggle = (m: string, a: PermAction, r: string) => {
    const cur = draft[m][a];
    setDraft({ ...draft, [m]: { ...draft[m], [a]: cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r] } });
  };

  /** quyền mặc định không biết bộ phận tự thêm → giữ quyền đang có của họ */
  const withCustom = (def: PermMap) => { const ks = PROJECT_ROLES.filter((r) => r.custom).map((r) => r.key); for (const m of MODULES) for (const a of PERM_ACTIONS) def[m.key][a.key] = [...def[m.key][a.key], ...(draft[m.key]?.[a.key] ?? []).filter((r) => ks.includes(r))]; return def; };

  async function save(data: PermMap) {
    setBusy(true);
    try {
      await setDoc(doc(db, 'config', 'permissions'), { ...permsPayload(data, profile!.uid), updatedAt: serverTimestamp() });
      toast('Đã lưu phân quyền');
    } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  }

  return (
    <div>
      <PageHeader title="Phân quyền theo bộ phận" subtitle="Giám đốc dự án và Chỉ huy trưởng luôn có toàn quyền. Tick để cấp quyền cho từng bộ phận."
        actions={<>
          <DeptButton />
          <Button variant="secondary" onClick={() => setTabsOpen(true)}>Mục hiện sẵn</Button>
          <Button variant="secondary" onClick={() => confirm('Áp dụng bảng quyền mặc định theo bộ phận và lưu ngay?') && save(withCustom(defaultPermissions()))}><RotateCcw className="h-4 w-4" />Áp dụng mặc định</Button>
          <Button loading={busy} onClick={() => save(draft)}><Save className="h-4 w-4" />{permsInitialized ? 'Lưu thay đổi' : 'Khởi tạo & lưu'}</Button>
        </>} />
      {tabsOpen && <TabsConfig role="cht" onClose={() => setTabsOpen(false)} />}
      <SystemsSettings />
      <div className="space-y-4">
        {MODULES.map((m) => (
          <div key={m.key} className="card overflow-x-auto">
            <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
              <m.icon className="h-4 w-4 text-brand-600" /><p className="font-semibold">{m.label}</p>
              {m.approvalStatuses?.length ? <span className="ml-2 flex items-center gap-1 text-xs text-slate-500"><ShieldCheck className="h-3.5 w-3.5" />Cần quyền Duyệt để chuyển: {m.approvalStatuses.join(', ')}</span> : null}
            </div>
            <table className="w-full">
              <thead><tr><th className="th">Bộ phận</th>{PERM_ACTIONS.map((a) => <th key={a.key} className="th text-center">{a.label}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100">
                {roles.map((r) => (
                  <tr key={r.key} className="hover:bg-slate-50">
                    <td className="td"><Badge className={r.color}>{r.label}</Badge></td>
                    {PERM_ACTIONS.map((a) => (
                      <td key={a.key} className="td text-center">
                        <input type="checkbox" className="h-4 w-4 cursor-pointer accent-brand-600"
                          checked={draft[m.key]?.[a.key]?.includes(r.key) ?? false} onChange={() => toggle(m.key, a.key, r.key)} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
      <p className="mt-4 text-xs text-slate-500">Ghi chú: người tạo bản ghi luôn được sửa bản ghi của chính mình. Quyền được kiểm tra cả trên giao diện, Firestore Rules và Worker lưu file R2.</p>
    </div>
  );
}

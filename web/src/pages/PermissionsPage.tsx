import { useEffect, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { RotateCcw, Save, Search, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db } from '../lib/firebase';
import { defaultPermissions, permsPayload } from '../lib/permissions';
import { plain } from '../lib/format';
import { GROUPS, MODULES, PERM_ACTIONS, type PermAction } from '../config/modules';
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
  const [q, setQ] = useState(''), [role, setRole] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => setDraft(perms), [perms]);
  const roles = PROJECT_ROLES.filter((r) => r.key !== MANAGER_ROLE);

  const words = plain(q).split(/\s+/).filter(Boolean), mods = MODULES.filter((m) => { const s = plain(`${m.label} ${m.description ?? ''} ${GROUPS.find((g) => g.key === m.group)?.label ?? ''}`); return words.every((w) => s.includes(w)); });
  const dirty = MODULES.some((m) => PERM_ACTIONS.some((a) => [...(draft[m.key]?.[a.key] ?? [])].sort().join() !== [...(perms[m.key]?.[a.key] ?? [])].sort().join()));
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
      <div className="sticky top-14 z-20 mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-300 bg-white p-3 shadow-md lg:top-0">
        <div className="relative min-w-[200px] flex-1"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" /><input aria-label="Tìm mục phân quyền" className="input !border-slate-400 !pl-9" placeholder="Tìm mục: kho, báo cáo, hợp đồng…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select aria-label="Xem theo bộ phận" className="input !w-auto !border-slate-400" value={role} onChange={(e) => setRole(e.target.value)}><option value="">Mọi bộ phận</option>{roles.map((r) => <option key={r.key} value={r.key}>Chỉ {r.label}</option>)}</select>
        {dirty && <><span className="text-sm font-medium text-amber-800">Có thay đổi chưa lưu</span><Button size="sm" variant="secondary" onClick={() => setDraft(perms)}>Bỏ thay đổi</Button><Button size="sm" loading={busy} onClick={() => save(draft)}><Save className="h-4 w-4" />Lưu</Button></>}
      </div>
      {!mods.length && <p className="card p-6 text-center text-sm text-slate-600">Không có mục nào khớp "{q}".</p>}
      {role && mods.length > 0 ? <div className="card overflow-x-auto"><Grid head="Mục" rows={mods.map((m) => ({ key: m.key, label: <span className="flex items-center gap-2 font-medium"><m.icon className="h-4 w-4 shrink-0 text-brand-600" />{m.label}</span>, name: m.label, m: m.key, r: role }))} draft={draft} toggle={toggle} /></div>
        : <div className="space-y-4">{mods.map((m) => (
          <div key={m.key} className="card overflow-x-auto">
            <div className="flex flex-wrap items-center gap-2 px-4 py-3">
              <m.icon className="h-4 w-4 text-brand-600" /><p className="font-semibold">{m.label}</p>
              {m.approvalStatuses?.length ? <span className="ml-2 flex items-center gap-1 text-xs text-slate-600"><ShieldCheck className="h-3.5 w-3.5" />Cần quyền Duyệt để chuyển: {m.approvalStatuses.join(', ')}</span> : null}
            </div>
            <Grid head="Bộ phận" rows={roles.map((r) => ({ key: r.key, label: <Badge className={r.color}>{r.label}</Badge>, name: r.label, m: m.key, r: r.key }))} draft={draft} toggle={toggle} />
          </div>))}</div>}
      <p className="mt-4 text-xs text-slate-500">Ghi chú: người tạo bản ghi luôn được sửa bản ghi của chính mình. Quyền được kiểm tra cả trên giao diện, Firestore Rules và Worker lưu file R2.</p>
    </div>
  );
}

/** bảng tick có kẻ ô; bấm cả ô cũng được, ô đã cấp quyền có nền xanh nhạt */
function Grid({ head, rows, draft, toggle }: { head: string; rows: { key: string; label: ReactNode; name: string; m: string; r: string }[]; draft: PermMap; toggle: (m: string, a: PermAction, r: string) => void }) {
  return (
    <table className="w-full border-collapse [&_td]:border [&_td]:border-slate-200 [&_th]:border [&_th]:border-slate-200">
      <thead><tr><th className="th">{head}</th>{PERM_ACTIONS.map((a) => <th key={a.key} className="th w-[14%] text-center">{a.label}</th>)}</tr></thead>
      <tbody>{rows.map((x) => <tr key={x.key} className="hover:bg-slate-50"><td className="td">{x.label}</td>{PERM_ACTIONS.map((a) => { const on = draft[x.m]?.[a.key]?.includes(x.r) ?? false; return <td key={a.key} className={clsx('p-0', on && 'bg-brand-50')}><label className="flex cursor-pointer justify-center py-3"><input type="checkbox" aria-label={`${x.name}: ${a.label}`} className="h-[18px] w-[18px] cursor-pointer accent-brand-600" checked={on} onChange={() => toggle(x.m, a.key, x.r)} /></label></td>; })}</tr>)}</tbody>
    </table>
  );
}

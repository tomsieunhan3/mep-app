import { useState } from 'react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { ClipboardPaste, FileSpreadsheet, Pencil, Plus, Search, Trash2, Truck, Users } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { db } from '../../../lib/firebase';
import { isDirector } from '../../../lib/permissions';
import { fmtNum } from '../../../lib/format';
import { ITEM_GROUPS, parseTable, textMatch, type CatItem, type Supplier, type Team } from '../../../lib/warehouse';
import { Button, EmptyState, Modal, toast } from '../../../components/ui';
import type { WH } from './WarehousePage';

export function CatalogView({ W }: { W: WH }) {
  const { profile } = useAuth();
  const canWrite = W.canDoc('create') || W.canQuota('create') || W.canContract('create');
  const [q, setQ] = useState('');
  const [grp, setGrp] = useState('');
  const [edit, setEdit] = useState<Partial<CatItem> | null>(null);
  const [paste, setPaste] = useState(false);
  const [team, setTeam] = useState<Partial<Team> | null>(null);
  const [sup, setSup] = useState<Partial<Supplier> | null>(null);
  const used = new Set(W.docs.flatMap((d) => d.lines.map((l) => l.code)));
  const rows = W.catalog.filter((i) => (!grp || i.group === grp) && (!q || textMatch(`${i.code} ${i.name} ${i.spec ?? ''} ${i.area ?? ''}`, q)));
  const groups = [...new Set([...ITEM_GROUPS, ...W.catalog.map((i) => i.group).filter(Boolean) as string[]])];

  async function delItem(i: CatItem) {
    if (used.has(i.code)) return toast(`${i.code} đã có trong phiếu kho, không xóa được`, 'err');
    if (!confirm(`Xóa vật tư ${i.code}?`)) return;
    try { await deleteDoc(doc(db, 'catalog', i.id)); } catch (e: any) { toast(e.code === 'permission-denied' ? 'Chỉ Giám đốc dự án / Quản trị được xóa danh mục' : e.message, 'err'); }
  }
  async function delTeam(t: Team) {
    if (!confirm(`Xóa tổ đội ${t.name}?`)) return;
    try { await deleteDoc(doc(db, 'teams', t.id)); } catch (e: any) { toast(e.code === 'permission-denied' ? 'Chỉ Giám đốc dự án / Quản trị được xóa' : e.message, 'err'); }
  }

  async function delSup(s: Supplier) {
    if (!confirm(`Xóa nhà cung cấp ${s.name}? Phiếu nhập cũ vẫn giữ tên.`)) return;
    try { await deleteDoc(doc(db, 'suppliers', s.id)); } catch (e: any) { toast(e.code === 'permission-denied' ? 'Chỉ Giám đốc dự án / Quản trị được xóa' : e.message, 'err'); }
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[2fr_1fr]">
      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
          <p className="font-semibold">Danh mục vật tư <span className="text-sm font-normal text-slate-400">(dùng chung toàn công ty · {W.catalog.length})</span></p>
          <span className="flex-1" />
          {canWrite && <><Button variant="secondary" onClick={W.importXlsx}><FileSpreadsheet className="h-4 w-4" />Nhập từ file Excel</Button><Button variant="secondary" onClick={() => setPaste(true)}><ClipboardPaste className="h-4 w-4" />Dán từ Excel</Button><Button onClick={() => setEdit({ group: ITEM_GROUPS[0] })}><Plus className="h-4 w-4" />Thêm vật tư</Button></>}
        </div>
        <div className="flex flex-wrap gap-2 border-b border-slate-100 p-3">
          <div className="relative min-w-[200px] flex-1"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" /><input className="input pl-8" placeholder="Tìm mã, tên, quy cách…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select className="input w-auto" value={grp} onChange={(e) => setGrp(e.target.value)}><option value="">Tất cả nhóm</option>{groups.map((g) => <option key={g}>{g}</option>)}</select>
        </div>
        {rows.length === 0 ? <EmptyState icon={Search} title="Chưa có vật tư" desc="Thêm từng vật tư hoặc dán danh sách từ Excel." /> : (
          <div className="max-h-[65vh] overflow-auto">
            <table className="w-full">
              <thead className="sticky top-0 bg-slate-50"><tr><th className="th">Mã</th><th className="th">Tên</th><th className="th">Nhóm</th><th className="th">ĐVT</th><th className="th text-right">Tối thiểu</th><th className="th">Vị trí</th><th className="th" /></tr></thead>
              <tbody className="divide-y divide-slate-100">{rows.map((i) => (
                <tr key={i.id}><td className="td whitespace-nowrap font-medium">{i.code}</td><td className="td">{i.name}{i.spec && <span className="line-clamp-2 text-xs text-slate-500">{i.spec}</span>}{i.area && <span className="block text-xs text-slate-500">{i.area}</span>}</td><td className="td text-sm">{i.group}</td><td className="td">{i.unit}</td>
                  <td className="td text-right">{fmtNum(i.min ?? 0)}</td><td className="td">{i.loc}</td>
                  <td className="td"><div className="flex justify-end gap-1">
                    {canWrite && <button className="p-1 text-slate-400 hover:text-brand-600" onClick={() => setEdit(i)}><Pencil className="h-4 w-4" /></button>}
                    {isDirector(profile) && <button className="p-1 text-slate-400 hover:text-rose-600" onClick={() => delItem(i)}><Trash2 className="h-4 w-4" /></button>}
                  </div></td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>

      <div className="space-y-5 self-start"><div className="card">
        <div className="flex items-center justify-between border-b border-slate-100 p-3">
          <p className="font-semibold">Tổ đội thi công</p>
          {canWrite && <Button size="sm" onClick={() => setTeam({ proj: W.project.id })}><Plus className="h-3.5 w-3.5" />Thêm tổ đội</Button>}
        </div>
        {W.teams.length === 0 ? <EmptyState icon={Users} title="Chưa có tổ đội" /> : (
          <ul className="divide-y divide-slate-100">{W.teams.map((t) => (
            <li key={t.id} className="flex items-center gap-2 px-4 py-2.5">
              <div className="min-w-0 flex-1"><p className="font-medium">{t.name}</p><p className="text-xs text-slate-500">{[t.leader && `Tổ trưởng: ${t.leader}`, t.phone, t.proj ? 'Riêng dự án này' : 'Dùng chung'].filter(Boolean).join(' · ')}</p></div>
              {canWrite && <button className="p-1 text-slate-400 hover:text-brand-600" onClick={() => setTeam(t)}><Pencil className="h-4 w-4" /></button>}
              {isDirector(profile) && <button className="p-1 text-slate-400 hover:text-rose-600" onClick={() => delTeam(t)}><Trash2 className="h-4 w-4" /></button>}
            </li>
          ))}</ul>
        )}
      </div>
      <div className="card">
        <div className="flex items-center justify-between border-b border-slate-100 p-3">
          <p className="font-semibold">Nhà cung cấp <span className="text-sm font-normal text-slate-500">({W.suppliers.length})</span></p>
          {canWrite && <Button size="sm" onClick={() => setSup({})}><Plus className="h-3.5 w-3.5" />Thêm</Button>}
        </div>
        {!W.suppliers.length ? <EmptyState icon={Truck} title="Chưa có nhà cung cấp" desc="Có danh sách thì khi lập phiếu nhập chỉ cần chọn tên." /> : (
          <ul className="max-h-[50vh] divide-y divide-slate-100 overflow-y-auto">{W.suppliers.map((s) => (
            <li key={s.id} className="flex items-center gap-2 px-4 py-2">
              <div className="min-w-0 flex-1"><p className="font-medium">{s.name}</p>{(s.items || s.phone) && <p className="text-xs text-slate-500">{[s.items, s.phone].filter(Boolean).join(' · ')}</p>}</div>
              {canWrite && <button aria-label={`Sửa ${s.name}`} className="p-1 text-slate-400 hover:text-brand-600" onClick={() => setSup(s)}><Pencil className="h-4 w-4" /></button>}
              {isDirector(profile) && <button aria-label={`Xóa ${s.name}`} className="p-1 text-slate-400 hover:text-rose-600" onClick={() => delSup(s)}><Trash2 className="h-4 w-4" /></button>}
            </li>
          ))}</ul>
        )}
      </div></div>

      {edit && <ItemForm W={W} item={edit} groups={groups} onClose={() => setEdit(null)} />}
      {paste && <PasteItems W={W} onClose={() => setPaste(false)} />}
      {sup && <SupplierForm W={W} sup={sup} onClose={() => setSup(null)} />}
      {team && <TeamForm W={W} team={team} onClose={() => setTeam(null)} />}
    </div>
  );
}

function ItemForm({ W, item, groups, onClose }: { W: WH; item: Partial<CatItem>; groups: string[]; onClose: () => void }) {
  const { profile } = useAuth();
  const [f, setF] = useState<Partial<CatItem>>(item);
  const set = (k: keyof CatItem, v: any) => setF({ ...f, [k]: v });
  async function save() {
    const code = f.code?.trim().toUpperCase();
    if (!code || !f.name?.trim()) return toast('Nhập mã và tên vật tư', 'err');
    if (W.catalog.some((i) => i.code === code && i.id !== f.id)) return toast(`Mã ${code} đã tồn tại`, 'err');
    const data = { code, name: f.name.trim(), spec: f.spec?.trim() ?? '', unit: f.unit?.trim() ?? '', group: f.group ?? '', min: Number(f.min) || 0, loc: f.loc?.trim() ?? '', updatedBy: profile!.uid, updatedAt: serverTimestamp() };
    try {
      if (f.id) await updateDoc(doc(db, 'catalog', f.id), data); else await addDoc(collection(db, 'catalog'), { ...data, createdBy: profile!.uid });
      toast('Đã lưu'); onClose();
    } catch (e: any) { toast(e.message, 'err'); }
  }
  return (
    <Modal open onClose={onClose} title={f.id ? `Sửa vật tư ${f.code}` : 'Thêm vật tư'} footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button onClick={save}>Lưu</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">Mã *</label><input className="input" value={f.code ?? ''} onChange={(e) => set('code', e.target.value)} disabled={!!f.id} placeholder="VD: ONG-DN100" /></div>
        <div><label className="label">Nhóm</label><select className="input" value={f.group ?? ''} onChange={(e) => set('group', e.target.value)}>{groups.map((g) => <option key={g}>{g}</option>)}</select></div>
        <div className="sm:col-span-2"><label className="label">Tên *</label><input className="input" value={f.name ?? ''} onChange={(e) => set('name', e.target.value)} /></div>
        <div><label className="label">Quy cách / thông số</label><input className="input" value={f.spec ?? ''} onChange={(e) => set('spec', e.target.value)} /></div>
        <div><label className="label">Đơn vị tính</label><input className="input" value={f.unit ?? ''} onChange={(e) => set('unit', e.target.value)} placeholder="cây, m, cái…" /></div>
        <div><label className="label">Tồn tối thiểu (cảnh báo)</label><input type="number" step="any" className="input" value={f.min ?? ''} onChange={(e) => set('min', e.target.value)} /></div>
        <div><label className="label">Vị trí trong kho</label><input className="input" value={f.loc ?? ''} onChange={(e) => set('loc', e.target.value)} /></div>
      </div>
    </Modal>
  );
}

function PasteItems({ W, onClose }: { W: WH; onClose: () => void }) {
  const { profile } = useAuth();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const rows = parseTable(text).filter((r) => r[0] && r[1] && !/^m[aã]$/i.test(r[0].trim()))
    .map((r) => ({ code: r[0].trim().toUpperCase(), name: r[1], spec: r[2] ?? '', unit: r[3] ?? '', group: r[4] ?? '', min: Number(r[5]) || 0, loc: r[6] ?? '' }));
  async function go() {
    if (!rows.length) return toast('Không có dòng hợp lệ', 'err');
    if (rows.length > 450) return toast('Tối đa 450 dòng mỗi lần', 'err');
    setBusy(true);
    try {
      const b = writeBatch(db);
      rows.forEach((r) => {
        const ex = W.catalog.find((i) => i.code === r.code);
        if (ex) b.update(doc(db, 'catalog', ex.id), { ...r, updatedBy: profile!.uid, updatedAt: serverTimestamp() });
        else b.set(doc(collection(db, 'catalog')), { ...r, createdBy: profile!.uid, updatedBy: profile!.uid, updatedAt: serverTimestamp() });
      });
      await b.commit(); toast(`Đã nhập ${rows.length} vật tư`); onClose();
    } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  }
  return (
    <Modal open wide onClose={onClose} title="Dán danh mục vật tư từ Excel"
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={busy} onClick={go}>Nhập {rows.length} vật tư</Button></>}>
      <p className="mb-2 text-sm text-slate-500">Copy các cột theo thứ tự: <b>Mã · Tên · Quy cách · ĐVT · Nhóm · Tồn tối thiểu · Vị trí</b> (dòng tiêu đề tự bỏ qua). Mã đã có sẽ được cập nhật.</p>
      <textarea className="input min-h-[180px] font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} />
      {rows.length > 0 && <p className="mt-2 text-sm">{rows.filter((r) => W.catalog.some((i) => i.code === r.code)).length} cập nhật · {rows.filter((r) => !W.catalog.some((i) => i.code === r.code)).length} thêm mới</p>}
    </Modal>
  );
}

function SupplierForm({ W, sup, onClose }: { W: WH; sup: Partial<Supplier>; onClose: () => void }) {
  const { profile } = useAuth();
  const [f, setF] = useState<Partial<Supplier>>(sup);
  async function save() {
    const name = f.name?.trim();
    if (!name) return toast('Nhập tên nhà cung cấp', 'err');
    if (W.suppliers.some((s) => s.id !== f.id && s.name.toLowerCase() === name.toLowerCase())) return toast(`${name} đã có trong danh sách`, 'err');
    const data = { name, items: f.items?.trim() ?? '', phone: f.phone?.trim() ?? '', updatedBy: profile!.uid, updatedAt: serverTimestamp() };
    try {
      if (f.id) await updateDoc(doc(db, 'suppliers', f.id), data); else await addDoc(collection(db, 'suppliers'), { ...data, createdBy: profile!.uid });
      toast('Đã lưu'); onClose();
    } catch (e: any) { toast(e.message, 'err'); }
  }
  return (
    <Modal open onClose={onClose} title={f.id ? 'Sửa nhà cung cấp' : 'Thêm nhà cung cấp'} footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button onClick={save}>Lưu</Button></>}>
      <div className="space-y-3">
        <div><label className="label">Tên nhà cung cấp *</label><input className="input" value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div><label className="label">Vật tư cung cấp</label><input className="input" value={f.items ?? ''} onChange={(e) => setF({ ...f, items: e.target.value })} /></div>
        <div><label className="label">Điện thoại</label><input className="input" value={f.phone ?? ''} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
      </div>
    </Modal>
  );
}

function TeamForm({ W, team, onClose }: { W: WH; team: Partial<Team>; onClose: () => void }) {
  const { profile } = useAuth();
  const [f, setF] = useState<Partial<Team>>(team);
  async function save() {
    if (!f.name?.trim()) return toast('Nhập tên tổ đội', 'err');
    const data = { name: f.name.trim(), leader: f.leader?.trim() ?? '', phone: f.phone?.trim() ?? '', proj: f.proj ?? '', updatedBy: profile!.uid, updatedAt: serverTimestamp() };
    try {
      if (f.id) await updateDoc(doc(db, 'teams', f.id), data); else await addDoc(collection(db, 'teams'), { ...data, createdBy: profile!.uid });
      toast('Đã lưu'); onClose();
    } catch (e: any) { toast(e.message, 'err'); }
  }
  return (
    <Modal open onClose={onClose} title={f.id ? 'Sửa tổ đội' : 'Thêm tổ đội'} footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button onClick={save}>Lưu</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className="label">Tên tổ đội / thầu phụ *</label><input className="input" value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div><label className="label">Tổ trưởng</label><input className="input" value={f.leader ?? ''} onChange={(e) => setF({ ...f, leader: e.target.value })} /></div>
        <div><label className="label">Điện thoại</label><input className="input" value={f.phone ?? ''} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" className="accent-brand-600" checked={!f.proj} onChange={(e) => setF({ ...f, proj: e.target.checked ? '' : W.project.id })} />Dùng chung cho mọi dự án</label>
      </div>
    </Modal>
  );
}

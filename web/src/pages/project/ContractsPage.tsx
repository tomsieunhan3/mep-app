import { useState } from 'react';
import { addDoc, deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { CheckCircle2, ChevronRight, FileSignature, Grid3x3, LockKeyhole, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { itemsCol, useItems } from '../../lib/hooks';
import { can } from '../../lib/permissions';
import { fmtDate, fmtMoney } from '../../lib/format';
import { SYSTEMS } from '../../config/modules';
import { uid } from '../../lib/schedule';
import type { FileRef, Project } from '../../lib/types';
import { DOC_SLOTS, docCount, FIN_SLOTS, type Contract, type ContractFin, type ExtraDoc, type Slot } from '../../lib/contracts';
import { FieldInput, FileList } from '../../components/FieldInput';
import { Button, EmptyState, Modal, Spinner, toast } from '../../components/ui';
import BoqSplitPage from './BoqSplitPage';

const MOD = 'projectContracts';
const FIN = 'contractFinance';

export default function ContractsPage({ project }: { project: Project }) {
  const { profile, perms } = useAuth();
  const { items } = useItems(project.id, MOD);
  const canFin = can(profile, project, perms, FIN, 'view');
  const { items: finItems } = useItems(project.id, FIN, canFin);
  const canCreate = can(profile, project, perms, MOD, 'create');
  const [q, setQ] = useState('');
  const [form, setForm] = useState<Partial<Contract> | null>(null);
  const [openId, setOpenId] = useState('');
  const [sp, setSp] = useSearchParams(); // ?boq=<hợp đồng>: đang mở màn hình bóc tách & báo cáo giá trị
  const splitId = can(profile, project, perms, 'boqSplit', 'view') ? sp.get('boq') ?? '' : '';
  const setSplitId = (id: string) => setSp(id ? { boq: id } : {});

  if (!items) return <Spinner />;
  const all = (items as Contract[]).filter((c) => !q || [c.name, c.pkg, c.sys, c.partner, c.contractNo].join(' ').toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => String(b.signDate ?? '').localeCompare(String(a.signDate ?? '')) || a.name.localeCompare(b.name, 'vi'));
  const fin = (id: string) => (finItems as ContractFin[] | undefined)?.find((f) => f.id === id);
  const open = (items as Contract[]).find((c) => c.id === openId);
  const split = (items as Contract[]).find((c) => c.id === splitId);
  if (split) return <BoqSplitPage project={project} contract={split} onBack={() => setSplitId('')} />;

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center gap-2 p-3">
        <div className="relative min-w-[220px] flex-1"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" /><input className="input pl-8" placeholder="Tìm hợp đồng, gói thầu, đối tác, số HĐ…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {canCreate && <Button onClick={() => setForm({ sys: '' })}><Plus className="h-4 w-4" />Thêm hợp đồng</Button>}
      </div>
      {!canFin && <p className="flex items-center gap-1.5 px-1 text-xs text-slate-500"><LockKeyhole className="h-3.5 w-3.5" />BOQ, phụ lục thanh toán và giá trị hợp đồng chỉ hiển thị với người được phân quyền.</p>}

      {all.length === 0 ? <div className="card"><EmptyState icon={FileSignature} title="Chưa có hợp đồng" desc="Thêm hợp đồng theo gói thầu rồi tải lên thương thảo, hợp đồng, thông báo trúng thầu và các phụ lục." /></div> : (
        <div className="grid gap-3 lg:grid-cols-2">
          {all.map((c) => {
            const n = docCount(c.docs, c.extra), tot = DOC_SLOTS.length + (c.extra?.length ?? 0), f = fin(c.id);
            return (
              <button key={c.id} onClick={() => setOpenId(c.id)} className="card flex flex-col gap-2 p-4 text-left transition hover:ring-2 hover:ring-brand-200">
                <div className="flex items-start gap-2">
                  <FileSignature className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
                  <div className="min-w-0 flex-1"><p className="font-semibold">{c.name}</p>
                    <p className="text-sm text-slate-500">{[c.pkg, c.sys && `Hệ ${c.sys}`, c.partner].filter(Boolean).join(' · ')}</p></div>
                  <ChevronRight className="h-4 w-4 text-slate-400" />
                </div>
                <p className="text-xs text-slate-500">{[c.contractNo && `Số HĐ: ${c.contractNo}`, c.signDate && `Ký ngày ${fmtDate(c.signDate)}`].filter(Boolean).join(' · ') || '—'}</p>
                <div className="flex flex-wrap gap-1">
                  {DOC_SLOTS.map((s) => <span key={s.key} title={s.label} className={clsx('rounded px-1.5 py-0.5 text-[11px] font-medium', c.docs?.[s.key]?.length ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400')}>{s.code}</span>)}
                  {canFin && FIN_SLOTS.map((s) => <span key={s.key} title={`${s.label} (bảo mật)`} className={clsx('flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-medium', f?.docs?.[s.key]?.length ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-400')}><LockKeyhole className="h-2.5 w-2.5" />{s.code}</span>)}
                </div>
                <p className="text-xs text-slate-500">{n}/{tot} hồ sơ đã tải{canFin && f?.value ? ` · Giá trị HĐ: ${fmtMoney(f.value)}` : ''}</p>
              </button>
            );
          })}
        </div>
      )}

      {open && <Detail project={project} c={open} fin={canFin ? fin(open.id) : undefined} canFin={canFin} onClose={() => setOpenId('')} onSplit={() => { setSplitId(open.id); setOpenId(''); }} onEdit={() => { setForm(open); setOpenId(''); }} />}
      {form && <ContractForm project={project} initial={form} onClose={() => setForm(null)} />}
    </div>
  );
}

// ===================== CHI TIẾT =====================
function Detail({ project, c, fin, canFin, onClose, onEdit, onSplit }: { project: Project; c: Contract; fin?: ContractFin; canFin: boolean; onClose: () => void; onEdit: () => void; onSplit: () => void }) {
  const { profile, perms } = useAuth();
  const canEdit = can(profile, project, perms, MOD, 'edit') || c.createdBy === profile?.uid;
  const canDel = can(profile, project, perms, MOD, 'delete');
  const canSplit = can(profile, project, perms, 'boqSplit', 'view');
  const finEdit = can(profile, project, perms, FIN, 'edit') || can(profile, project, perms, FIN, 'create');
  const [val, setVal] = useState(String(fin?.value ?? ''));

  /** hồ sơ hợp đồng (xem tham khảo) */
  const saveDoc = (patch: Partial<Contract>) =>
    updateDoc(doc(itemsCol(project.id, MOD), c.id), { ...patch, updatedAt: serverTimestamp(), updatedBy: profile!.uid }).catch((e) => toast(e.code === 'permission-denied' ? 'Không có quyền sửa hợp đồng' : e.message, 'err'));
  /** phần bảo mật: 1 bản ghi cùng id với hợp đồng */
  const saveFin = (patch: Partial<ContractFin>) => {
    const ref = doc(itemsCol(project.id, FIN), c.id);
    const p = fin
      ? updateDoc(ref, { ...patch, updatedAt: serverTimestamp(), updatedBy: profile!.uid })
      : setDoc(ref, { contractId: c.id, docs: {}, extra: [], ...patch, projectId: project.id, module: FIN, createdBy: profile!.uid, createdAt: serverTimestamp() });
    return p.catch((e) => toast(e.code === 'permission-denied' ? 'Không có quyền sửa BOQ / phụ lục thanh toán' : e.message, 'err'));
  };

  async function remove() {
    if (!confirm(`Xóa hợp đồng "${c.name}"? File đã tải lên vẫn còn trên kho lưu trữ.`)) return;
    try { await deleteDoc(doc(itemsCol(project.id, MOD), c.id)); toast('Đã xóa'); onClose(); } catch (e: any) { toast(e.code === 'permission-denied' ? 'Không có quyền xóa' : e.message, 'err'); }
  }

  return (
    <Modal open wide onClose={onClose} title={c.name}
      footer={<>
        {canDel && <Button variant="ghost" className="mr-auto text-rose-600" onClick={remove}><Trash2 className="h-4 w-4" />Xóa</Button>}
        {canEdit && <Button variant="secondary" onClick={onEdit}><Pencil className="h-4 w-4" />Sửa thông tin</Button>}
        <Button onClick={onClose}>Đóng</Button>
      </>}>
      <div className="space-y-5 text-sm">
        <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
          {([['Gói thầu', c.pkg], ['Hệ', c.sys], ['Chủ đầu tư / đối tác', c.partner], ['Số hợp đồng', c.contractNo], ['Ngày ký', fmtDate(c.signDate)], ['Ghi chú', c.note]] as [string, any][])
            .filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex gap-2"><dt className="w-40 shrink-0 text-slate-500">{k}</dt><dd className="font-medium">{v}</dd></div>)}
        </dl>

        <SlotTable title="Hồ sơ hợp đồng & phụ lục kỹ thuật" note="Các bộ phận liên quan xem tham khảo. File PDF / ảnh mở xem ngay trên trình duyệt; file Word / Excel sẽ tải về máy để mở."
          slots={DOC_SLOTS} docs={c.docs} extra={c.extra} editable={canEdit} project={project} moduleKey={MOD}
          onDocs={(docs) => saveDoc({ docs })} onExtra={(extra) => saveDoc({ extra })} />

        {canFin ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3">
            <p className="mb-2 flex items-center gap-1.5 font-semibold text-amber-900"><LockKeyhole className="h-4 w-4" />BOQ & phụ lục thanh toán (bảo mật)</p>
            <div className="mb-3 flex flex-wrap items-end gap-2">
              <div><label className="label">Giá trị hợp đồng (đ)</label>
                {finEdit ? <input type="number" className="input w-56" value={val} onChange={(e) => setVal(e.target.value)} onBlur={() => Number(val || 0) !== (fin?.value ?? 0) && saveFin({ value: Number(val) || 0 })} />
                  : <p className="font-semibold">{fin?.value ? fmtMoney(fin.value) : '—'}</p>}</div>
              {finEdit && <p className="pb-2 text-xs text-slate-500">Tự lưu khi rời ô.</p>}
            </div>
            <SlotTable slots={FIN_SLOTS} docs={fin?.docs} extra={fin?.extra} editable={finEdit} project={project} moduleKey={FIN} extraLabel="Thêm phụ lục BOQ / thanh toán"
              onDocs={(docs) => saveFin({ docs })} onExtra={(extra) => saveFin({ extra })} />
          </div>
        ) : (
          <p className="flex items-center gap-1.5 rounded-lg bg-slate-50 px-3 py-2 text-slate-500"><LockKeyhole className="h-4 w-4" />BOQ (PL03), phụ lục thanh toán (PL06) và giá trị hợp đồng chỉ người được phân quyền mới xem được.</p>
        )}
        {canSplit && (
          <button onClick={onSplit} className="flex w-full items-center gap-3 rounded-xl border border-brand-200 bg-brand-50 p-3 text-left transition hover:border-brand-500">
            <Grid3x3 className="h-5 w-5 shrink-0 text-brand-600" />
            <span className="flex-1"><b className="block text-brand-700">Bóc tách & báo cáo giá trị</b><span className="text-xs text-slate-600">Nhập BOQ (PL03 / PL06), chia theo khu – tầng – zone, theo dõi tiến độ và quá trình thanh toán</span></span>
            <ChevronRight className="h-4 w-4 text-brand-600" />
          </button>
        )}
      </div>
    </Modal>
  );
}

function SlotTable({ title, note, slots, docs, extra, editable, project, moduleKey, extraLabel = 'Thêm phụ lục khác', onDocs, onExtra }: {
  title?: string; note?: string; slots: Slot[]; docs?: Record<string, FileRef[]>; extra?: ExtraDoc[]; editable: boolean; project: Project; moduleKey: string; extraLabel?: string;
  onDocs: (d: Record<string, FileRef[]>) => void; onExtra: (x: ExtraDoc[]) => void;
}) {
  const [edit, setEdit] = useState<string>('');
  const [adding, setAdding] = useState(false);
  const [code, setCode] = useState(''); const [label, setLabel] = useState('');
  const ex = extra ?? [];
  const row = (k: string, cd: string, lb: string, hint: string | undefined, files: FileRef[], set: (v: FileRef[]) => void, del?: () => void) => (
    <tr key={k} className="align-top">
      <td className="td whitespace-nowrap font-semibold text-slate-600">{cd}</td>
      <td className="td"><p className="font-medium">{lb}</p>{hint && <p className="text-xs text-slate-400">{hint}</p>}</td>
      <td className="td">{edit === k
        ? <FieldInput field={{ key: k, label: lb, type: 'files' }} value={files} onChange={set} project={project} moduleKey={moduleKey} />
        : <FileList files={files} />}</td>
      <td className="td whitespace-nowrap text-right">
        {files.length > 0 && <CheckCircle2 className="mr-1 inline h-4 w-4 text-emerald-500" />}
        {editable && <button className="rounded px-2 py-1 text-xs font-medium text-brand-600 hover:bg-brand-50" onClick={() => setEdit(edit === k ? '' : k)}>{edit === k ? 'Xong' : files.length ? 'Sửa file' : 'Tải lên'}</button>}
        {editable && del && <button className="ml-1 text-slate-400 hover:text-rose-600" title="Bỏ phụ lục" onClick={del}><X className="inline h-4 w-4" /></button>}
      </td>
    </tr>
  );
  return (
    <div>
      {title && <p className="font-semibold">{title}</p>}
      {note && <p className="mb-2 text-xs text-slate-500">{note}</p>}
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead><tr><th className="th w-16">Mã</th><th className="th">Tài liệu</th><th className="th">File</th><th className="th w-32" /></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {slots.map((s) => row(s.key, s.code, s.label, s.hint, docs?.[s.key] ?? [], (v) => onDocs({ ...(docs ?? {}), [s.key]: v })))}
            {ex.map((x) => row(x.id, x.code, x.label, undefined, x.files ?? [], (v) => onExtra(ex.map((y) => (y.id === x.id ? { ...y, files: v } : y))),
              () => (!x.files?.length || confirm(`Bỏ ${x.code} – ${x.label} khỏi danh sách?`)) && onExtra(ex.filter((y) => y.id !== x.id))))}
          </tbody>
        </table>
      </div>
      {editable && (adding ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input className="input w-24" placeholder="Mã, VD PL08" value={code} onChange={(e) => setCode(e.target.value)} />
          <input className="input min-w-[220px] flex-1" placeholder="Tên phụ lục" value={label} onChange={(e) => setLabel(e.target.value)} />
          <Button size="sm" onClick={() => { if (!label.trim()) return toast('Nhập tên phụ lục', 'err'); onExtra([...ex, { id: uid(), code: code.trim() || 'PL', label: label.trim(), files: [] }]); setAdding(false); setCode(''); setLabel(''); }}>Thêm</Button>
          <Button size="sm" variant="secondary" onClick={() => setAdding(false)}>Hủy</Button>
        </div>
      ) : <button className="mt-2 flex items-center gap-1 text-sm font-medium text-brand-600 hover:underline" onClick={() => setAdding(true)}><Plus className="h-3.5 w-3.5" />{extraLabel}</button>)}
    </div>
  );
}

// ===================== FORM =====================
function ContractForm({ project, initial, onClose }: { project: Project; initial: Partial<Contract>; onClose: () => void }) {
  const { profile } = useAuth();
  const [f, setF] = useState<Partial<Contract>>(initial);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Contract, v: any) => setF((x) => ({ ...x, [k]: v }));
  async function save() {
    if (!f.name?.trim()) return toast('Nhập tên hợp đồng', 'err');
    setBusy(true);
    const data = { name: f.name.trim(), pkg: f.pkg?.trim() ?? '', sys: f.sys ?? '', partner: f.partner?.trim() ?? '', contractNo: f.contractNo?.trim() ?? '', signDate: f.signDate ?? '', note: f.note?.trim() ?? '' };
    try {
      if (f.id) await updateDoc(doc(itemsCol(project.id, MOD), f.id), { ...data, updatedAt: serverTimestamp(), updatedBy: profile!.uid });
      else await addDoc(itemsCol(project.id, MOD), { ...data, docs: {}, extra: [], projectId: project.id, module: MOD, createdBy: profile!.uid, createdAt: serverTimestamp() });
      toast('Đã lưu hợp đồng'); onClose();
    } catch (e: any) { toast(e.code === 'permission-denied' ? 'Không có quyền lập / sửa hợp đồng' : e.message, 'err'); } finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={f.id ? 'Sửa thông tin hợp đồng' : 'Thêm hợp đồng'}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={busy} onClick={save}>Lưu</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className="label">Tên hợp đồng *</label><input className="input" value={f.name ?? ''} onChange={(e) => set('name', e.target.value)} placeholder="VD: HĐ cung cấp & lắp đặt hệ thống PCCC – Lô HH3" /></div>
        <div><label className="label">Gói thầu</label><input className="input" value={f.pkg ?? ''} onChange={(e) => set('pkg', e.target.value)} placeholder="VD: Gói thầu PCCC" /></div>
        <div><label className="label">Hệ</label><select className="input" value={f.sys ?? ''} onChange={(e) => set('sys', e.target.value)}><option value="">— Nhiều hệ / không phân —</option>{[...new Set([...SYSTEMS, ...(f.sys ? [f.sys] : [])])].map((x) => <option key={x}>{x}</option>)}</select></div>
        <div><label className="label">Chủ đầu tư / đối tác</label><input className="input" value={f.partner ?? ''} onChange={(e) => set('partner', e.target.value)} /></div>
        <div><label className="label">Số hợp đồng</label><input className="input" value={f.contractNo ?? ''} onChange={(e) => set('contractNo', e.target.value)} /></div>
        <div><label className="label">Ngày ký</label><input type="date" className="input" value={f.signDate ?? ''} onChange={(e) => set('signDate', e.target.value)} /></div>
        <div className="sm:col-span-2"><label className="label">Ghi chú</label><textarea className="input min-h-[60px]" value={f.note ?? ''} onChange={(e) => set('note', e.target.value)} /></div>
        {!f.id && <p className="text-xs text-slate-500 sm:col-span-2">Lưu xong, mở hợp đồng để tải lên thương thảo, hợp đồng, thông báo trúng thầu và các phụ lục. Giá trị hợp đồng nhập ở phần BOQ & thanh toán (bảo mật).</p>}
      </div>
    </Modal>
  );
}

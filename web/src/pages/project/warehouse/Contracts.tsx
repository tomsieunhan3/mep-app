import { useState } from 'react';
import { addDoc, deleteDoc, doc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import clsx from 'clsx';
import { ClipboardPaste, FileSpreadsheet, FileText, Pencil, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { db } from '../../../lib/firebase';
import { itemsCol } from '../../../lib/hooks';
import { fmtNum } from '../../../lib/format';
import { r1 } from '../../../lib/schedule';
import { CT_STATE, contractRows, parseTable, type Contract } from '../../../lib/warehouse';
import { Badge, Button, EmptyState, Modal, toast } from '../../../components/ui';
import type { WH } from './WarehousePage';

const MOD = 'contracts';

export function ContractView({ W }: { W: WH }) {
  const [basis, setBasis] = useState<'Nhập' | 'Xuất'>('Nhập');
  const [st, setSt] = useState('');
  const [edit, setEdit] = useState<Partial<Contract> | null>(null);
  const [paste, setPaste] = useState(false);
  const rows = contractRows(W.contracts, W.docs, basis)
    .filter((r) => !st || (st === 'warn' ? r.st !== 'ok' : r.st === st))
    .sort((a, b) => ({ over: 0, warn: 1, ok: 2 }[a.st] - { over: 0, warn: 1, ok: 2 }[b.st]) || b.pct - a.pct);
  const cnt = (k: string) => contractRows(W.contracts, W.docs, basis).filter((r) => r.st === k).length;

  async function del(c: Contract) {
    if (!confirm(`Xóa khối lượng hợp đồng của ${c.code}?`)) return;
    try { await deleteDoc(doc(itemsCol(W.project.id, MOD), c.id)); } catch (e: any) { toast(e.message, 'err'); }
  }

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center gap-2 p-3">
        <span className="text-sm text-slate-500">So sánh với</span>
        <div className="flex rounded-lg border border-slate-300 p-0.5">
          {(['Nhập', 'Xuất'] as const).map((k) => <button key={k} onClick={() => setBasis(k)} className={clsx('rounded-md px-3 py-1.5 text-sm', basis === k ? 'bg-brand-600 text-white' : 'text-slate-600')}>{k === 'Nhập' ? 'Đã nhập kho' : 'Đã bàn giao'}</button>)}
        </div>
        {(['over', 'warn', 'ok'] as const).map((k) => (
          <button key={k} onClick={() => setSt(st === k ? '' : k)} className={clsx('rounded-full', st === k && 'ring-2 ring-brand-300')}><Badge className={CT_STATE[k].color}>{CT_STATE[k].label}: {cnt(k)}</Badge></button>
        ))}
        <span className="flex-1" />
        {W.canContract('create') && <>
          <Button variant="secondary" onClick={W.importXlsx}><FileSpreadsheet className="h-4 w-4" />Nhập từ file Excel</Button>
          <Button variant="secondary" onClick={() => setPaste(true)}><ClipboardPaste className="h-4 w-4" />Dán từ Excel</Button>
          <Button onClick={() => setEdit({})}><Plus className="h-4 w-4" />Thêm</Button>
        </>}
      </div>
      {!W.contracts.length ? <div className="card"><EmptyState icon={FileText} title="Chưa nhập khối lượng hợp đồng" desc="Nhập khối lượng vật tư theo hợp đồng để app cảnh báo khi nhập kho / bàn giao gần hoặc vượt hợp đồng." /></div> : (
        <div className="card overflow-x-auto">
          <table className="w-full">
            <thead className="bg-slate-50"><tr><th className="th">Vật tư</th><th className="th text-right">Hợp đồng</th><th className="th text-right">{basis === 'Nhập' ? 'Đã nhập' : 'Đã bàn giao'}</th><th className="th min-w-[160px]">Tỷ lệ</th><th className="th text-right">Còn lại</th><th className="th">Ghi chú</th><th className="th" /></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => { const it = W.item(r.c.code); return (
                <tr key={r.c.id}>
                  <td className="td"><b>{r.c.code}</b> – {it?.name}</td><td className="td text-right">{fmtNum(r.c.qty)} {it?.unit}</td><td className="td text-right">{fmtNum(r1(r.used))}</td>
                  <td className="td"><div className="h-2 rounded-full bg-slate-100"><div className={clsx('h-full rounded-full', CT_STATE[r.st].bar)} style={{ width: `${Math.min(100, r.pct)}%` }} /></div><p className="mt-0.5 text-xs text-slate-500">{Math.round(r.pct)}% · {CT_STATE[r.st].label}</p></td>
                  <td className={clsx('td text-right', r.c.qty - r.used < 0 && 'font-semibold text-rose-600')}>{fmtNum(r1(r.c.qty - r.used))}</td><td className="td text-sm">{r.c.note}</td>
                  <td className="td"><div className="flex justify-end gap-1">
                    {W.canContract('edit') && <button className="p-1 text-slate-400 hover:text-brand-600" onClick={() => setEdit(r.c)}><Pencil className="h-4 w-4" /></button>}
                    {W.canContract('delete') && <button className="p-1 text-slate-400 hover:text-rose-600" onClick={() => del(r.c)}><Trash2 className="h-4 w-4" /></button>}
                  </div></td>
                </tr>
              ); })}
            </tbody>
          </table>
        </div>
      )}
      {edit && <ContractForm W={W} c={edit} onClose={() => setEdit(null)} />}
      {paste && <PasteContracts W={W} onClose={() => setPaste(false)} />}
    </div>
  );
}

function ContractForm({ W, c, onClose }: { W: WH; c: Partial<Contract>; onClose: () => void }) {
  const { profile } = useAuth();
  const [text, setText] = useState(c.code ? `${c.code} — ${W.item(c.code)?.name ?? ''}` : '');
  const [qty, setQty] = useState(c.qty !== undefined ? String(c.qty) : '');
  const [note, setNote] = useState(c.note ?? '');
  async function save() {
    const code = text.split(' — ')[0].trim();
    if (!W.item(code)) return toast('Chọn vật tư trong danh mục', 'err');
    if (!(Number(qty) > 0)) return toast('Nhập khối lượng hợp đồng', 'err');
    const dup = W.contracts.find((x) => x.code === code && x.id !== c.id);
    try {
      if (c.id || dup) await updateDoc(doc(itemsCol(W.project.id, MOD), (c.id ?? dup!.id)!), { code, qty: Number(qty), note, updatedAt: serverTimestamp(), updatedBy: profile!.uid });
      else await addDoc(itemsCol(W.project.id, MOD), { code, qty: Number(qty), note, projectId: W.project.id, module: MOD, createdBy: profile!.uid, createdAt: serverTimestamp() });
      toast('Đã lưu'); onClose();
    } catch (e: any) { toast(e.code === 'permission-denied' ? 'Không có quyền' : e.message, 'err'); }
  }
  return (
    <Modal open onClose={onClose} title="Khối lượng hợp đồng" footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button onClick={save}>Lưu</Button></>}>
      <div className="space-y-3">
        <datalist id="ct-items">{W.catalog.map((i) => <option key={i.code} value={`${i.code} — ${i.name}`} />)}</datalist>
        <div><label className="label">Vật tư</label><input className="input" list="ct-items" value={text} onChange={(e) => setText(e.target.value)} disabled={!!c.id} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Khối lượng hợp đồng</label><input type="number" step="any" className="input" value={qty} onChange={(e) => setQty(e.target.value)} /></div>
          <div><label className="label">Ghi chú (số HĐ, phụ lục)</label><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></div>
        </div>
      </div>
    </Modal>
  );
}

function PasteContracts({ W, onClose }: { W: WH; onClose: () => void }) {
  const { profile } = useAuth();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const rows = parseTable(text).filter((r) => r[0] && !/^m[aã]/i.test(r[0])).map((r) => ({ code: r[0], qty: Number(String(r[1] ?? '').replace(/\./g, '').replace(',', '.')), note: r[2] ?? '', ok: !!W.item(r[0]) }));
  async function go() {
    const ok = rows.filter((r) => r.ok && r.qty > 0);
    if (!ok.length) return toast('Không có dòng hợp lệ', 'err');
    setBusy(true);
    try {
      const b = writeBatch(db);
      ok.forEach((r) => {
        const ex = W.contracts.find((c) => c.code === r.code);
        if (ex) b.update(doc(itemsCol(W.project.id, MOD), ex.id), { qty: r.qty, note: r.note, updatedAt: serverTimestamp(), updatedBy: profile!.uid });
        else b.set(doc(itemsCol(W.project.id, MOD)), { code: r.code, qty: r.qty, note: r.note, projectId: W.project.id, module: MOD, createdBy: profile!.uid, createdAt: serverTimestamp() });
      });
      await b.commit(); toast(`Đã nhập ${ok.length} dòng`); onClose();
    } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  }
  return (
    <Modal open wide onClose={onClose} title="Dán khối lượng hợp đồng từ Excel"
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={busy} onClick={go}>Nhập {rows.filter((r) => r.ok && r.qty > 0).length} dòng</Button></>}>
      <p className="mb-2 text-sm text-slate-500">Copy 3 cột từ Excel: <b>Mã vật tư · Khối lượng · Ghi chú</b> rồi dán vào ô dưới. Mã đã có sẽ được cập nhật.</p>
      <textarea className="input min-h-[160px] font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} />
      {rows.length > 0 && <p className="mt-2 text-sm">{rows.filter((r) => r.ok).length} dòng hợp lệ · <span className="text-rose-600">{rows.filter((r) => !r.ok).length} mã không có trong danh mục: {rows.filter((r) => !r.ok).slice(0, 6).map((r) => r.code).join(', ')}</span></p>}
    </Modal>
  );
}

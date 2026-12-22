import { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import clsx from 'clsx';
import { Layers, Pencil, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { db } from '../../../lib/firebase';
import { itemsCol } from '../../../lib/hooks';
import { fmtNum } from '../../../lib/format';
import { r1 } from '../../../lib/schedule';
import { SYSTEMS } from '../../../config/modules';
import { expandLocs, quotaTable, type Quota } from '../../../lib/warehouse';
import { Badge, Button, EmptyState, Modal, toast } from '../../../components/ui';
import type { WH } from './WarehousePage';

const MOD = 'quotas';
const locCmp = (a: string, b: string) => a.localeCompare(b, 'vi', { numeric: true });

export function QuotaView({ W }: { W: WH }) {
  const [sys, setSys] = useState('');
  const [mode, setMode] = useState<'cards' | 'list'>('cards');
  const [form, setForm] = useState(false);
  const [edit, setEdit] = useState<Quota | null>(null);
  const rows = useMemo(() => quotaTable(W.quotas, W.docs).filter((r) => !sys || r.sys === sys), [W.quotas, W.docs, sys]);
  const locs = [...new Set(rows.map((r) => r.loc))].sort(locCmp);
  const systems = [...new Set([...W.quotas.map((q) => q.sys), ...rows.map((r) => r.sys)].filter(Boolean))];

  async function del(q: Quota) {
    if (!confirm(`Xóa định mức ${q.code} – ${q.loc}?`)) return;
    try { await deleteDoc(doc(itemsCol(W.project.id, MOD), q.id)); } catch (e: any) { toast(e.message, 'err'); }
  }

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center gap-2 p-3">
        <select className="input w-auto" value={sys} onChange={(e) => setSys(e.target.value)}><option value="">Tất cả hệ</option>{systems.map((s) => <option key={s}>{s}</option>)}</select>
        <div className="flex rounded-lg border border-slate-300 p-0.5">
          {(['cards', 'list'] as const).map((k) => <button key={k} onClick={() => setMode(k)} className={clsx('rounded-md px-3 py-1.5 text-sm', mode === k ? 'bg-brand-600 text-white' : 'text-slate-600')}>{k === 'cards' ? 'Theo tầng' : 'Danh sách định mức'}</button>)}
        </div>
        <span className="flex-1" />
        {W.canQuota('create') && <Button onClick={() => setForm(true)}><Plus className="h-4 w-4" />Thêm định mức</Button>}
      </div>

      {!rows.length ? <div className="card"><EmptyState icon={Layers} title="Chưa có định mức" desc="Nhập định mức vật tư theo hệ và tầng / zone, VD: Tầng 6 - Tầng 10, T3, T5, Hầm 1 - Hầm 3. Biên bản bàn giao có ghi tầng/zone sẽ được trừ vào định mức." /></div>
        : mode === 'cards' ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {locs.map((loc) => {
              const rs = rows.filter((r) => r.loc === loc);
              const over = rs.filter((r) => r.quota > 0 && r.given > r.quota + 1e-9).length;
              const bySys = [...new Set(rs.map((r) => r.sys))];
              return (
                <div key={loc} className={clsx('card p-4', over && 'border-rose-300')}>
                  <div className="mb-2 flex items-center justify-between"><p className="font-semibold">{loc}</p>{over > 0 && <Badge className="bg-rose-100 text-rose-700">Vượt ĐM: {over}</Badge>}</div>
                  {bySys.map((s) => (
                    <div key={s} className="mb-2">
                      <p className="text-xs font-semibold uppercase text-brand-700">{s || 'Chưa ghi hệ'}</p>
                      <table className="w-full text-xs">
                        <thead><tr className="text-slate-400"><th className="text-left font-medium">Vật tư</th><th className="text-right font-medium">ĐM</th><th className="text-right font-medium">Đã giao</th><th className="text-right font-medium">Còn</th></tr></thead>
                        <tbody>{rs.filter((r) => r.sys === s).map((r) => { const left = r.quota - r.given; return (
                          <tr key={r.code}><td className="py-0.5 pr-2">{W.item(r.code)?.name ?? r.code}</td><td className="text-right">{fmtNum(r1(r.quota))}</td><td className="text-right">{fmtNum(r1(r.given))}</td>
                            <td className={clsx('text-right font-semibold', r.quota > 0 && left < -1e-9 ? 'text-rose-600' : r.quota === 0 ? 'text-slate-400' : '')}>{r.quota === 0 ? '—' : fmtNum(r1(left))}</td></tr>
                        ); })}</tbody>
                      </table>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50"><tr><th className="th">Tầng / zone</th><th className="th">Hệ</th><th className="th">Vật tư</th><th className="th text-right">Định mức</th><th className="th">Ghi chú</th><th className="th" /></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {[...W.quotas].filter((q) => !sys || q.sys === sys).sort((a, b) => locCmp(a.loc, b.loc) || a.code.localeCompare(b.code)).map((q) => (
                  <tr key={q.id}><td className="td">{q.loc}</td><td className="td">{q.sys}</td><td className="td">{q.code} – {W.item(q.code)?.name}</td><td className="td text-right">{fmtNum(q.qty)} {W.item(q.code)?.unit}</td><td className="td">{q.note}</td>
                    <td className="td"><div className="flex justify-end gap-1">
                      {W.canQuota('edit') && <button className="p-1 text-slate-400 hover:text-brand-600" onClick={() => setEdit(q)}><Pencil className="h-4 w-4" /></button>}
                      {W.canQuota('delete') && <button className="p-1 text-slate-400 hover:text-rose-600" onClick={() => del(q)}><Trash2 className="h-4 w-4" /></button>}
                    </div></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      {form && <QuotaForm W={W} onClose={() => setForm(false)} />}
      {edit && <QuotaEdit W={W} q={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function QuotaForm({ W, onClose }: { W: WH; onClose: () => void }) {
  const { profile } = useAuth();
  const [sys, setSys] = useState(SYSTEMS[0]);
  const [locText, setLocText] = useState('');
  const [mode, setMode] = useState<'each' | 'split'>('each');
  const [lines, setLines] = useState([{ text: '', qty: '' }]);
  const [busy, setBusy] = useState(false);
  const locs = expandLocs(locText);
  const opts = W.catalog.map((i) => `${i.code} — ${i.name}`);

  async function save() {
    if (!locs.length) return toast('Nhập tầng / zone', 'err');
    const ls = lines.filter((l) => l.text || l.qty).map((l) => ({ code: l.text.split(' — ')[0].trim(), qty: Number(l.qty) }));
    if (!ls.length) return toast('Thêm vật tư', 'err');
    for (const l of ls) { if (!W.item(l.code)) return toast(`Không có vật tư ${l.code} trong danh mục`, 'err'); if (!(l.qty > 0)) return toast(`Nhập định mức cho ${l.code}`, 'err'); }
    if (locs.length * ls.length > 450) return toast('Quá nhiều dòng một lần (tối đa 450)', 'err');
    setBusy(true);
    try {
      const b = writeBatch(db);
      for (const l of ls) {
        let per = locs.map(() => l.qty);
        if (mode === 'split') {
          const n = locs.length, isInt = Number.isInteger(l.qty);
          if (isInt) { const base = Math.floor(l.qty / n), rem = l.qty - base * n; per = locs.map((_, i) => base + (i === 0 ? rem : 0)); }
          else per = locs.map(() => Math.round((l.qty / n) * 1000) / 1000);
        }
        locs.forEach((loc, i) => b.set(doc(itemsCol(W.project.id, MOD)), { sys, loc, code: l.code, qty: per[i], note: '', projectId: W.project.id, module: MOD, createdBy: profile!.uid, createdAt: serverTimestamp() }));
      }
      await b.commit();
      toast(`Đã thêm ${locs.length * ls.length} dòng định mức`); onClose();
    } catch (e: any) { toast(e.code === 'permission-denied' ? 'Không có quyền nhập định mức' : e.message, 'err'); } finally { setBusy(false); }
  }
  return (
    <Modal open wide onClose={onClose} title="Thêm định mức vật tư theo tầng / zone"
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={busy} onClick={save}>Lưu định mức</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label">Hệ</label><select className="input" value={sys} onChange={(e) => setSys(e.target.value)}>{SYSTEMS.map((s) => <option key={s}>{s}</option>)}</select></div>
          <div><label className="label">Tầng / zone</label><input className="input" value={locText} onChange={(e) => setLocText(e.target.value)} placeholder="Tầng 6 - Tầng 10 · T3, T5 · Hầm 1 - Hầm 3" />
            {locs.length > 0 && <p className="mt-1 text-xs text-slate-500">{locs.length} vị trí: {locs.slice(0, 8).join(', ')}{locs.length > 8 && '…'}</p>}</div>
        </div>
        <div className="flex gap-4 text-sm">
          <label className="flex items-center gap-1.5"><input type="radio" className="accent-brand-600" checked={mode === 'each'} onChange={() => setMode('each')} />Mỗi tầng / zone được số lượng này</label>
          <label className="flex items-center gap-1.5"><input type="radio" className="accent-brand-600" checked={mode === 'split'} onChange={() => setMode('split')} />Tổng số lượng, chia đều</label>
        </div>
        <datalist id="q-items">{opts.map((o) => <option key={o} value={o} />)}</datalist>
        {lines.map((l, i) => (
          <div key={i} className="grid grid-cols-[1fr_130px_auto] gap-2">
            <input className="input" list="q-items" placeholder="Vật tư" value={l.text} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
            <input type="number" step="any" className="input" placeholder="Số lượng" value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} />
            <button className="px-2 text-slate-400 hover:text-rose-600" onClick={() => setLines(lines.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
        <Button size="sm" variant="secondary" onClick={() => setLines([...lines, { text: '', qty: '' }])}><Plus className="h-3.5 w-3.5" />Thêm vật tư</Button>
      </div>
    </Modal>
  );
}

function QuotaEdit({ W, q, onClose }: { W: WH; q: Quota; onClose: () => void }) {
  const [f, setF] = useState({ sys: q.sys, loc: q.loc, qty: String(q.qty), note: q.note ?? '' });
  async function save() {
    if (!(Number(f.qty) >= 0) || !f.loc.trim()) return toast('Dữ liệu không hợp lệ', 'err');
    try { await updateDoc(doc(itemsCol(W.project.id, MOD), q.id), { sys: f.sys, loc: f.loc.trim(), qty: Number(f.qty), note: f.note }); toast('Đã lưu'); onClose(); }
    catch (e: any) { toast(e.message, 'err'); }
  }
  return (
    <Modal open onClose={onClose} title={`Sửa định mức ${q.code}`} footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button onClick={save}>Lưu</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">Hệ</label><select className="input" value={f.sys} onChange={(e) => setF({ ...f, sys: e.target.value })}>{[...new Set([f.sys, ...SYSTEMS])].map((s) => <option key={s}>{s}</option>)}</select></div>
        <div><label className="label">Tầng / zone</label><input className="input" value={f.loc} onChange={(e) => setF({ ...f, loc: e.target.value })} /></div>
        <div><label className="label">Định mức ({W.item(q.code)?.unit})</label><input type="number" step="any" className="input" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} /></div>
        <div><label className="label">Ghi chú</label><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
      </div>
    </Modal>
  );
}

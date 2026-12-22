import { useEffect, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { ArrowDown, ArrowUp, Layers, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { DEFAULT_SYSTEMS } from '../config/modules';
import { Button, toast } from './ui';

/** Cài đặt tên các hệ (dùng cho biên bản họp, tiến độ, kho, định mức…) – lưu ở config/systems */
export function SystemsSettings() {
  const { systems, profile } = useAuth();
  const [list, setList] = useState<string[]>(systems);
  const [busy, setBusy] = useState(false);
  useEffect(() => setList(systems), [systems]);
  const clean = [...new Set(list.map((x) => x.trim()).filter(Boolean))];
  const dirty = clean.join('|') !== systems.join('|');
  const move = (i: number, d: number) => { const a = [...list]; [a[i], a[i + d]] = [a[i + d], a[i]]; setList(a); };

  async function save(data: string[]) {
    if (!data.length) return toast('Cần ít nhất một hệ', 'err');
    setBusy(true);
    try { await setDoc(doc(db, 'config', 'systems'), { list: data, updatedBy: profile!.uid, updatedAt: serverTimestamp() }); toast('Đã lưu danh sách hệ'); }
    catch (e: any) { toast(e.code === 'permission-denied' ? 'Chỉ Giám đốc / Quản trị được sửa danh sách hệ' : e.message, 'err'); }
    finally { setBusy(false); }
  }

  return (
    <div className="card mb-5">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
        <Layers className="h-4 w-4 text-brand-600" /><p className="flex-1 font-semibold">Danh sách hệ</p>
        <Button size="sm" variant="secondary" onClick={() => setList([...DEFAULT_SYSTEMS])}><RotateCcw className="h-3.5 w-3.5" />Mặc định</Button>
        <Button size="sm" loading={busy} disabled={!dirty} onClick={() => save(clean)}><Save className="h-3.5 w-3.5" />Lưu danh sách hệ</Button>
      </div>
      <div className="space-y-2 p-4">
        <p className="text-xs text-slate-500">Dùng cho Biên bản họp (mỗi hệ một phiên, theo thứ tự dưới đây), Tiến độ, Kho, Định mức… Đổi tên không tự sửa dữ liệu đã nhập trước đó.</p>
        {list.map((x, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="w-6 text-right text-sm text-slate-400">{i + 1}.</span>
            <input className="input max-w-md" value={x} onChange={(e) => setList(list.map((y, j) => (j === i ? e.target.value : y)))} placeholder="Tên hệ" />
            <button className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30" disabled={i === 0} title="Lên" onClick={() => move(i, -1)}><ArrowUp className="h-4 w-4" /></button>
            <button className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30" disabled={i === list.length - 1} title="Xuống" onClick={() => move(i, 1)}><ArrowDown className="h-4 w-4" /></button>
            <button className="p-1 text-slate-400 hover:text-rose-600" title="Xóa" onClick={() => setList(list.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
        <button className="ml-8 flex items-center gap-1 text-sm font-medium text-brand-600 hover:underline" onClick={() => setList([...list, ''])}><Plus className="h-3.5 w-3.5" />Thêm hệ</button>
      </div>
    </div>
  );
}

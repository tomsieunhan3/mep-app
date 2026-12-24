import { useMemo, useRef, useState } from 'react';
import { collection, doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import clsx from 'clsx';
import { AlertTriangle, Download, FileSpreadsheet, Search, Upload } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { db } from '../../../lib/firebase';
import { itemsCol } from '../../../lib/hooks';
import { fmtNum, plain } from '../../../lib/format';
import { ITEM_GROUPS, textMatch } from '../../../lib/warehouse';
import { downloadTemplate } from '../../../lib/whTemplate';
import { colName, compare, detectItems, FIELDS, parseItems, patchOf, readBook, readSuppliers, type ColMap, type ImpRow, type RawSheet } from '../../../lib/whImport';
import { Badge, Button, Modal, toast } from '../../../components/ui';
import type { WH } from './WarehousePage';

const ST: Record<ImpRow['st'], [string, string]> = {
  new: ['Mới', 'bg-emerald-100 text-emerald-800'], upd: ['Có thay đổi', 'bg-blue-100 text-blue-800'], same: ['Đã có', 'bg-slate-100 text-slate-700'],
  diff: ['Khác vật tư', 'bg-rose-100 text-rose-800'], moved: ['Đã có mã khác', 'bg-amber-100 text-amber-900'], dup: ['Trùng mã', 'bg-rose-100 text-rose-800'],
};
const okDefault = (r: ImpRow) => r.st === 'new' || r.st === 'upd' || r.st === 'same';
type Src = { file: string; sheets: RawSheet[]; items: { i: number; head: number; map: ColMap }[]; sup: { i: number; list: { name: string; items: string }[] }[] };

export function ImportData({ W, onClose }: { W: WH; onClose: () => void }) {
  const { profile } = useAuth(), inp = useRef<HTMLInputElement>(null);
  const [src, setSrc] = useState<Src | null>(null), [cur, setCur] = useState(0), [map, setMap] = useState<ColMap>({}), [mapOpen, setMapOpen] = useState(false);
  const canCat = W.canDoc('create') || W.canQuota('create') || W.canContract('create'), canQty = W.canContract('create');
  const [want, setWant] = useState({ cat: canCat, qty: canQty, sup: canCat }), [off, setOff] = useState<Set<string>>(new Set()), [on, setOn] = useState<Set<string>>(new Set()), [supOff, setSupOff] = useState<Set<string>>(new Set());
  const [f, setF] = useState({ q: '', sys: '', part: '', group: '', st: '' }), [busy, setBusy] = useState(''), [drag, setDrag] = useState(false);

  const [tpl, setTpl] = useState(false);
  async function template() {
    setTpl(true);
    try { await downloadTemplate([...new Set([...ITEM_GROUPS, ...W.catalog.map((c) => c.group ?? '').filter(Boolean)])]); } catch (e: any) { toast('Không tạo được file mẫu: ' + (e.message ?? e), 'err'); } finally { setTpl(false); }
  }
  async function open(file?: File | null) {
    if (!file) return;
    if (!/\.xlsx$/i.test(file.name)) return toast('Chỉ đọc được file .xlsx. File .xls thì mở bằng Excel rồi Lưu thành .xlsx.', 'err');
    setBusy('Đang đọc file…');
    try {
      const sheets = await readBook(file), items: Src['items'] = [], sup: Src['sup'] = [];
      sheets.forEach((s, i) => { if (/^huong dan/.test(plain(s.name))) return; const d = detectItems(s); if (d) items.push({ i, ...d }); else { const l = readSuppliers(s); if (l?.length) sup.push({ i, list: l }); } });
      if (!items.length && !sup.length) return toast('Không thấy sheet nào có cột "Mã VT" và "Tên VT", hoặc cột "Tên NCC". Bấm Tải file mẫu để xem cách đặt cột.', 'err');
      setSrc({ file: file.name, sheets, items, sup }); setCur(0); setMap(items[0]?.map ?? {}); setOff(new Set()); setOn(new Set()); setSupOff(new Set()); setF({ q: '', sys: '', part: '', group: '', st: '' });
    } catch (e: any) { toast('Không đọc được file: ' + (e.message ?? e), 'err'); } finally { setBusy(''); }
  }

  const it = src?.items[cur], sheet = it && src!.sheets[it.i];
  const parsed = useMemo(() => (sheet && map.code !== undefined && map.name !== undefined ? parseItems(sheet, it!.head, map) : { rows: [], heads: 0 }), [sheet, map]);
  const rows = useMemo(() => compare(parsed.rows, W.catalog, W.contracts), [parsed, W.catalog, W.contracts]);
  // mặc định chọn dòng an toàn; dòng nghi sai mã phải tự tay tick
  const picked = (r: ImpRow) => r.st !== 'dup' && (okDefault(r) ? !off.has(r.code) : on.has(r.code));
  const setPick = (list: ImpRow[], v: boolean) => { const a = new Set(off), b = new Set(on); for (const r of list) { if (okDefault(r)) v ? a.delete(r.code) : a.add(r.code); else if (r.st !== 'dup') v ? b.add(r.code) : b.delete(r.code); } setOff(a); setOn(b); };
  const has = (r: ImpRow) => (!f.sys || r.sys === f.sys) && (!f.part || r.part === f.part) && (!f.group || r.group === f.group) && (!f.st || (f.st === 'lot' ? r.lot : f.st === 'qty' ? (r.qty ?? 0) > 0 : f.st === 'noqty' ? !((r.qty ?? 0) > 0) : r.st === f.st)) && (!f.q || textMatch(`${r.code} ${r.name} ${r.spec} ${r.area}`, f.q));
  const shown = rows.filter(has), sel = rows.filter(picked), known = new Set(W.catalog.map((c) => c.code));
  const cat = want.cat ? sel.filter((r) => r.st !== 'same') : [];
  const qtyAll = want.qty ? sel.filter((r) => (r.qty ?? 0) > 0 && r.qty !== r.oldQty) : [], qty = qtyAll.filter((r) => (want.cat || known.has(r.code)) && (r.oldQty === undefined || W.canContract('edit')));
  const supNow = new Set(W.suppliers.map((s) => plain(s.name))), supAll = (src?.sup ?? []).flatMap((s) => s.list).filter((s, i, a) => a.findIndex((x) => plain(x.name) === plain(s.name)) === i), sup = want.sup ? supAll.filter((s) => !supNow.has(plain(s.name)) && !supOff.has(s.name)) : [];
  const uniq = (k: 'sys' | 'part' | 'group') => [...new Set(rows.map((r) => r[k]))].map((v) => [v, rows.filter((r) => r[k] === v).length] as const);
  const n = (s: ImpRow['st']) => rows.filter((r) => r.st === s).length, forms = rows.filter((r) => r.formula).length, total = cat.length + qty.length + sup.length;
  const parts = [cat.length && `${cat.length} vật tư`, qty.length && `${qty.length} khối lượng hợp đồng`, sup.length && `${sup.length} nhà cung cấp`].filter(Boolean).join(', ');
  const close = () => { if (busy) return; if (!src || confirm('Đóng màn hình nhập? Phần đang chọn sẽ mất.')) onClose(); };

  async function go() {
    const over = cat.filter((r) => r.st === 'diff'), used = new Set(W.docs.flatMap((d) => d.lines.map((l) => l.code))), bad = over.filter((r) => used.has(r.code));
    if (over.length && !confirm(`${over.length} mã đang là vật tư khác trong app sẽ bị đổi tên theo file${bad.length ? `, trong đó ${bad.length} mã đã có phiếu kho (${bad.slice(0, 5).map((r) => r.code).join(', ')}) nên phiếu cũ cũng đổi tên theo` : ''}. Vẫn nhập?`)) return;
    const uid = profile!.uid, ops: ((b: ReturnType<typeof writeBatch>) => void)[] = [], byCt = new Map(W.contracts.map((c) => [c.code, c]));
    for (const r of cat) ops.push((b) => (r.old
      ? b.update(doc(db, 'catalog', r.old.id), { ...patchOf(r), updatedBy: uid, updatedAt: serverTimestamp() })
      : b.set(doc(collection(db, 'catalog')), { code: r.code, name: r.name, spec: r.spec, unit: r.unit, group: r.group, area: r.area, min: r.min ?? 0, loc: r.loc ?? '', createdBy: uid, updatedBy: uid, updatedAt: serverTimestamp() })));
    for (const r of qty) { const c = byCt.get(r.code), col = itemsCol(W.project.id, 'contracts'); ops.push((b) => (c
      ? b.update(doc(col, c.id), { qty: r.qty, ...(r.note ? { note: r.note } : {}), updatedAt: serverTimestamp(), updatedBy: uid })
      : b.set(doc(col), { code: r.code, qty: r.qty, note: r.note, projectId: W.project.id, module: 'contracts', createdBy: uid, createdAt: serverTimestamp() }))); }
    for (const s of sup) ops.push((b) => b.set(doc(collection(db, 'suppliers')), { name: s.name, items: s.items, createdBy: uid, updatedBy: uid, updatedAt: serverTimestamp() }));
    let done = 0;
    try {
      for (let i = 0; i < ops.length; i += 200) { setBusy(`Đang ghi ${done}/${ops.length}…`); const b = writeBatch(db), part = ops.slice(i, i + 200); part.forEach((o) => o(b)); await b.commit(); done += part.length; }
      toast(`Đã nhập ${parts}`); onClose();
    } catch (e: any) { toast(`${done ? `Mới ghi được ${done}/${ops.length} dòng. ` : ''}${e.code === 'permission-denied' ? 'Không có quyền ghi, hoặc bản web mới chưa được triển khai.' : e.message} Bấm nhập lại sẽ chỉ ghi phần còn thiếu.`, 'err'); } finally { setBusy(''); }
  }

  const Want = ({ k, label, sub, can, no }: { k: 'cat' | 'qty' | 'sup'; label: string; sub: string; can: boolean; no?: string }) => (
    <label className={clsx('flex items-start gap-2.5 rounded-lg border p-3', want[k] && can ? 'border-brand-600 bg-brand-50' : 'border-slate-300', can ? 'cursor-pointer' : 'opacity-60')}>
      <input type="checkbox" className="mt-0.5 h-[18px] w-[18px] accent-brand-600" disabled={!can} checked={want[k] && can} onChange={(e) => setWant({ ...want, [k]: e.target.checked })} /><span className="text-sm"><span className="block font-semibold">{label}</span><span className="text-slate-600">{can ? sub : no}</span></span></label>);
  const Sel = ({ k, all, opts }: { k: 'sys' | 'part' | 'group' | 'st'; all: string; opts: (readonly [string, number | string, string?])[] }) => <select aria-label={all} className="input !w-auto" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}><option value="">{all}</option>{opts.map(([v, c, l]) => <option key={v} value={v}>{l ?? v} ({c})</option>)}</select>;

  return (
    <Modal open wide="xl" onClose={close} title="Nhập dữ liệu kho từ Excel"
      footer={src ? <><span className="mr-auto self-center text-sm text-slate-600">{busy || (total ? `Sẽ ghi: ${parts}` : 'Chưa có gì để ghi')}</span><Button variant="secondary" onClick={() => inp.current?.click()} disabled={!!busy}>Chọn file khác</Button><Button loading={!!busy} disabled={!total} onClick={go}>Nhập dữ liệu đã chọn</Button></> : undefined}>
      <input ref={inp} type="file" accept=".xlsx" className="hidden" aria-label="Chọn file Excel" onChange={(e) => { open(e.target.files?.[0]); e.target.value = ''; }} />
      {!src ? <div className="space-y-4">
        <button onClick={() => inp.current?.click()} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); open(e.dataTransfer.files[0]); }}
          className={clsx('flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-10', drag ? 'border-brand-600 bg-brand-50' : 'border-slate-300 hover:border-brand-400')}><Upload className="h-7 w-7 text-brand-600" /><span className="font-medium">{busy || 'Chọn file Excel hoặc kéo thả vào đây'}</span><span className="text-sm text-slate-600">File .xlsx. Bạn xem và chọn từng dòng trước khi ghi.</span></button>
        <div><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">File cần có các cột</p><Button variant="secondary" loading={tpl} onClick={template}>{!tpl && <Download className="h-4 w-4" />}Tải file mẫu</Button></div><div className="overflow-x-auto"><table className="w-full border-collapse text-sm [&_td]:border [&_td]:border-slate-200 [&_td]:px-2.5 [&_td]:py-1.5 [&_th]:border [&_th]:border-slate-200 [&_th]:bg-slate-100 [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left">
          <thead><tr><th>Mã VT *</th><th>Tên VT *</th><th>Quy cách</th><th>ĐVT</th><th>KLHĐ</th><th>Ghi chú</th></tr></thead><tbody><tr><td></td><td className="font-semibold">Hệ thống sprinkler</td><td /><td /><td /><td /></tr><tr><td>CC-DP-69H</td><td>Đầu phun hướng lên D20</td><td>PS215</td><td>cái</td><td>5071</td><td /></tr></tbody></table></div>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700"><li>Dòng có mã là vật tư. Dòng chỉ có tên là đề mục, dùng để ghi khu vực.</li><li>Có thể thêm cột Nhóm, Tồn tối thiểu, Vị trí.</li><li>Sheet nhà cung cấp cần cột Tên NCC, có thể thêm cột Tên vật tư.</li></ul></div>
      </div> : <div className="space-y-4">
        <p className="flex flex-wrap items-center gap-2 text-sm"><FileSpreadsheet className="h-4 w-4 text-emerald-700" /><b>{src.file}</b>
          {src.items.length > 1 ? <select aria-label="Sheet vật tư" className="input !w-auto" value={cur} onChange={(e) => { const i = +e.target.value; setCur(i); setMap(src.items[i].map); setOff(new Set()); setOn(new Set()); }}>{src.items.map((x, i) => <option key={i} value={i}>{src.sheets[x.i].name}</option>)}</select> : null}
          {it && <button className="font-medium text-brand-700 hover:underline" onClick={() => setMapOpen(!mapOpen)}>{mapOpen ? 'Ẩn cột' : 'Xem và đổi cột'}</button>}</p>
        {mapOpen && it && <div className="grid gap-2 rounded-lg border border-slate-300 p-3 sm:grid-cols-3">{FIELDS.map((x) => <div key={x.key}><label className="label">{x.label}{x.need && ' *'}</label><select aria-label={`Cột ${x.label}`} className="input" value={map[x.key] ?? ''} onChange={(e) => { const m = { ...map }; if (e.target.value === '') delete m[x.key]; else m[x.key] = +e.target.value; setMap(m); }}><option value="">Không có</option>{sheet!.rows[it.head].map((h, i) => <option key={i} value={i}>{colName(i)}: {String(h) || '(trống)'}</option>)}</select></div>)}</div>}

        <div className="grid gap-2 sm:grid-cols-3">
          {it && Want({ k: 'cat', label: 'Danh mục vật tư', sub: `${rows.length} mã trong file, dùng chung mọi dự án`, can: canCat, no: 'Bạn không có quyền sửa danh mục' })}
          {it && Want({ k: 'qty', label: 'Khối lượng hợp đồng', sub: `${rows.filter((r) => (r.qty ?? 0) > 0).length} mã có khối lượng, riêng dự án này`, can: canQty, no: 'Bạn không có quyền nhập khối lượng hợp đồng' })}
          {supAll.length > 0 && Want({ k: 'sup', label: 'Nhà cung cấp', sub: `${supAll.length} nhà cung cấp, đã gộp tên trùng`, can: canCat, no: 'Bạn không có quyền' })}
        </div>

        {(forms > 0 || n('diff') + n('moved') + n('dup') > 0) && <div className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          {n('diff') > 0 && <p className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{n('diff')} mã đang là vật tư khác trong app. Chưa chọn sẵn, bạn kiểm tra từng dòng rồi tick.</p>}
          {n('moved') > 0 && <p className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{n('moved')} vật tư đã có trong app với mã khác. Chưa chọn sẵn để tránh tạo hai mã cho một vật tư.</p>}
          {n('dup') > 0 && <p className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{n('dup')} dòng trùng mã trong file, chỉ nhập dòng đầu.</p>}
          {forms > 0 && <p className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{forms} mã trong file là công thức theo số dòng, chèn hoặc xóa dòng là mã đổi. Nên copy cột mã rồi dán lại dạng giá trị (Paste Values).</p>}
        </div>}

        {it && (want.cat || want.qty) && <div className="rounded-xl border border-slate-300">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-300 p-3">
            <div className="relative min-w-[180px] flex-1"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-500" /><input aria-label="Tìm vật tư trong file" className="input !pl-8" placeholder="Tìm mã, tên, quy cách…" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></div>
            {Sel({ k: 'sys', all: 'Mọi hệ', opts: uniq('sys') })}{Sel({ k: 'part', all: 'Mọi khu', opts: uniq('part') })}{Sel({ k: 'group', all: 'Mọi nhóm', opts: uniq('group') })}
            {Sel({ k: 'st', all: 'Mọi trạng thái', opts: [...(Object.keys(ST) as ImpRow['st'][]).filter((k) => n(k)).map((k) => [k, n(k), ST[k][0]] as const), ['qty', rows.filter((r) => (r.qty ?? 0) > 0).length, 'Có khối lượng HĐ'], ['noqty', rows.filter((r) => !((r.qty ?? 0) > 0)).length, 'Không có khối lượng HĐ'], ['lot', rows.filter((r) => r.lot).length, 'Tính trọn gói (lô)']] })}
          </div>
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-300 px-3 py-2 text-sm"><span>Đang hiện <b>{shown.length}</b>, đã chọn <b>{sel.length}</b>/{rows.length} mã</span><Button size="sm" variant="secondary" onClick={() => setPick(shown, true)}>Chọn {shown.length} dòng đang hiện</Button><Button size="sm" variant="secondary" onClick={() => setPick(shown, false)}>Bỏ chọn dòng đang hiện</Button>{shown.length < rows.length && <Button size="sm" variant="secondary" onClick={() => { const no = rows.filter((r) => !has(r)), a = new Set(off), b = new Set(on); no.forEach((r) => { a.add(r.code); b.delete(r.code); }); shown.forEach((r) => (okDefault(r) ? a.delete(r.code) : r.st !== 'dup' && b.add(r.code))); setOff(a); setOn(b); }}>Chỉ lấy dòng đang hiện</Button>}</div>
          <div className="max-h-[48vh] overflow-auto"><table className="w-full"><thead className="sticky top-0 z-10"><tr><th className="th w-10" /><th className="th">Mã</th><th className="th">Vật tư</th><th className="th">Nhóm</th><th className="th">ĐVT</th><th className="th text-right">KL hợp đồng</th><th className="th">Trạng thái</th></tr></thead>
            <tbody className="divide-y divide-slate-200">{shown.map((r) => <tr key={r.line} onClick={() => setPick([r], !picked(r))} className={clsx('cursor-pointer', picked(r) ? 'bg-white hover:bg-slate-50' : 'bg-slate-50 text-slate-500')}>
              <td className="td"><input type="checkbox" aria-label={`Chọn ${r.code}`} className="h-[18px] w-[18px] accent-brand-600" disabled={r.st === 'dup'} checked={picked(r)} onClick={(e) => e.stopPropagation()} onChange={(e) => setPick([r], e.target.checked)} /></td>
              <td className="td whitespace-nowrap font-medium">{r.code}</td><td className="td min-w-[240px]">{r.name}{r.spec && <span className="line-clamp-2 text-xs text-slate-600">{r.spec}</span>}{r.area && <span className="block text-xs text-slate-500">{r.area}</span>}</td><td className="td whitespace-nowrap">{r.old?.group || r.group}</td><td className="td">{r.unit}</td>
              <td className="td text-right">{(r.qty ?? 0) > 0 ? fmtNum(r.qty!) : ''}{r.oldQty !== undefined && (r.qty ?? 0) > 0 && r.oldQty !== r.qty && <span className="block text-xs text-blue-800">đang là {fmtNum(r.oldQty)}</span>}</td>
              <td className="td"><Badge className={ST[r.st][1]}>{ST[r.st][0]}</Badge>{r.why && <span className="mt-0.5 block max-w-[220px] text-xs text-slate-600">{r.why}</span>}</td></tr>)}</tbody></table>
            {!shown.length && <p className="p-6 text-center text-sm text-slate-600">Không có dòng nào khớp bộ lọc.</p>}</div>
          <p className="border-t border-slate-300 px-3 py-2 text-xs text-slate-600">Bỏ qua {parsed.heads} dòng đề mục không có mã. Khối lượng trống hoặc bằng 0 không ghi vào hợp đồng.</p>
        </div>}

        {want.sup && supAll.length > 0 && <div className="rounded-xl border border-slate-300 p-3"><p className="mb-2 font-semibold">Nhà cung cấp</p><div className="flex flex-wrap gap-2">{supAll.map((s) => { const old = supNow.has(plain(s.name)), ck = !old && !supOff.has(s.name); return <label key={s.name} className={clsx('flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm', ck ? 'border-brand-600 bg-brand-50' : 'border-slate-300', old ? 'text-slate-500' : 'cursor-pointer')}><input type="checkbox" className="accent-brand-600" disabled={old} checked={ck} onChange={() => { const x = new Set(supOff); x.has(s.name) ? x.delete(s.name) : x.add(s.name); setSupOff(x); }} />{s.name}{old && ' (đã có)'}</label>; })}</div></div>}
        {qtyAll.length > qty.length && <p className="text-sm text-amber-900">{qtyAll.length - qty.length} khối lượng chưa ghi được vì mã chưa có trong danh mục, hoặc bạn không có quyền sửa khối lượng đã nhập.</p>}
      </div>}
    </Modal>
  );
}

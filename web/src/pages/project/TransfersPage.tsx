/** LUÂN CHUYỂN VẬT TƯ GIỮA CÁC DỰ ÁN: kho bên giao lập → CHT bên giao duyệt → kho bên nhận xác nhận số thực nhận */
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { addDoc, deleteDoc, doc, updateDoc } from 'firebase/firestore';
import clsx from 'clsx';
import { ArrowDownToLine, ArrowRight, ArrowUpFromLine, Ban, CheckCircle2, PackageCheck, Pencil, Plus, Printer, Send, Trash2, Truck, Undo2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { can } from '../../lib/permissions';
import { TR, TR_COLOR, flowErr, hist, moveTransfer, nextFlowNo, shortOf, sideOf, trCol, trLabel, useSites, useWhDocs, type Transfer, type TrLine } from '../../lib/flows';
import { useGlobal } from '../../lib/hooks';
import { useQuery } from '../../lib/useAttendance';
import { stock, type CatItem } from '../../lib/warehouse';
import { fmtDate, fmtNum } from '../../lib/format';
import { todayStr } from '../../lib/schedule';
import { companyNow } from '../../lib/company';
import { esc } from '../../lib/print';
import { printDoc } from '../../lib/printDoc';
import type { Project } from '../../lib/types';
import { FieldInput, FileList } from '../../components/FieldInput';
import { FLOW_CSS, History, Steps } from '../../components/FlowUi';
import { Badge, Button, EmptyState, Modal, Spinner, toast } from '../../components/ui';

const MOD = 'transfers';

export default function TransfersPage({ project }: { project: Project }) {
  const { profile, perms, users } = useAuth(), pid = project.id;
  const rows = useQuery<Transfer>(() => trCol(pid), [pid]), docs = useWhDocs(pid), cat = useGlobal<CatItem>('catalog');
  const [sp, setSp] = useSearchParams(), [form, setForm] = useState<Partial<Transfer> | null>(null), [side, setSide] = useState('all');
  const st = useMemo(() => stock(docs ?? []), [docs]);
  if (!rows || !docs || !cat) return <Spinner />;
  const ok = (a: 'create') => can(profile, project, perms, MOD, a);
  const list = rows.filter((t) => side === 'all' || (side === 'out') === (t.from === pid)).sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no)), open = rows.find((t) => t.id === sp.get('id'));
  const n = (f: (t: Transfer) => boolean) => rows.filter(f).length, incoming = rows.filter((t) => t.to === pid && t.status === TR.go);
  return (
    <div className="space-y-4">
      {incoming.length > 0 && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900"><Truck className="h-5 w-5" /><p className="flex-1">{incoming.length} chuyến vật tư đang chuyển đến dự án này. Kho nhận kiểm đếm rồi xác nhận để cộng tồn kho.</p><Button size="sm" onClick={() => setSp({ id: incoming[0].id })}>Mở phiếu {incoming[0].no}</Button></div>}
      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
          <div className="flex gap-1 rounded-xl bg-slate-100 p-1">{([['all', `Tất cả (${rows.length})`], ['out', `Chuyển đi (${n((t) => t.from === pid)})`], ['in', `Nhận về (${n((t) => t.to === pid)})`]] as const).map(([k, l]) => <button key={k} onClick={() => setSide(k)} className={clsx('rounded-lg px-3 py-1.5 text-sm', side === k ? 'bg-white font-medium text-brand-700 shadow-sm' : 'text-slate-600')}>{l}</button>)}</div><span className="flex-1" />
          {ok('create') && <Button onClick={() => setForm({ date: todayStr() })}><Plus className="h-4 w-4" />Lập phiếu luân chuyển</Button>}</div>
        {!list.length ? <EmptyState icon={Truck} title="Chưa có phiếu luân chuyển" desc="Cán bộ kho bên giao lập phiếu, Chỉ huy trưởng duyệt, kho bên nhận xác nhận số thực nhận." />
          : <div className="overflow-x-auto"><table className="w-full"><thead className="bg-slate-50"><tr><th className="th">Số phiếu</th><th className="th">Ngày</th><th className="th">Từ / đến</th><th className="th">Vật tư</th><th className="th">Người lập</th><th className="th">Tình trạng</th></tr></thead><tbody className="divide-y divide-slate-100">{list.map((t) => { const out = t.from === pid; return (
            <tr key={t.id} className="cursor-pointer hover:bg-brand-50/40" onClick={() => setSp({ id: t.id })}><td className="td whitespace-nowrap font-semibold text-brand-700">{t.no}</td><td className="td whitespace-nowrap">{fmtDate(t.date)}</td>
              <td className="td"><span className="flex items-center gap-1.5">{out ? <ArrowUpFromLine className="h-4 w-4 text-blue-600" /> : <ArrowDownToLine className="h-4 w-4 text-emerald-600" />}{out ? `Đến ${t.b.name}` : `Từ ${t.a.name}`}</span></td>
              <td className="td text-sm">{t.lines.slice(0, 2).map((l) => `${l.name} ×${fmtNum(l.qty)}`).join('; ')}{t.lines.length > 2 && ` và ${t.lines.length - 2} loại khác`}</td><td className="td">{users[t.createdBy]?.displayName}</td>
              <td className="td"><Badge className={TR_COLOR[t.status]}>{trLabel(t.status)}</Badge>{shortOf(t).length > 0 && <Badge className="ml-1 bg-rose-100 text-rose-800">Nhận thiếu</Badge>}</td></tr>); })}</tbody></table></div>}
      </div>
      {open && <Detail project={project} t={open} st={st} onClose={() => setSp({})} onEdit={() => { setSp({}); setForm(open); }} />}
      {form && <Form project={project} init={form} rows={rows} st={st} cat={cat} onClose={() => setForm(null)} onSaved={(id) => { setForm(null); setSp({ id }); }} />}
    </div>
  );
}

function Detail({ project, t, st, onClose, onEdit }: { project: Project; t: Transfer; st: Record<string, number>; onClose: () => void; onEdit: () => void }) {
  const { profile, perms, users } = useAuth(), me = profile!.uid, pid = project.id, out = t.from === pid;
  const ok = (a: 'approve' | 'edit') => can(profile, project, perms, MOD, a);
  const [busy, setBusy] = useState(false), [got, setGot] = useState<string[] | null>(null), [note, setNote] = useState('');
  const editable = out && ([TR.draft, TR.wait, TR.back] as string[]).includes(t.status) && (t.createdBy === me || ok('edit')), over = t.lines.filter((l) => l.qty > (st[l.code] ?? 0) + 1e-9);
  const run = async (f: () => Promise<unknown>, msg: string) => { setBusy(true); try { await f(); toast(msg); return true; } catch (e) { toast(flowErr(e), 'err'); return false; } finally { setBusy(false); } };
  const step = (need: string, patch: Partial<Transfer>, action: string, msg: string, nt = '') => run(() => moveTransfer(t, pid, need, patch, hist(me, action, nt)), msg);
  const ask = (q: string, f: (s: string) => void) => { const s = prompt(q); if (s?.trim()) f(s.trim()); };
  const by = (nt = '') => ({ by: me, at: new Date().toISOString(), note: nt });
  const approve = () => { if (over.length && !confirm(`Tồn kho không đủ:\n${over.map((l) => `• ${l.name}: chuyển ${fmtNum(l.qty)}, tồn ${fmtNum(st[l.code] ?? 0)}`).join('\n')}\n\nVẫn duyệt?`)) return; step(TR.wait, { status: TR.go, appr: by(), outDate: todayStr() }, 'Duyệt', 'Đã duyệt. Tồn kho đã trừ, dự án nhận đã được báo.'); };
  async function receive() {
    const g = got!.map((x) => Number(x.replace(',', '.'))), i = g.findIndex((x, k) => !(x >= 0) || got![k].trim() === '' || x > t.lines[k].qty + 1e-9);
    if (i >= 0) return toast(`${t.lines[i].name}: số thực nhận phải từ 0 đến ${fmtNum(t.lines[i].qty)}`, 'err');
    if (g.some((x, k) => x < t.lines[k].qty - 1e-9) && note.trim().length < 5) return toast('Nhận thiếu: ghi rõ lý do (thiếu, hỏng, sai loại…)', 'err');
    if (await step(TR.go, { status: TR.done, got: g, inDate: todayStr(), recv: by(note.trim()) }, 'Xác nhận đã nhận', 'Đã nhận. Tồn kho dự án đã cộng.', note.trim())) setGot(null);
  }
  const nm = (u?: string) => users[u ?? '']?.displayName ?? '';
  const at = ({ [TR.draft]: 0, [TR.back]: 1, [TR.wait]: 1, [TR.go]: 2, [TR.off]: 2, [TR.done]: 3 } as Record<string, number>)[t.status];
  return (
    <Modal open wide onClose={onClose} title={<span className="flex items-center gap-2">{t.no} <Badge className={TR_COLOR[t.status]}>{trLabel(t.status)}</Badge></span>}
      footer={<>
        {out && (t.status === TR.draft || t.status === TR.back) && t.createdBy === me && <Button variant="danger" disabled={busy} onClick={async () => { if (confirm('Xóa phiếu này?') && (await run(() => deleteDoc(doc(trCol(pid), t.id)), 'Đã xóa'))) onClose(); }}><Trash2 className="h-4 w-4" />Xóa</Button>}
        {t.status === TR.go && out && ok('approve') && <Button variant="secondary" className="text-rose-600" disabled={busy} onClick={() => ask('Lý do hủy phiếu? Tồn kho bên giao sẽ được cộng lại.', (s) => step(TR.go, { status: TR.off, cancel: by(s) }, 'Hủy phiếu', 'Đã hủy phiếu', s))}><Ban className="h-4 w-4" />Hủy phiếu</Button>}
        <Button variant="secondary" onClick={() => printDoc(t.no, html(t, nm), FLOW_CSS)}><Printer className="h-4 w-4" />In phiếu</Button>
        {editable && <Button variant={t.status === TR.wait ? 'secondary' : undefined} onClick={onEdit}><Pencil className="h-4 w-4" />Sửa</Button>}
        {out && t.status === TR.wait && ok('approve') && <><Button variant="secondary" className="text-rose-600" disabled={busy} onClick={() => ask('Lý do trả lại', (s) => step(TR.wait, { status: TR.back, appr: by(s) }, 'Trả lại', 'Đã trả lại', s))}><Undo2 className="h-4 w-4" />Trả lại</Button><Button loading={busy} onClick={approve}><CheckCircle2 className="h-4 w-4" />Duyệt</Button></>}
        {!out && t.status === TR.go && ok('edit') && (got ? <><Button variant="secondary" onClick={() => setGot(null)}>Thôi</Button><Button loading={busy} onClick={receive}><PackageCheck className="h-4 w-4" />Xác nhận số thực nhận</Button></> : <Button onClick={() => setGot(t.lines.map((l) => String(l.qty)))}><PackageCheck className="h-4 w-4" />Nhận vật tư</Button>)}
      </>}>
      <div className="space-y-4 text-sm">
        <Steps at={at} stop={t.status === TR.back || t.status === TR.off} list={[['Kho bên giao lập phiếu', nm(t.createdBy)], ['Chỉ huy trưởng duyệt', t.appr ? `${nm(t.appr.by)}${t.outDate ? `, ${fmtDate(t.outDate)}` : ''}` : 'Chưa duyệt'], ['Kho bên nhận xác nhận', t.status === TR.off ? 'Phiếu đã hủy' : t.recv ? `${nm(t.recv.by)}, ${fmtDate(t.inDate)}` : 'Chưa nhận']]} />
        {t.status === TR.back && <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-800">Lý do trả lại: {t.appr?.note}</p>}{t.cancel && <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-800">Lý do hủy: {t.cancel.note}</p>}
        {out && t.status === TR.wait && ok('approve') && over.length > 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">Tồn kho không đủ: {over.map((l) => `${l.name} (tồn ${fmtNum(st[l.code] ?? 0)})`).join(', ')}</p>}
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 px-4 py-3"><div className="flex-1"><p className="label">Bên giao</p><p className="font-medium">{t.a.name}</p></div><ArrowRight className="h-5 w-5 text-slate-400" /><div className="flex-1"><p className="label">Bên nhận</p><p className="font-medium">{t.b.name}</p></div></div>
        <div className="grid gap-3 sm:grid-cols-3"><div><p className="label">Ngày lập</p>{fmtDate(t.date)}</div><div><p className="label">Lý do</p>{t.reason}</div><div><p className="label">Người, xe vận chuyển</p>{t.carrier || 'Chưa ghi'}</div></div>
        <div className="overflow-x-auto"><table className="w-full"><thead className="bg-slate-50"><tr><th className="th">Mã</th><th className="th">Vật tư</th><th className="th">ĐVT</th><th className="th text-right">Số chuyển</th>{(got || t.got) && <th className="th text-right">Thực nhận</th>}<th className="th">Ghi chú</th></tr></thead><tbody className="divide-y divide-slate-100">{t.lines.map((l, i) => <tr key={i}><td className="td font-medium">{l.code}</td><td className="td">{l.name} <span className="text-xs text-slate-500">{l.spec}</span></td><td className="td">{l.unit}</td><td className="td text-right font-semibold">{fmtNum(l.qty)}</td>
          {got ? <td className="td text-right"><input aria-label={`Thực nhận ${l.name}`} inputMode="decimal" className="input ml-auto !w-28 !py-1 text-right" value={got[i]} onChange={(e) => setGot(got.map((x, k) => (k === i ? e.target.value : x)))} /></td> : t.got && <td className={clsx('td text-right font-semibold', t.got[i] < l.qty && 'text-rose-700')}>{fmtNum(t.got[i])}</td>}<td className="td">{l.note}</td></tr>)}</tbody></table></div>
        {got && <div><label className="label" htmlFor="tr-n">Ghi chú khi nhận (bắt buộc nếu thiếu)</label><input id="tr-n" className="input" value={note} onChange={(e) => setNote(e.target.value)} /></div>}{t.recv?.note && <p><b>Ghi chú bên nhận:</b> {t.recv.note}</p>}
        {(t.status === TR.go || t.status === TR.done) && <div><p className="label">Bản cứng đã ký, lưu tại {project.name}</p>{ok('edit') || t.createdBy === me ? <FieldInput field={{ key: 'sign', label: 'Bản ký', type: 'files' }} value={t.sign ?? []} project={project} moduleKey={MOD} onChange={(v) => { updateDoc(doc(trCol(pid), t.id), { sign: v }).catch((e) => toast(flowErr(e), 'err')); }} /> : <FileList files={t.sign} />}</div>}
        <History list={t.history ?? []} />
      </div>
    </Modal>
  );
}

type LineIn = { text: string; code: string; qty: string; note: string };
function Form({ project, init, rows, st, cat, onClose, onSaved }: { project: Project; init: Partial<Transfer>; rows: Transfer[]; st: Record<string, number>; cat: CatItem[]; onClose: () => void; onSaved: (id: string) => void }) {
  const { profile } = useAuth(), me = profile!.uid, sites = useSites(project), item = (c: string) => cat.find((i) => i.code === c), label = (c: string) => { const i = item(c); return i ? `${i.code} — ${i.name}${i.spec ? ` (${i.spec})` : ''}` : c; };
  const [f, setF] = useState({ date: init.date ?? todayStr(), to: init.to ?? '', reason: init.reason ?? '', carrier: init.carrier ?? '' }), [busy, setBusy] = useState(false);
  const [ls, setLs] = useState<LineIn[]>(init.lines?.length ? init.lines.map((l) => ({ text: label(l.code), code: l.code, qty: String(l.qty), note: l.note })) : [{ text: '', code: '', qty: '', note: '' }]);
  const line = (i: number, p: Partial<LineIn>) => setLs(ls.map((l, k) => (k === i ? { ...l, ...p, ...(p.text !== undefined ? { code: p.text.split(' — ')[0].trim() } : {}) } : l)));
  const have = cat.filter((i) => (st[i.code] ?? 0) > 0), dests = [...sites, ...(init.b && !sites.some((s) => s.id === init.b!.id) ? [init.b] : [])];
  async function save(status: string) {
    if (!f.date || f.date > todayStr()) return toast('Ngày không hợp lệ', 'err'); const b = dests.find((s) => s.id === f.to); if (!b) return toast('Chọn dự án nhận', 'err'); if (f.reason.trim().length < 5) return toast('Ghi lý do luân chuyển', 'err');
    const lines: TrLine[] = [];
    for (const l of ls.filter((x) => x.text || x.qty)) { const it = item(l.code), q = Number(l.qty.replace(',', '.')); if (!it) return toast(`Không tìm thấy "${l.text}" trong danh mục vật tư`, 'err'); if (!(q > 0)) return toast(`Nhập số lượng cho ${it.name}`, 'err'); if (lines.some((x) => x.code === it.code)) return toast(`${it.name} bị ghi hai dòng, hãy gộp lại`, 'err'); lines.push({ code: it.code, name: it.name, spec: it.spec ?? '', unit: it.unit ?? '', qty: q, note: l.note.trim() }); }
    if (!lines.length) return toast('Thêm ít nhất một vật tư', 'err');
    const over = lines.filter((l) => l.qty > (st[l.code] ?? 0) + 1e-9); if (over.length && !confirm(`Vượt tồn kho:\n${over.map((l) => `• ${l.name}: tồn ${fmtNum(st[l.code] ?? 0)} ${l.unit}`).join('\n')}\n\nVẫn lưu?`)) return;
    setBusy(true);
    try {
      const d = { date: f.date, month: f.date.slice(0, 7), to: b.id, b, reason: f.reason.trim(), carrier: f.carrier.trim(), lines, status }, h = hist(me, status === TR.wait ? 'Gửi duyệt' : 'Lưu nháp'), msg = status === TR.wait ? 'Đã gửi Chỉ huy trưởng duyệt' : 'Đã lưu nháp';
      if (init.id) { await moveTransfer(init as Transfer, project.id, init.status!, d, h); toast(msg); onSaved(init.id); }
      else { const r = await addDoc(trCol(project.id), { ...d, no: nextFlowNo('LC', project.code, rows.filter((x) => x.from === project.id)), from: project.id, a: sideOf(project), projectId: project.id, createdBy: me, createdAt: h.at, updatedAt: h.at, history: [h], sign: [], seen: [] }); toast(msg); onSaved(r.id); }
    } catch (e) { toast(flowErr(e), 'err'); } finally { setBusy(false); }
  }
  return (
    <Modal open wide onClose={onClose} title={init.id ? `Sửa ${init.no}` : 'Lập phiếu luân chuyển vật tư'} footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button variant="secondary" disabled={busy} onClick={() => save(TR.draft)}>Lưu nháp</Button><Button loading={busy} onClick={() => save(TR.wait)}><Send className="h-4 w-4" />Gửi duyệt</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3"><div><p className="label">Bên giao</p><p className="rounded-lg bg-slate-100 px-3 py-2 text-sm">{project.name}</p></div><div><label className="label" htmlFor="tr-to">Dự án nhận *</label><select id="tr-to" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })}><option value="">— Chọn dự án —</option>{dests.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}</select></div><div><label className="label" htmlFor="tr-d">Ngày *</label><input id="tr-d" type="date" className="input" max={todayStr()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div></div>
        {!dests.length && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Chưa có danh sách dự án nhận. Giám đốc mở app một lần là danh sách tự có.</p>}
        <div className="grid gap-3 sm:grid-cols-2"><div><label className="label" htmlFor="tr-r">Lý do luân chuyển *</label><input id="tr-r" className="input" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder="VD: Dự án nhận thiếu ống, dự án giao còn dư" /></div><div><label className="label" htmlFor="tr-c">Người, xe vận chuyển</label><input id="tr-c" className="input" value={f.carrier} onChange={(e) => setF({ ...f, carrier: e.target.value })} /></div></div>
        <div><div className="mb-2 flex items-center"><p className="flex-1 text-sm font-semibold">Vật tư chuyển đi</p><Button size="sm" variant="secondary" onClick={() => setLs([...ls, { text: '', code: '', qty: '', note: '' }])}><Plus className="h-3.5 w-3.5" />Thêm dòng</Button></div>
          <datalist id="tr-items">{have.map((i) => <option key={i.code} value={label(i.code)} />)}</datalist>
          <div className="space-y-2">{ls.map((l, i) => { const it = item(l.code); return <div key={i} className="grid gap-2 sm:grid-cols-[2.2fr_120px_1fr_auto] sm:items-start"><div><input aria-label={`Vật tư ${i + 1}`} className="input" list="tr-items" placeholder="Gõ mã hoặc tên vật tư đang có trong kho" value={l.text} onChange={(e) => line(i, { text: e.target.value })} />{it && <p className={clsx('mt-0.5 text-xs', Number(l.qty) > (st[it.code] ?? 0) ? 'font-medium text-rose-700' : 'text-slate-500')}>Tồn kho: {fmtNum(st[it.code] ?? 0)} {it.unit}</p>}</div><input aria-label={`Số lượng ${i + 1}`} inputMode="decimal" className="input" placeholder={`SL ${it?.unit ?? ''}`} value={l.qty} onChange={(e) => line(i, { qty: e.target.value })} /><input aria-label={`Ghi chú ${i + 1}`} className="input" placeholder="Ghi chú" value={l.note} onChange={(e) => line(i, { note: e.target.value })} /><button aria-label="Bỏ dòng" className="px-2 py-2 text-slate-400 hover:text-rose-600" onClick={() => setLs(ls.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" /></button></div>; })}</div>
          {!have.length && <p className="mt-2 text-sm text-amber-700">Kho dự án chưa có vật tư tồn để chuyển.</p>}</div>
      </div>
    </Modal>
  );
}

function html(t: Transfer, nm: (u?: string) => string) {
  const [y, m, d] = t.date.split('-'), okd = t.status === TR.go || t.status === TR.done;
  return `<div class="fl"><div class="hd"><img src="${companyNow().logo}" alt="CEME"><div>Ngày ${d} tháng ${m} năm ${y}</div></div><h1>PHIẾU LUÂN CHUYỂN VẬT TƯ GIỮA CÁC DỰ ÁN</h1><p class="sub">Số: <b>${esc(t.no)}</b></p>
  <p>Bên giao: <b>${esc(t.a.name)}</b>${t.a.addr ? `, ${esc(t.a.addr)}` : ''}</p><p>Bên nhận: <b>${esc(t.b.name)}</b>${t.b.addr ? `, ${esc(t.b.addr)}` : ''}</p><p>Lý do luân chuyển: ${esc(t.reason)}</p><p>Người, phương tiện vận chuyển: ${esc(t.carrier || '........................................')}</p>
  <table><tr><th style="width:9mm">STT</th><th style="width:22mm">Mã VT</th><th>Tên vật tư, quy cách</th><th style="width:14mm">ĐVT</th><th style="width:19mm">SL chuyển</th><th style="width:19mm">SL thực nhận</th><th style="width:32mm">Ghi chú</th></tr>${t.lines.map((l, i) => `<tr><td class="c">${i + 1}</td><td>${esc(l.code)}</td><td>${esc(l.name)}${l.spec ? ` (${esc(l.spec)})` : ''}</td><td class="c">${esc(l.unit)}</td><td class="n">${fmtNum(l.qty)}</td><td class="n">${t.got ? fmtNum(t.got[i]) : ''}</td><td>${esc(l.note)}</td></tr>`).join('')}</table>
  ${t.status === TR.done ? `<p>Ngày nhận: ${fmtDate(t.inDate)}.${t.recv?.note ? ` Ghi chú bên nhận: ${esc(t.recv.note)}` : ' Bên nhận đã nhận đủ số lượng nêu trên.'}</p>` : ''}${t.status === TR.off ? '<p><b>PHIẾU ĐÃ HỦY</b></p>' : ''}<p>Phiếu lập thành 02 bản, mỗi dự án giữ 01 bản để lưu và đối chiếu tồn kho.</p>
  <div class="sg" style="grid-template-columns:repeat(5,1fr)">${[['Thủ kho giao', nm(t.createdBy)], ['CHT bên giao', okd ? nm(t.appr?.by) : ''], ['Người vận chuyển', ''], ['Thủ kho nhận', nm(t.recv?.by)], ['CHT bên nhận', '']].map(([l, v]) => `<div><b>${l}</b><i>(Ký, họ tên)</i><span>${esc(v)}</span></div>`).join('')}</div></div>`;
}

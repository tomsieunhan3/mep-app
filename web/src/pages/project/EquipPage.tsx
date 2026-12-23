/** CẤP PHÁT TRANG THIẾT BỊ: cán bộ đề xuất → CHT duyệt → Giám đốc duyệt, giao thư ký → thư ký bàn giao (biên bản) → người nhận xác nhận */
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { addDoc, deleteDoc, doc, updateDoc } from 'firebase/firestore';
import clsx from 'clsx';
import { CheckCircle2, HardHat, PackageCheck, Pencil, Plus, Printer, Send, Trash2, Undo2, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { can, isDirector } from '../../lib/permissions';
import { roleDef } from '../../config/roles';
import { EQ, EQ_COLOR, eqCol, firstStep, flowErr, hist, moveEquip, nextFlowNo, type EqLine, type Equip, type HandLine } from '../../lib/flows';
import { useQuery } from '../../lib/useAttendance';
import { fmtDate, fmtNum } from '../../lib/format';
import { todayStr } from '../../lib/schedule';
import { LEGAL_NAME, companyNow } from '../../lib/company';
import { esc } from '../../lib/print';
import { printDoc } from '../../lib/printDoc';
import type { Project } from '../../lib/types';
import { FieldInput, FileList } from '../../components/FieldInput';
import { FLOW_CSS, History, Steps } from '../../components/FlowUi';
import { Badge, Button, EmptyState, Modal, Spinner, toast } from '../../components/ui';

const MOD = 'equip', AT: Record<string, number> = { [EQ.draft]: 0, [EQ.back]: 0, [EQ.cht]: 1, [EQ.dir]: 2, [EQ.work]: 3, [EQ.give]: 4, [EQ.done]: 5 };
const OPEN: string[] = [EQ.draft, EQ.cht, EQ.dir, EQ.work, EQ.give, EQ.back];
const HINT = ['Laptop', 'Máy tính bảng', 'Bộ đàm', 'Máy in', 'Máy đo khoảng cách laser', 'Máy cân bằng laser', 'Đồng hồ vạn năng', 'Ampe kìm', 'Mũ bảo hộ', 'Giày bảo hộ', 'Áo phản quang', 'Dây an toàn', 'Đồng phục'];
const num = (s: string) => Number(String(s).replace(',', '.'));

export default function EquipPage({ project }: { project: Project }) {
  const { profile, perms, users } = useAuth(), me = profile!.uid, rows = useQuery<Equip>(() => eqCol(project.id), [project.id]);
  const [sp, setSp] = useSearchParams(), [form, setForm] = useState<Partial<Equip> | null>(null), [v, setV] = useState('open');
  if (!rows) return <Spinner />;
  const vis = rows.filter((r) => r.status !== EQ.draft || r.createdBy === me), pick: Record<string, (r: Equip) => boolean> = { open: (r) => OPEN.includes(r.status), mine: (r) => r.createdBy === me || r.recv === me, done: (r) => !OPEN.includes(r.status), all: () => true };
  const list = vis.filter(pick[v]).sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no)), open = vis.find((r) => r.id === sp.get('id'));
  return (
    <div className="card">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3"><div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">{([['open', 'Đang xử lý'], ['mine', 'Của tôi'], ['done', 'Đã xong'], ['all', 'Tất cả']] as const).map(([k, l]) => <button key={k} onClick={() => setV(k)} className={clsx('rounded-lg px-3 py-1.5 text-sm', v === k ? 'bg-white font-medium text-brand-700 shadow-sm' : 'text-slate-600')}>{l} ({vis.filter(pick[k]).length})</button>)}</div><span className="flex-1" />
        {can(profile, project, perms, MOD, 'create') && <Button onClick={() => setForm({ date: todayStr(), recv: project.members?.[me] ? me : '' })}><Plus className="h-4 w-4" />Đề xuất trang thiết bị</Button>}</div>
      {!list.length ? <EmptyState icon={HardHat} title="Không có đề xuất nào" desc="Đề xuất laptop, dụng cụ đo, bảo hộ… cho cán bộ. Chỉ huy trưởng và Giám đốc duyệt, thư ký cấp phát và lập biên bản bàn giao." />
        : <div className="overflow-x-auto"><table className="w-full"><thead className="bg-slate-50"><tr><th className="th">Số</th><th className="th">Ngày</th><th className="th">Trang thiết bị</th><th className="th">Người đề xuất</th><th className="th">Người nhận</th><th className="th">Cần trước</th><th className="th">Tình trạng</th></tr></thead><tbody className="divide-y divide-slate-100">{list.map((r) => { const late = OPEN.includes(r.status) && r.need && r.need < todayStr(); return (
          <tr key={r.id} className="cursor-pointer hover:bg-brand-50/40" onClick={() => setSp({ id: r.id })}><td className="td whitespace-nowrap font-semibold text-brand-700">{r.no}</td><td className="td whitespace-nowrap">{fmtDate(r.date)}</td><td className="td">{r.lines.slice(0, 2).map((l) => `${l.name} ×${fmtNum(l.ok)}`).join('; ')}{r.lines.length > 2 && ` và ${r.lines.length - 2} loại khác`}</td><td className="td">{users[r.createdBy]?.displayName}</td><td className="td">{users[r.recv]?.displayName}</td><td className={clsx('td whitespace-nowrap', late && 'font-medium text-rose-700')}>{fmtDate(r.need)}</td><td className="td"><Badge className={EQ_COLOR[r.status]}>{r.status}</Badge></td></tr>); })}</tbody></table></div>}
      {open && <Detail key={open.id + open.status} project={project} r={open} onClose={() => setSp({})} onEdit={() => { setSp({}); setForm(open); }} />}
      {form && <Form project={project} init={form} rows={rows} onClose={() => setForm(null)} onSaved={(id) => { setForm(null); setSp({ id }); }} />}
    </div>
  );
}

function Detail({ project, r, onClose, onEdit }: { project: Project; r: Equip; onClose: () => void; onEdit: () => void }) {
  const { profile, perms, users } = useAuth(), me = profile!.uid, dir = isDirector(profile), nm = (u?: string) => users[u ?? '']?.displayName ?? '';
  const asCht = r.status === EQ.cht && can(profile, project, perms, MOD, 'approve'), asDir = r.status === EQ.dir && dir, deciding = asCht || asDir;
  const asSec = r.status === EQ.work && (r.sec === me || dir), asRecv = r.status === EQ.give && r.hand?.by !== me && (r.recv === me || can(profile, project, perms, MOD, 'approve') && (dir || project.members?.[me] === 'cht'));
  const mem = Object.entries(project.members ?? {}), secs = [...mem.filter(([, x]) => x === 'tk'), ...mem.filter(([, x]) => x !== 'tk')];
  const [okq, setOkq] = useState(r.lines.map((l) => String(l.ok))), [sec, setSec] = useState(r.sec ?? mem.find(([, x]) => x === 'tk')?.[0] ?? ''), [busy, setBusy] = useState(false), [hand, setHand] = useState(false);
  const run = async (f: () => Promise<unknown>, msg: string) => { setBusy(true); try { await f(); toast(msg); return true; } catch (e) { toast(flowErr(e), 'err'); return false; } finally { setBusy(false); } };
  const step = (patch: Partial<Equip>, action: string, msg: string, note = '') => run(() => moveEquip(project, r, r.status, patch, hist(me, action, note)), msg), by = (note = '') => ({ by: me, at: new Date().toISOString(), note });
  const ask = (q: string, f: (s: string) => void) => { const s = prompt(q); if (s?.trim()) f(s.trim()); };
  function approve() {
    const q = okq.map(num), i = q.findIndex((x, k) => !(x >= 0) || okq[k].trim() === '' || x > r.lines[k].qty); if (i >= 0) return toast(`${r.lines[i].name}: số duyệt phải từ 0 đến ${fmtNum(r.lines[i].qty)}`, 'err'); if (!q.some((x) => x > 0)) return toast('Không duyệt loại nào thì bấm Từ chối', 'err');
    const lines = r.lines.map((l, k) => ({ ...l, ok: q[k] }));
    if (asCht) return step({ status: EQ.dir, cht: by(), lines }, 'Chỉ huy trưởng duyệt', 'Đã duyệt, chuyển Giám đốc dự án');
    if (!sec) return toast('Chọn người thực hiện', 'err'); step({ status: EQ.work, dir: by(), sec, lines }, `Giám đốc duyệt, giao ${nm(sec)} thực hiện`, `Đã duyệt và giao ${nm(sec)}`);
  }
  const refuse = (status: string, action: string, q: string) => ask(q, (s) => step({ status, ...(asCht ? { cht: by(s) } : { dir: by(s) }) }, action, action === 'Trả lại' ? 'Đã trả lại' : 'Đã từ chối', s));
  const last = r.history?.[r.history.length - 1], refusedAt = r.dir ? 2 : 1, showOk = deciding || r.lines.some((l) => l.ok !== l.qty);
  return (
    <Modal open wide onClose={onClose} title={<span className="flex items-center gap-2">{r.no} <Badge className={EQ_COLOR[r.status]}>{r.status}</Badge></span>}
      footer={<>
        {r.status === EQ.draft && r.createdBy === me && <Button variant="danger" disabled={busy} onClick={async () => { if (confirm('Xóa đề xuất này?') && (await run(() => deleteDoc(doc(eqCol(project.id), r.id)), 'Đã xóa'))) onClose(); }}><Trash2 className="h-4 w-4" />Xóa</Button>}
        <Button variant="secondary" onClick={() => printDoc(r.no, reqHtml(r, project, nm), FLOW_CSS)}><Printer className="h-4 w-4" />In đề xuất</Button>{r.hand && <Button variant="secondary" onClick={() => printDoc(`Biên bản bàn giao ${r.no}`, handHtml(r, project, nm, (u) => roleDef(project.members?.[u])?.label ?? users[u]?.title ?? ''), FLOW_CSS)}><Printer className="h-4 w-4" />In biên bản bàn giao</Button>}
        {(r.status === EQ.draft || r.status === EQ.back) && r.createdBy === me && <Button onClick={onEdit}><Pencil className="h-4 w-4" />{r.status === EQ.back ? 'Sửa và gửi lại' : 'Sửa, gửi duyệt'}</Button>}
        {deciding && <><Button variant="secondary" className="text-rose-600" disabled={busy} onClick={() => refuse(EQ.no, 'Từ chối', 'Lý do từ chối')}><X className="h-4 w-4" />Từ chối</Button><Button variant="secondary" disabled={busy} onClick={() => refuse(EQ.back, 'Trả lại', 'Cần sửa gì?')}><Undo2 className="h-4 w-4" />Trả lại</Button><Button loading={busy} onClick={approve}><CheckCircle2 className="h-4 w-4" />{asCht ? 'Duyệt, trình Giám đốc' : 'Duyệt và giao thực hiện'}</Button></>}
        {asSec && !hand && <Button onClick={() => setHand(true)}><PackageCheck className="h-4 w-4" />Lập biên bản bàn giao</Button>}
        {asRecv && <><Button variant="secondary" className="text-rose-600" disabled={busy} onClick={() => ask('Chưa đủ hoặc chưa đúng ở điểm nào?', (s) => step({ status: EQ.work, done: by(s) }, 'Báo chưa đạt', 'Đã báo lại thư ký', s))}><Undo2 className="h-4 w-4" />Chưa đúng</Button><Button loading={busy} onClick={() => step({ status: EQ.done, done: by() }, 'Xác nhận đã nhận', 'Đã xác nhận, hoàn tất quy trình')}><CheckCircle2 className="h-4 w-4" />Xác nhận đã nhận đủ</Button></>}
      </>}>
      <div className="space-y-4 text-sm">
        <Steps at={r.status === EQ.no ? refusedAt : AT[r.status]} stop={r.status === EQ.no || r.status === EQ.back} list={[['Đề xuất', nm(r.createdBy)], ['Chỉ huy trưởng duyệt', r.cht ? nm(r.cht.by) : r.dir || r.status === EQ.dir ? 'Gửi thẳng Giám đốc' : ''], ['Giám đốc duyệt', nm(r.dir?.by)], ['Thư ký cấp phát', nm(r.sec)], ['Người nhận xác nhận', nm(r.recv)]]} />
        {(r.status === EQ.back || r.status === EQ.no) && last?.note && <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-800">{r.status === EQ.back ? 'Cần sửa' : 'Lý do từ chối'}: {last.note}</p>}{r.status === EQ.work && r.done?.note && <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-800">Người nhận báo chưa đạt: {r.done.note}</p>}
        <div className="grid gap-3 sm:grid-cols-3"><Info l="Ngày đề xuất">{fmtDate(r.date)}</Info><Info l="Cần trước ngày">{fmtDate(r.need)}</Info><Info l="Người nhận bàn giao">{nm(r.recv)}</Info><div className="sm:col-span-3"><Info l="Lý do, mục đích sử dụng">{r.reason}</Info></div></div>
        <div className="overflow-x-auto"><table className="w-full"><thead className="bg-slate-50"><tr><th className="th">Trang thiết bị</th><th className="th">ĐVT</th><th className="th text-right">Đề xuất</th>{showOk && <th className="th text-right">Duyệt</th>}<th className="th">Người sử dụng</th><th className="th">Ghi chú</th></tr></thead><tbody className="divide-y divide-slate-100">{r.lines.map((l, i) => <tr key={i}><td className="td font-medium">{l.name} <span className="text-xs font-normal text-slate-500">{l.spec}</span></td><td className="td">{l.unit}</td><td className="td text-right">{fmtNum(l.qty)}</td>{showOk && <td className="td text-right font-semibold">{deciding ? <input aria-label={`Số duyệt ${l.name}`} inputMode="decimal" className="input ml-auto !w-20 !py-1 text-right" value={okq[i]} onChange={(e) => setOkq(okq.map((x, k) => (k === i ? e.target.value : x)))} /> : fmtNum(l.ok)}</td>}<td className="td">{nm(l.who) || 'Dùng chung'}</td><td className="td">{l.note}</td></tr>)}</tbody></table></div>
        {(asDir || (dir && r.status === EQ.work)) && <div className="rounded-xl border border-slate-200 bg-slate-50 p-4"><label className="label" htmlFor="eq-s">Giao thực hiện cho</label><div className="flex gap-2"><select id="eq-s" className="input" value={sec} onChange={(e) => setSec(e.target.value)}><option value="">— Chọn người —</option>{secs.map(([u, x]) => <option key={u} value={u}>{nm(u)} ({roleDef(x)?.label ?? x})</option>)}</select>{r.status === EQ.work && sec && sec !== r.sec && <Button disabled={busy} onClick={() => step({ sec }, `Giao lại cho ${nm(sec)}`, `Đã giao ${nm(sec)}`)}>Giao lại</Button>}</div>{!mem.some(([, x]) => x === 'tk') && <p className="mt-1 text-xs text-amber-800">Dự án chưa có thư ký. Phân công ở Sơ đồ tổ chức, hoặc chọn người khác trong dự án.</p>}</div>}
        {hand && asSec && <HandForm r={r} place={project.location ?? project.name} busy={busy} onCancel={() => setHand(false)} onSave={(h) => step({ status: EQ.give, hand: { ...by(h.note), date: h.date, place: h.place, lines: h.lines } }, 'Bàn giao', 'Đã lập biên bản, chờ người nhận xác nhận', h.note)} />}
        {r.hand && !hand && <div className="rounded-xl border border-slate-200 p-4"><p className="mb-2 font-semibold">Biên bản bàn giao ngày {fmtDate(r.hand.date)}</p><p className="mb-2 text-slate-600">{nm(r.hand.by)} giao cho {nm(r.recv)} tại {r.hand.place}</p><ul className="divide-y divide-slate-100">{r.hand.lines.map((l, i) => <li key={i} className="flex flex-wrap gap-x-3 py-1.5"><span className="flex-1 font-medium">{l.name} {l.spec}</span><span>{fmtNum(l.qty)} {l.unit}</span>{l.serial && <span className="text-slate-600">Số máy {l.serial}</span>}<span className="text-slate-600">{l.state}</span></li>)}</ul>{r.hand.note && <p className="mt-2">Ghi chú: {r.hand.note}</p>}
          {r.status === EQ.done && <p className="mt-2 flex items-center gap-1.5 text-emerald-800"><CheckCircle2 className="h-4 w-4" />{nm(r.done?.by)} đã xác nhận nhận đủ</p>}
          <div className="mt-3"><p className="label">Biên bản đã ký (bản quét)</p>{[r.createdBy, r.recv, r.sec].includes(me) || dir ? <FieldInput field={{ key: 'sign', label: 'Biên bản', type: 'files' }} value={r.sign ?? []} project={project} moduleKey={MOD} onChange={(v) => { updateDoc(doc(eqCol(project.id), r.id), { sign: v }).catch((e) => toast(flowErr(e), 'err')); }} /> : <FileList files={r.sign} />}</div></div>}
        <History list={r.history ?? []} />
      </div>
    </Modal>
  );
}
const Info = ({ l, children }: { l: string; children: ReactNode }) => <div><p className="label">{l}</p><p className="whitespace-pre-wrap">{children || 'Không ghi'}</p></div>;

function HandForm({ r, place, busy, onCancel, onSave }: { r: Equip; place: string; busy: boolean; onCancel: () => void; onSave: (h: { date: string; place: string; note: string; lines: HandLine[] }) => void }) {
  const src = r.lines.filter((l) => l.ok > 0), [f, setF] = useState({ date: todayStr(), place, note: '' }), [ls, setLs] = useState(src.map((l) => ({ name: l.name, spec: l.spec, unit: l.unit, qty: String(l.ok), serial: '', state: 'Mới' })));
  const line = (i: number, p: Partial<(typeof ls)[0]>) => setLs(ls.map((l, k) => (k === i ? { ...l, ...p } : l)));
  function save() {
    const lines = ls.map((l) => ({ ...l, qty: num(l.qty), serial: l.serial.trim(), spec: l.spec.trim() })); if (!f.date || f.date > todayStr()) return toast('Ngày bàn giao không hợp lệ', 'err'); if (lines.some((l) => !(l.qty >= 0))) return toast('Nhập số lượng bàn giao', 'err'); if (!lines.some((l) => l.qty > 0)) return toast('Chưa có thiết bị nào được bàn giao', 'err');
    if (lines.some((l, i) => l.qty !== src[i].ok) && f.note.trim().length < 5) return toast('Số bàn giao khác số được duyệt: ghi rõ lý do ở Ghi chú', 'err'); onSave({ ...f, note: f.note.trim(), lines: lines.filter((l) => l.qty > 0) });
  }
  return (
    <div className="space-y-3 rounded-xl border border-brand-200 bg-brand-50/40 p-4"><p className="font-semibold">Biên bản bàn giao</p>
      <div className="grid gap-3 sm:grid-cols-[170px_1fr]"><div><label className="label" htmlFor="ha-d">Ngày bàn giao</label><input id="ha-d" type="date" className="input" max={todayStr()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div><div><label className="label" htmlFor="ha-p">Địa điểm</label><input id="ha-p" className="input" value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} /></div></div>
      <div className="space-y-2">{ls.map((l, i) => <div key={i} className="grid gap-2 sm:grid-cols-[1.3fr_1.3fr_80px_1.2fr_130px]"><p className="self-center font-medium">{l.name}</p><input aria-label={`Quy cách ${l.name}`} className="input" placeholder="Nhãn hiệu, quy cách" value={l.spec} onChange={(e) => line(i, { spec: e.target.value })} /><input aria-label={`SL giao ${l.name}`} inputMode="decimal" className="input text-right" value={l.qty} onChange={(e) => line(i, { qty: e.target.value })} /><input aria-label={`Số máy ${l.name}`} className="input" placeholder="Số máy (serial)" value={l.serial} onChange={(e) => line(i, { serial: e.target.value })} /><select aria-label={`Tình trạng ${l.name}`} className="input" value={l.state} onChange={(e) => line(i, { state: e.target.value })}>{['Mới', 'Đã dùng, tốt', 'Cần sửa'].map((x) => <option key={x}>{x}</option>)}</select></div>)}</div>
      <div><label className="label" htmlFor="ha-n">Ghi chú, phụ kiện kèm theo</label><input id="ha-n" className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
      <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onCancel}>Thôi</Button><Button loading={busy} onClick={save}>Bàn giao, gửi xác nhận</Button></div></div>
  );
}

type LineIn = { name: string; spec: string; unit: string; qty: string; who: string; note: string };
const blank = (): LineIn => ({ name: '', spec: '', unit: 'Cái', qty: '1', who: '', note: '' });
function Form({ project, init, rows, onClose, onSaved }: { project: Project; init: Partial<Equip>; rows: Equip[]; onClose: () => void; onSaved: (id: string) => void }) {
  const { profile, users } = useAuth(), me = profile!.uid, [busy, setBusy] = useState(false), to = firstStep(project, me, isDirector(profile)), mem = Object.entries(project.members ?? {});
  const [f, setF] = useState({ need: init.need ?? '', reason: init.reason ?? '', recv: init.recv ?? '' }), [ls, setLs] = useState<LineIn[]>(init.lines?.map((l) => ({ ...l, qty: String(l.qty) })) ?? [blank()]), line = (i: number, p: Partial<LineIn>) => setLs(ls.map((l, k) => (k === i ? { ...l, ...p } : l)));
  const people = <>{mem.map(([u, x]) => <option key={u} value={u}>{users[u]?.displayName ?? u} ({roleDef(x)?.short ?? x})</option>)}</>;
  async function save(status: string) {
    const lines: EqLine[] = ls.filter((l) => l.name.trim()).map((l) => ({ name: l.name.trim(), spec: l.spec.trim(), unit: l.unit.trim(), qty: num(l.qty), ok: num(l.qty), who: l.who, note: l.note.trim() }));
    if (!lines.length) return toast('Thêm ít nhất một trang thiết bị', 'err'); const bad = lines.find((l) => !(l.qty > 0)); if (bad) return toast(`Nhập số lượng cho ${bad.name}`, 'err'); if (!f.recv) return toast('Chọn người nhận bàn giao', 'err');
    if (status !== EQ.draft && f.reason.trim().length < 5) return toast('Ghi lý do, mục đích sử dụng', 'err'); if (status !== EQ.draft && !f.need) return toast('Chọn ngày cần có', 'err');
    setBusy(true);
    try {
      const d = { need: f.need, reason: f.reason.trim(), recv: f.recv, lines, status }, h = hist(me, status === EQ.draft ? 'Lưu nháp' : 'Gửi duyệt'), msg = status === EQ.draft ? 'Đã lưu nháp' : status === EQ.dir ? 'Đã trình Giám đốc dự án' : 'Đã gửi Chỉ huy trưởng duyệt';
      if (init.id) { await moveEquip(project, init as Equip, init.status!, d, h); toast(msg); onSaved(init.id); }
      else { const dt = todayStr(), r = await addDoc(eqCol(project.id), { ...d, no: nextFlowNo('TB', project.code, rows), date: dt, month: dt.slice(0, 7), projectId: project.id, createdBy: me, createdAt: h.at, updatedAt: h.at, history: [h], sign: [], seen: [] }); toast(msg); onSaved(r.id); }
    } catch (e) { toast(flowErr(e), 'err'); } finally { setBusy(false); }
  }
  return (
    <Modal open wide onClose={onClose} title={init.id ? `Sửa ${init.no}` : 'Đề xuất cấp phát trang thiết bị'} footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button variant="secondary" disabled={busy} onClick={() => save(EQ.draft)}>Lưu nháp</Button><Button loading={busy} onClick={() => save(to)}><Send className="h-4 w-4" />{to === EQ.dir ? 'Trình Giám đốc' : 'Gửi Chỉ huy trưởng'}</Button></>}>
      <div className="space-y-4">
        <div><div className="mb-2 flex items-center"><p className="flex-1 text-sm font-semibold">Trang thiết bị cần cấp</p><Button size="sm" variant="secondary" onClick={() => setLs([...ls, blank()])}><Plus className="h-3.5 w-3.5" />Thêm dòng</Button></div><datalist id="eq-h">{HINT.map((x) => <option key={x} value={x} />)}</datalist>
          <div className="space-y-3">{ls.map((l, i) => <div key={i} className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-[1.6fr_1.6fr_80px_80px_auto]"><input aria-label={`Tên ${i + 1}`} className="input" list="eq-h" placeholder="Tên thiết bị" value={l.name} onChange={(e) => line(i, { name: e.target.value })} /><input aria-label={`Quy cách ${i + 1}`} className="input" placeholder="Quy cách, cấu hình, cỡ" value={l.spec} onChange={(e) => line(i, { spec: e.target.value })} /><input aria-label={`ĐVT ${i + 1}`} className="input" value={l.unit} onChange={(e) => line(i, { unit: e.target.value })} /><input aria-label={`SL ${i + 1}`} inputMode="decimal" className="input text-right" value={l.qty} onChange={(e) => line(i, { qty: e.target.value })} /><button aria-label="Bỏ dòng" className="px-2 text-slate-400 hover:text-rose-600" onClick={() => setLs(ls.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" /></button>
            <select aria-label={`Người dùng ${i + 1}`} className="input" value={l.who} onChange={(e) => line(i, { who: e.target.value })}><option value="">Dùng chung</option>{people}</select><input aria-label={`Ghi chú ${i + 1}`} className="input sm:col-span-3" placeholder="Ghi chú" value={l.note} onChange={(e) => line(i, { note: e.target.value })} /></div>)}</div></div>
        <div><label className="label" htmlFor="eq-r">Lý do, mục đích sử dụng *</label><textarea id="eq-r" className="input min-h-[64px]" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></div>
        <div className="grid gap-3 sm:grid-cols-2"><div><label className="label" htmlFor="eq-n">Cần trước ngày *</label><input id="eq-n" type="date" className="input" value={f.need} onChange={(e) => setF({ ...f, need: e.target.value })} /></div><div><label className="label" htmlFor="eq-v">Người nhận bàn giao *</label><select id="eq-v" className="input" value={f.recv} onChange={(e) => setF({ ...f, recv: e.target.value })}><option value="">— Chọn —</option>{people}</select><p className="mt-1 text-xs text-slate-500">Người này kiểm tra, ký biên bản và xác nhận trên app.</p></div></div>
      </div>
    </Modal>
  );
}

// ---------------- in ----------------
const top = (date: string, title: string, sub: string) => { const [y, m, d] = date.split('-'); return `<div class="fl"><div class="hd"><img src="${companyNow().logo}" alt="CEME"><div>Ngày ${d} tháng ${m} năm ${y}</div></div><h1>${title}</h1><p class="sub">${sub}</p>`; };
const signs = (xs: [string, string][]) => `<div class="sg" style="grid-template-columns:repeat(${xs.length},1fr)">${xs.map(([l, v]) => `<div><b>${l}</b><i>(Ký, ghi rõ họ tên)</i><span>${esc(v)}</span></div>`).join('')}</div>`;
function reqHtml(r: Equip, p: Project, nm: (u?: string) => string) {
  const passed = AT[r.status] ?? 0;
  return `${top(r.date, 'PHIẾU ĐỀ XUẤT CẤP PHÁT TRANG THIẾT BỊ', `Số: <b>${esc(r.no)}</b>`)}<p>Dự án: <b>${esc(p.name)}</b></p><p>Người đề xuất: ${esc(nm(r.createdBy))}</p><p>Lý do, mục đích sử dụng: ${esc(r.reason)}</p><p>Cần trước ngày: ${fmtDate(r.need) || ''}. Người nhận bàn giao: ${esc(nm(r.recv))}</p>
  <table><tr><th style="width:9mm">STT</th><th>Trang thiết bị, quy cách</th><th style="width:14mm">ĐVT</th><th style="width:17mm">SL đề xuất</th><th style="width:17mm">SL duyệt</th><th style="width:36mm">Người sử dụng</th><th style="width:30mm">Ghi chú</th></tr>${r.lines.map((l, i) => `<tr><td class="c">${i + 1}</td><td>${esc(l.name)}${l.spec ? ` (${esc(l.spec)})` : ''}</td><td class="c">${esc(l.unit)}</td><td class="n">${fmtNum(l.qty)}</td><td class="n">${passed >= 3 ? fmtNum(l.ok) : ''}</td><td>${esc(nm(l.who) || 'Dùng chung')}</td><td>${esc(l.note)}</td></tr>`).join('')}</table>
  ${signs([['Người đề xuất', nm(r.createdBy)], ['Chỉ huy trưởng', passed >= 2 ? nm(r.cht?.by) : ''], ['Giám đốc dự án', passed >= 3 ? nm(r.dir?.by) : '']])}</div>`;
}
function handHtml(r: Equip, p: Project, nm: (u?: string) => string, job: (u: string) => string) {
  const h = r.hand!;
  return `${top(h.date, 'BIÊN BẢN BÀN GIAO TRANG THIẾT BỊ', `Theo đề xuất số <b>${esc(r.no)}</b> ngày ${fmtDate(r.date)}`)}<p>Đơn vị: ${esc(LEGAL_NAME)}</p><p>Dự án: <b>${esc(p.name)}</b></p><p>Địa điểm bàn giao: ${esc(h.place)}</p><p>Bên giao: <b>${esc(nm(h.by))}</b>${job(h.by) ? `, ${esc(job(h.by))}` : ''}</p><p>Bên nhận: <b>${esc(nm(r.recv))}</b>${job(r.recv) ? `, ${esc(job(r.recv))}` : ''}</p>
  <table><tr><th style="width:9mm">STT</th><th>Trang thiết bị, quy cách</th><th style="width:14mm">ĐVT</th><th style="width:17mm">Số lượng</th><th style="width:40mm">Số máy (serial)</th><th style="width:30mm">Tình trạng</th></tr>${h.lines.map((l, i) => `<tr><td class="c">${i + 1}</td><td>${esc(l.name)}${l.spec ? ` (${esc(l.spec)})` : ''}</td><td class="c">${esc(l.unit)}</td><td class="n">${fmtNum(l.qty)}</td><td>${esc(l.serial)}</td><td class="c">${esc(l.state)}</td></tr>`).join('')}</table>
  ${h.note ? `<p>Ghi chú: ${esc(h.note)}</p>` : ''}<p>Hai bên đã kiểm tra số lượng, tình trạng trang thiết bị nêu trên. Bên nhận có trách nhiệm bảo quản, sử dụng đúng mục đích và bàn giao lại khi chuyển công tác hoặc khi công ty yêu cầu.</p><p>Biên bản lập thành 02 bản, mỗi bên giữ 01 bản.</p>
  ${signs([['Bên giao', nm(h.by)], ['Bên nhận', nm(r.recv)], ['Chỉ huy trưởng', r.cht ? nm(r.cht.by) : '']])}</div>`;
}

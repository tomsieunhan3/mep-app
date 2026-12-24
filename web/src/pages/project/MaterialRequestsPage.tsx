/**
 * ĐỀ XUẤT VẬT TƯ – theo mẫu & quy trình app Kho công trường
 * Tổ đội đề xuất (Zalo) → CBKT lập đề xuất → CHT duyệt → Gửi phòng vật tư → Vật tư về → Bàn giao tổ đội
 */
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import clsx from 'clsx';
import { ArrowLeft, Download, FileSpreadsheet, Pencil, Plus, Printer, Search, Trash2, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../lib/firebase';
import { itemsCol, useGlobal, useItems } from '../../lib/hooks';
import { useWhDocs } from '../../lib/flows';
import { can } from '../../lib/permissions';
import { companyNow } from '../../lib/company';
import { fmtNum } from '../../lib/format';
import { dmy, needTxt, openPrint, reqHtml, type ReqLine } from '../../lib/print';
import { exportReqExcel, readReqExcel } from '../../lib/excel';
import { stock, type CatItem, type Team, type WhDoc } from '../../lib/warehouse';
import { todayStr } from '../../lib/schedule';
import type { FileRef, ItemRecord, Project } from '../../lib/types';
import { FieldInput } from '../../components/FieldInput';
import { Badge, Button, EmptyState, Spinner, toast } from '../../components/ui';

const MOD = 'materialRequests';
export const HM_GROUPS = ['PCCC', 'TAHK', 'ĐIỆN', 'ĐHKK', 'CTN'];

export type Req = ItemRecord & {
  no: string; grp: string; desc?: string; team?: string; need?: string; date: string; by?: string; hm?: string; loc?: string;
  lines: ReqLine[]; status: 'Mới lập' | 'Chờ duyệt' | 'Đã gửi' | 'Đã hủy'; rej?: { by: string; at: string; why: string } | null;
  subBy?: string; subAt?: string; appBy?: string; appAt?: string; sentDate?: string; signFiles?: FileRef[];
};

/** Đề xuất kiểu cũ (1 dòng vật tư, tạo trước bản này) → dạng mới */
function normalize(r: ItemRecord): Req {
  if (Array.isArray(r.lines)) return r as Req;
  const st = r.status === 'Đã duyệt' || r.status === 'Đã cấp' ? 'Đã gửi' : r.status === 'Chờ duyệt' ? 'Chờ duyệt' : 'Mới lập';
  return {
    ...r, no: r.no ?? `ĐX-${r.id.slice(0, 5)}`, grp: '', date: r.createdAt?.toDate?.().toISOString().slice(0, 10) ?? todayStr(), need: r.neededDate ?? '',
    hm: r.area ?? '', lines: [{ code: '', name: r.material ?? '', spec: r.spec ?? '', unit: r.unit ?? '', qty: r.qty ?? 0, appr: r.qty ?? 0, loc: r.area ?? '', note: r.note ?? '' }],
    status: st as Req['status'], rej: r.status === 'Từ chối' ? { by: '', at: '', why: r.rejectReason ?? '' } : null,
  } as Req;
}

export function reqProg(r: Req, docs: WhDoc[]) {
  const o: Record<string, { recv: number; iss: number }> = {};
  r.lines.forEach((l) => (o[l.code] = { recv: 0, iss: 0 }));
  docs.forEach((d) => {
    if (d.req !== r.no) return;
    d.lines.forEach((l) => { const x = o[l.code]; if (!x) return; if (d.type === 'Nhập') x.recv += +l.qty || 0; else if (d.type === 'Xuất') x.iss += +l.qty || 0; });
  });
  return o;
}
export function reqPct(r: Req, docs: WhDoc[], k: 'recv' | 'iss') {
  const p = reqProg(r, docs); let a = 0, b = 0;
  r.lines.forEach((l) => { const q = +(l.appr ?? 0) || 0; a += q; b += Math.min(p[l.code]?.[k] ?? 0, q); });
  return a ? Math.round((b / a) * 100) : 0;
}
export function reqState(r: Req, docs: WhDoc[]) {
  if (r.status === 'Đã hủy') return 'Đã hủy';
  if (r.status === 'Chờ duyệt') return 'Chờ CHT duyệt';
  if (r.status !== 'Đã gửi') return r.rej ? 'Bị trả lại' : 'Mới lập';
  const rc = reqPct(r, docs, 'recv'), is = reqPct(r, docs, 'iss');
  if (is >= 100) return 'Đã bàn giao đủ';
  if (is > 0) return 'Đang bàn giao';
  if (rc >= 100) return 'Đã nhập đủ';
  if (r.need && r.need < todayStr()) return rc > 0 ? 'Nhập thiếu – trễ hẹn' : 'Trễ hẹn';
  return rc > 0 ? 'Đang nhập về' : 'Chờ phòng VT cấp';
}
const RC: Record<string, string> = {
  'Mới lập': 'bg-slate-100 text-slate-700', 'Bị trả lại': 'bg-rose-100 text-rose-700', 'Chờ CHT duyệt': 'bg-amber-100 text-amber-800',
  'Chờ phòng VT cấp': 'bg-blue-100 text-blue-700', 'Đang nhập về': 'bg-sky-100 text-sky-700', 'Đã nhập đủ': 'bg-teal-100 text-teal-700',
  'Đang bàn giao': 'bg-violet-100 text-violet-700', 'Đã bàn giao đủ': 'bg-emerald-100 text-emerald-700', 'Trễ hẹn': 'bg-rose-100 text-rose-700',
  'Nhập thiếu – trễ hẹn': 'bg-rose-100 text-rose-700', 'Đã hủy': 'bg-slate-200 text-slate-500',
};
const days = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 864e5));
export function nextReqNo(reqs: Req[], code: string, grp: string, except?: string) {
  let n = 0;
  reqs.forEach((r) => { if (r.grp === grp && r.no !== except) { const m = r.no.match(/-(\d+)$/); if (m) n = Math.max(n, +m[1]); } });
  return `${code.toUpperCase()}-${grp}-${String(n + 1).padStart(2, '0')}`;
}

export default function MaterialRequestsPage({ project }: { project: Project }) {
  const { profile, perms } = useAuth();
  const { items } = useItems(project.id, MOD);
  const canWh = can(profile, project, perms, 'whDocs', 'view');
  const whRaw = useWhDocs(project.id, canWh);
  const catalog = useGlobal<CatItem>('catalog');
  const teamsRaw = useGlobal<Team>('teams');
  const [view, setView] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<Req> | null>(null);
  const reqs = useMemo(() => (items ?? []).map(normalize), [items]);
  const docs = (whRaw ?? []) as WhDoc[];
  const teams = (teamsRaw ?? []).filter((t) => !t.proj || t.proj === project.id).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  if (!items || !catalog || !teamsRaw) return <Spinner />;
  const cur = view ? reqs.find((r) => r.id === view) : null;
  const ctx = { project, reqs, docs, catalog, teams };
  if (draft) return <ReqForm {...ctx} initial={draft} onClose={(id) => { setDraft(null); if (id) setView(id); }} />;
  if (cur) return <ReqDetail {...ctx} r={cur} onBack={() => setView(null)} onEdit={() => setDraft(cur)} />;
  return <ReqList {...ctx} onOpen={setView} onNew={() => setDraft({})} canCreate={can(profile, project, perms, MOD, 'create')} />;
}

type Ctx = { project: Project; reqs: Req[]; docs: WhDoc[]; catalog: CatItem[]; teams: Team[] };

// ===================== DANH SÁCH =====================
function ReqList({ reqs, docs, onOpen, onNew, canCreate }: Ctx & { onOpen: (id: string) => void; onNew: () => void; canCreate: boolean }) {
  const [q, setQ] = useState('');
  const [st, setSt] = useState('');
  const d = todayStr();
  const list = reqs
    .map((r) => ({ r, s: reqState(r, docs) }))
    .filter(({ r, s }) => (!st || s === st || (st === 'open' && !['Đã hủy', 'Đã bàn giao đủ'].includes(s))) &&
      (!q || [r.no, r.team, r.by, r.hm, r.desc, r.grp, ...r.lines.map((l) => `${l.code} ${l.name}`)].join(' ').toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => b.r.date.localeCompare(a.r.date) || b.r.no.localeCompare(a.r.no));
  return (
    <div className="card">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <div className="relative min-w-[200px] flex-1"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <input className="input pl-8" placeholder="Tìm số đề xuất, vật tư, tổ đội, hạng mục…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="input w-auto" value={st} onChange={(e) => setSt(e.target.value)}>
          <option value="">Tất cả tình trạng</option><option value="open">Đang xử lý</option>{Object.keys(RC).map((s) => <option key={s}>{s}</option>)}
        </select>
        {canCreate && <Button onClick={onNew}><Plus className="h-4 w-4" />Lập đề xuất</Button>}
      </div>
      {list.length === 0 ? <EmptyState icon={FileSpreadsheet} title="Chưa có đề xuất vật tư" desc="Lập đề xuất theo mẫu Bảng đề xuất khối lượng vật tư hoặc đọc từ file Excel đề xuất." /> : (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-slate-50"><tr>
              <th className="th">Số đề xuất</th><th className="th">Ngày lập</th><th className="th">Hạng mục</th><th className="th">Tổ đội</th><th className="th">Cán bộ đề xuất</th>
              <th className="th">Cần trước</th><th className="th">Tình trạng</th><th className="th text-right">Về / Bàn giao</th><th className="th text-right">Đã chờ</th><th className="th">Bản ký</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {list.map(({ r, s }) => { const sent = r.status === 'Đã gửi', rc = reqPct(r, docs, 'recv'); return (
                <tr key={r.id} className="cursor-pointer hover:bg-brand-50/40" onClick={() => onOpen(r.id)}>
                  <td className="td whitespace-nowrap font-semibold text-brand-700">{r.no}</td><td className="td whitespace-nowrap">{dmy(r.date)}</td>
                  <td className="td"><b>{r.grp}</b>{r.hm && ` – ${r.hm}`}{r.desc && <p className="text-xs text-slate-500">{r.desc}</p>}</td>
                  <td className="td">{r.team}</td><td className="td">{r.by}</td>
                  <td className={clsx('td whitespace-nowrap', r.need && r.need < d && sent && rc < 100 && 'font-semibold text-rose-600')}>{needTxt(r)}</td>
                  <td className="td"><Badge className={RC[s]}>{s}</Badge></td>
                  <td className="td text-right">{sent ? `${rc}% / ${reqPct(r, docs, 'iss')}%` : '–'}</td>
                  <td className={clsx('td text-right', sent && rc < 100 && 'text-rose-600')}>{sent && rc < 100 ? `${days(r.sentDate || r.date, d)} ngày` : ''}</td>
                  <td className="td">{r.signFiles?.length ? <Badge className="bg-emerald-100 text-emerald-700">Đã có</Badge> : <span className="text-xs text-slate-400">Chưa có</span>}</td>
                </tr>
              ); })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ===================== CHI TIẾT =====================
function ReqDetail({ project, docs, catalog, r, onBack, onEdit }: Ctx & { r: Req; onBack: () => void; onEdit: () => void }) {
  const { profile, perms } = useAuth();
  const nav = useNavigate();
  const s = reqState(r, docs), sent = r.status === 'Đã gửi', mine = r.status === 'Mới lập', pend = r.status === 'Chờ duyệt';
  const pg = reqProg(r, docs);
  const st = useMemo(() => stock(docs), [docs]);
  const canApprove = can(profile, project, perms, MOD, 'approve');
  const canEdit = can(profile, project, perms, MOD, 'edit') || r.createdBy === profile?.uid;
  const canWhCreate = can(profile, project, perms, 'whDocs', 'create');
  const [appr, setAppr] = useState<Record<number, string>>(() => Object.fromEntries(r.lines.map((l, i) => [i, String(l.appr ?? l.qty ?? '')])));
  const [sentDate, setSentDate] = useState(todayStr());
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = doc(itemsCol(project.id, MOD), r.id);
  const me = profile?.displayName ?? '';
  const legacy = !Array.isArray((r as any).lines) || r.lines.some((l) => !l.code);

  async function upd(data: Record<string, any>, msg: string) {
    setBusy(true);
    try { await updateDoc(ref, { ...data, updatedAt: serverTimestamp(), updatedBy: profile!.uid }); toast(msg); }
    catch (e: any) { toast(e.code === 'permission-denied' ? 'Bạn không có quyền thực hiện thao tác này' : e.message, 'err'); } finally { setBusy(false); }
  }
  const submit = () => upd({ status: 'Chờ duyệt', subBy: me, subAt: todayStr(), rej: null }, 'Đã gửi chỉ huy trưởng duyệt');
  const recall = () => upd({ status: 'Mới lập' }, 'Đã rút lại để sửa');
  const approve = () => upd({ status: 'Đã gửi', sentDate, appBy: me, appAt: todayStr(), approvedBy: profile!.uid, lines: r.lines.map((l) => ({ ...l, appr: l.appr ?? l.qty })) }, 'Đã duyệt và gửi phòng vật tư. Xuất Excel gửi phòng VT nếu cần.');
  const reject = () => (why.trim() ? upd({ status: 'Mới lập', rej: { by: me, at: todayStr(), why: why.trim() } }, 'Đã trả lại đề xuất') : toast('Nhập lý do trả lại', 'err'));
  const cancel = () => confirm(`Hủy đề xuất ${r.no}?`) && upd({ status: 'Đã hủy' }, 'Đã hủy đề xuất');
  const saveAppr = () => upd({ lines: r.lines.map((l, i) => ({ ...l, appr: Number(appr[i]) || 0 })) }, 'Đã lưu khối lượng phòng VT cấp');
  async function del() {
    if (!confirm(`Xóa đề xuất ${r.no}?`)) return;
    try { await deleteDoc(ref); toast('Đã xóa'); onBack(); } catch (e: any) { toast(e.code === 'permission-denied' ? 'Không có quyền xóa' : e.message, 'err'); }
  }
  const print = () => openPrint(r.no, reqHtml(r, project.name, project.location), true);
  const fs = (t: string, v: string, done?: boolean) => (
    <div className={clsx('flex-1 rounded-lg border px-3 py-2 text-center', done ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-white')}>
      <p className="text-[11px] text-slate-500">{t}</p><p className={clsx('text-sm font-semibold', done ? 'text-emerald-700' : 'text-slate-700')}>{v}</p>
    </div>
  );
  const goDoc = (t: 'Nhập' | 'Xuất') => nav(`/projects/${project.id}/whDocs?req=${encodeURIComponent(r.no)}&t=${encodeURIComponent(t)}`);
  const unknown = r.lines.filter((l) => l.code && !catalog.some((i) => i.code === l.code)).length;

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center gap-2 p-3">
        <Button variant="secondary" onClick={onBack}><ArrowLeft className="h-4 w-4" />Quay lại</Button>
        <b className="text-lg">{r.no}</b><Badge className={RC[s]}>{s}</Badge>
        <span className="flex-1" />
        <Button variant="secondary" onClick={() => exportReqExcel(r, project.name, project.location).catch((e) => toast(e.message, 'err'))}><Download className="h-4 w-4" />Xuất Excel gửi phòng VT</Button>
        <Button variant="secondary" onClick={print}><Printer className="h-4 w-4" />In đề xuất</Button>
        {can(profile, project, perms, MOD, 'delete') && <Button variant="ghost" className="text-rose-600" onClick={del}><Trash2 className="h-4 w-4" />Xóa</Button>}
      </div>

      <div className="flex flex-wrap gap-2">
        {fs('Tổ đội đề xuất (Zalo)', '✓', true)}{fs('CBKT lập đề xuất', '✓', true)}
        {fs('Chỉ huy trưởng duyệt', sent ? '✓' : pend ? 'Chờ duyệt' : '…', sent)}{fs('Gửi phòng vật tư', sent ? dmy(r.sentDate) : '…', sent)}
        {fs('Vật tư về công trường', sent ? reqPct(r, docs, 'recv') + '%' : '–', sent && reqPct(r, docs, 'recv') >= 100)}
        {fs('Bàn giao tổ đội', sent ? reqPct(r, docs, 'iss') + '%' : '–', sent && reqPct(r, docs, 'iss') >= 100)}
      </div>

      <div className="card grid gap-x-6 gap-y-1 p-4 text-sm sm:grid-cols-3">
        <p>Dự án: <b>{project.name}</b></p><p>Hạng mục: <b>{r.grp}</b>{r.hm && ` – ${r.hm}`}</p><p>Địa điểm: {r.loc || project.location}</p>
        <p>Tổ đội đề xuất: <b>{r.team}</b></p><p>Cán bộ đề xuất: {r.by || '–'}</p><p>Lập ngày {dmy(r.date)} · Thời gian cần giao: <b>{needTxt(r)}</b></p>
        {r.desc && <p className="sm:col-span-3">Diễn giải: {r.desc}</p>}
        {sent && <p className="sm:col-span-3">Gửi phòng vật tư ngày {dmy(r.sentDate)}{r.appBy && ` · CHT duyệt: ${r.appBy}`}{reqPct(r, docs, 'recv') < 100 && <b className="text-rose-600"> · đã chờ {days(r.sentDate || r.date, todayStr())} ngày</b>}</p>}
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50"><tr>
            <th className="th">STT</th><th className="th">Mã VT</th><th className="th">Tên vật tư</th><th className="th">Quy cách</th><th className="th">ĐVT</th><th className="th text-right">KL đề xuất</th>
            <th className="th text-right">KL phòng VT cấp</th><th className="th text-right">Đã về</th><th className="th text-right">Đã bàn giao</th><th className="th text-right">Tồn dự án</th>
            <th className="th text-right">Còn thiếu (chưa về)</th><th className="th text-right">Còn phải bàn giao</th><th className="th">Vị trí thi công</th><th className="th">Ghi chú</th>
          </tr></thead>
          <tbody className="divide-y divide-slate-100">
            {r.lines.map((l, i) => { const x = pg[l.code] ?? { recv: 0, iss: 0 }, a = Number(appr[i]) || 0; return (
              <tr key={i}>
                <td className="td">{i + 1}</td><td className="td font-medium">{l.code}</td><td className="td">{l.name}</td><td className="td">{l.spec}</td><td className="td">{l.unit}</td>
                <td className="td text-right">{fmtNum(Number(l.qty))}</td>
                <td className="td text-right">{sent && canEdit ? <input type="number" step="any" className="input w-24 py-1 text-right" value={appr[i] ?? ''} onChange={(e) => setAppr({ ...appr, [i]: e.target.value })} /> : sent ? fmtNum(a) : '–'}</td>
                <td className="td text-right">{fmtNum(x.recv)}</td><td className="td text-right">{fmtNum(x.iss)}</td><td className="td text-right">{fmtNum(st[l.code] ?? 0)}</td>
                <td className={clsx('td text-right', sent && a > x.recv && 'font-semibold text-rose-600')}>{sent ? fmtNum(Math.max(a - x.recv, 0)) : '–'}</td>
                <td className="td text-right">{sent ? fmtNum(Math.max(a - x.iss, 0)) : '–'}</td><td className="td">{l.loc}</td><td className="td">{l.note}</td>
              </tr>
            ); })}
          </tbody>
        </table>
      </div>

      {mine && canEdit && (
        <div className="card space-y-3 p-4">
          <p className="font-semibold">Gửi chỉ huy trưởng duyệt</p>
          {r.rej && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700"><b>Bị trả lại</b> bởi {r.rej.by || 'chỉ huy trưởng'} ngày {dmy(r.rej.at)}: {r.rej.why}</p>}
          {legacy && <p className="text-sm text-amber-700">Đề xuất này tạo từ bản cũ, cần bấm Sửa đề xuất để điền mã vật tư trước khi gửi.</p>}
          <div className="flex flex-wrap gap-2">
            <Button loading={busy} disabled={legacy} onClick={submit}>Gửi chỉ huy trưởng duyệt</Button>
            <Button variant="secondary" onClick={onEdit}><Pencil className="h-4 w-4" />Sửa đề xuất</Button>
            <Button variant="ghost" className="text-rose-600" onClick={cancel}>Hủy đề xuất</Button>
          </div>
        </div>
      )}
      {pend && (
        <div className="card space-y-3 p-4">
          <p className="font-semibold">Chờ chỉ huy trưởng duyệt</p>
          <p className="text-sm">{r.subBy || r.by} gửi duyệt ngày {dmy(r.subAt || r.date)}.</p>
          {canApprove ? <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="label">Ngày gửi phòng vật tư</label><input type="date" className="input" value={sentDate} onChange={(e) => setSentDate(e.target.value)} /></div>
              <div><label className="label">Lý do trả lại (nếu không duyệt)</label><input className="input" value={why} onChange={(e) => setWhy(e.target.value)} placeholder="VD: giảm khối lượng ống D100" /></div>
            </div>
            <div className="flex gap-2"><Button loading={busy} onClick={approve}>Duyệt và gửi phòng vật tư</Button><Button variant="secondary" className="text-rose-600" loading={busy} onClick={reject}>Trả lại</Button></div>
          </> : r.createdBy === profile?.uid && <Button variant="secondary" loading={busy} onClick={recall}>Rút lại để sửa</Button>}
        </div>
      )}
      {sent && (
        <div className="card space-y-2 p-4">
          <div className="flex flex-wrap gap-2">
            {canWhCreate && <><Button onClick={() => goDoc('Nhập')}>Nhập vật tư về theo đề xuất</Button><Button onClick={() => goDoc('Xuất')}>Bàn giao cho tổ đội</Button></>}
            {canEdit && <Button variant="secondary" loading={busy} onClick={saveAppr}>Lưu KL phòng VT cấp</Button>}
            {canEdit && <Button variant="ghost" className="text-rose-600" onClick={cancel}>Hủy đề xuất</Button>}
          </div>
          <p className="text-xs text-slate-500">Cột KL phòng VT cấp mặc định bằng khối lượng đề xuất; sửa lại nếu phòng vật tư duyệt cấp khác. Phiếu nhập / bàn giao lập từ đây tự ghi "Theo đề xuất số {r.no}".</p>
          {unknown > 0 && <p className="text-xs text-amber-700">{unknown} vật tư chưa có trong danh mục kho nên chưa nhập/bàn giao được – thêm ở Kho dự án → Danh mục.</p>}
        </div>
      )}
      <div className="card p-4">
        <p className="label">Bản đề xuất đã ký (scan)</p>
        <FieldInput field={{ key: 'signFiles', label: 'Bản ký', type: 'files' }} value={r.signFiles ?? []} project={project} moduleKey={MOD}
          onChange={(v) => (canEdit || canApprove) ? upd({ signFiles: v }, 'Đã cập nhật bản ký') : toast('Không có quyền', 'err')} />
      </div>
    </div>
  );
}

// ===================== LẬP / SỬA (theo mẫu biểu) =====================
type DLine = { code: string; name: string; spec: string; unit: string; qty: string; loc: string; note: string; appr?: number | string };
const blank = (): DLine => ({ code: '', name: '', spec: '', unit: '', qty: '', loc: '', note: '' });

function ReqForm({ project, reqs, catalog, teams, initial, onClose }: Ctx & { initial: Partial<Req>; onClose: (id?: string) => void }) {
  const { profile, userList } = useAuth();
  const company = companyNow();
  const fileRef = useRef<HTMLInputElement>(null);
  const editing = !!initial.id;
  const plus7 = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  const [f, setF] = useState<Partial<Req>>(() => ({
    grp: 'PCCC', date: todayStr(), need: plus7, by: profile?.displayName ?? '', team: teams[0]?.name ?? '', hm: '', loc: project.location ?? '', desc: '',
    ...initial, no: initial.no ?? nextReqNo(reqs, project.code, initial.grp ?? 'PCCC'),
  }));
  const [autoNo, setAutoNo] = useState(!editing);
  const [lines, setLines] = useState<DLine[]>(() => (initial.lines?.length ? initial.lines.map((l) => ({ ...blank(), ...Object.fromEntries(Object.entries(l).map(([k, v]) => [k, v ?? ''])) }) as DLine) : [blank()]));
  const [addNew, setAddNew] = useState(true);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Req, v: any) => setF((x) => ({ ...x, [k]: v }));
  const item = (c: string) => catalog.find((i) => i.code === c.trim());

  function setLine(i: number, k: keyof DLine, v: string) {
    setLines((ls) => ls.map((l, j) => {
      if (j !== i) return l;
      const n = { ...l, [k]: v };
      if (k === 'code') { const it = item(v); if (it) { n.name = n.name || it.name; n.spec = n.spec || (it.spec ?? ''); n.unit = n.unit || (it.unit ?? ''); } }
      return n;
    }));
  }
  function setGrp(g: string) { set('grp', g); if (autoNo) set('no', nextReqNo(reqs, project.code, g, initial.no)); }

  async function importXls(file: File) {
    try {
      const res = await readReqExcel(file);
      if (!res) return toast('Không tìm thấy bảng vật tư có khối lượng. File cần có cột Tên Vật Tư và Khối lượng đề xuất.', 'err');
      setLines(res.lines.map((l) => {
        const it = l.code ? item(l.code) : catalog.find((x) => x.name.trim().toLowerCase() === l.name.trim().toLowerCase());
        return { ...blank(), ...l, code: l.code || it?.code || '', qty: String(l.qty), spec: l.spec ?? '', unit: l.unit || it?.unit || '', loc: l.loc ?? '', note: l.note ?? '' };
      }));
      setF((x) => ({ ...x, hm: res.hm || x.hm, loc: res.loc || x.loc, desc: x.desc || file.name.replace(/\.[^.]+$/, '').replace(/^\S+\s*/, '') }));
      toast(`Đã đọc ${res.lines.length} dòng từ sheet "${res.sheet}". Kiểm tra tổ đội, mã VT rồi lưu đề xuất.`);
    } catch { toast('Không đọc được file Excel này', 'err'); }
  }

  const used = lines.filter((l) => (l.code.trim() || l.name.trim()) && Number(l.qty) > 0);
  const newCodes = [...new Set(used.filter((l) => l.code.trim() && !item(l.code)).map((l) => l.code.trim().toUpperCase()))];

  async function save() {
    const no = (f.no ?? '').trim();
    if (!used.length) return toast('Thêm ít nhất một dòng vật tư có tên và khối lượng.', 'err');
    if (used.some((l) => !l.code.trim())) return toast('Điền Mã VT cho mọi dòng (VD: CC05, BC12, EXSC03).', 'err');
    if (!no || reqs.some((x) => x.no === no && x.id !== initial.id)) return toast('Số đề xuất bị trống hoặc đã tồn tại.', 'err');
    if (!f.team) return toast('Chọn tổ đội đề xuất', 'err');
    setBusy(true);
    try {
      if (addNew && newCodes.length) {
        const b = writeBatch(db);
        newCodes.forEach((c) => { const l = used.find((x) => x.code.trim().toUpperCase() === c)!; b.set(doc(collection(db, 'catalog')), { code: c, name: l.name.trim() || c, spec: l.spec.trim(), unit: l.unit.trim(), group: 'Khác', min: 0, loc: '', createdBy: profile!.uid, updatedBy: profile!.uid, updatedAt: serverTimestamp() }); });
        await b.commit();
      }
      const L = used.map((l) => { const it = item(l.code); return { code: l.code.trim().toUpperCase(), name: (l.name || it?.name || l.code).trim(), spec: l.spec.trim(), unit: (l.unit || it?.unit || '').trim(), qty: Number(l.qty), appr: l.appr !== undefined && l.appr !== '' ? Number(l.appr) : null, loc: l.loc.trim(), note: l.note.trim() }; });
      const data = { no, date: f.date, grp: f.grp, hm: f.hm?.trim() ?? '', loc: f.loc?.trim() ?? '', desc: f.desc?.trim() ?? '', by: f.by?.trim() ?? '', team: f.team, need: f.need ?? '', lines: L };
      let id = initial.id;
      if (editing) await updateDoc(doc(itemsCol(project.id, MOD), id!), { ...data, updatedAt: serverTimestamp(), updatedBy: profile!.uid });
      else id = (await addDoc(itemsCol(project.id, MOD), { ...data, status: 'Mới lập', rej: null, projectId: project.id, module: MOD, createdBy: profile!.uid, createdAt: serverTimestamp() })).id;
      toast(`Đã lưu đề xuất ${no}${addNew && newCodes.length ? ` (thêm ${newCodes.length} vật tư mới vào danh mục)` : ''}. Gửi chỉ huy trưởng duyệt ở màn hình chi tiết.`);
      onClose(id);
    } catch (e: any) { toast(e.code === 'permission-denied' ? 'Bạn không có quyền lập đề xuất' : e.message, 'err'); } finally { setBusy(false); }
  }

  const y = (f.date ?? '').slice(0, 4);
  return (
    <div className="space-y-4">
      <div className="card p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-slate-100 pb-2">
          <p className="font-semibold">Thông tin theo dõi <span className="text-sm font-normal text-slate-500">(không in ra biểu mẫu)</span></p>
          <span className="flex-1" />
          <Button variant="secondary" onClick={() => fileRef.current?.click()}><FileSpreadsheet className="h-4 w-4" />Đọc từ file Excel đề xuất</Button>
          <input ref={fileRef} type="file" accept=".xlsx,.xlsm" hidden onChange={(e) => { const x = e.target.files?.[0]; if (x) importXls(x); e.target.value = ''; }} />
        </div>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div><label className="label">Dự án</label><input className="input" disabled value={`${project.code} – ${project.name}`} /></div>
          <div><label className="label">Nhóm hạng mục (mã trong số đề xuất)</label><select className="input" value={f.grp} onChange={(e) => setGrp(e.target.value)}>{HM_GROUPS.map((g) => <option key={g}>{g}</option>)}</select></div>
          <div><label className="label">Số đề xuất (tên file)</label><input className="input" value={f.no ?? ''} onChange={(e) => { setAutoNo(false); set('no', e.target.value); }} /></div>
          <div><label className="label">Diễn giải (tên file)</label><input className="input" value={f.desc ?? ''} onChange={(e) => set('desc', e.target.value)} placeholder="VD: ống thép" /></div>
          <div><label className="label">Tổ đội đề xuất (qua Zalo)</label>
            <select className="input" value={f.team ?? ''} onChange={(e) => set('team', e.target.value)}>
              <option value="">— Chọn —</option>{teams.map((t) => <option key={t.id}>{t.name}</option>)}{f.team && !teams.some((t) => t.name === f.team) && <option>{f.team}</option>}
            </select></div>
          <div><label className="label">Thời gian cần giao (trước ngày)</label>
            <input type="date" className="input" disabled={!f.need} value={f.need ?? ''} onChange={(e) => set('need', e.target.value)} />
            <label className="mt-1 flex items-center gap-1.5 text-xs"><input type="checkbox" className="accent-brand-600" checked={!f.need} onChange={(e) => set('need', e.target.checked ? '' : plus7)} />Không yêu cầu</label></div>
          <div><label className="label">Ngày lập</label><input type="date" className="input" value={f.date ?? ''} onChange={(e) => set('date', e.target.value)} /></div>
          <div><label className="label">Cán bộ đề xuất</label><input className="input" list="req-by" value={f.by ?? ''} onChange={(e) => set('by', e.target.value)} placeholder="Chọn hoặc gõ tên" />
            <datalist id="req-by">{userList.map((u) => <option key={u.uid} value={u.displayName} />)}</datalist></div>
        </div>
      </div>

      {newCodes.length > 0 && (
        <div className="card flex flex-wrap items-center gap-2 border-amber-300 bg-amber-50 p-3 text-sm">
          <span><b>{newCodes.length}</b> mã chưa có trong danh mục: {newCodes.slice(0, 8).join(', ')}{newCodes.length > 8 && '…'}</span>
          <label className="flex items-center gap-1.5"><input type="checkbox" className="accent-brand-600" checked={addNew} onChange={(e) => setAddNew(e.target.checked)} />Thêm vào danh mục vật tư khi lưu</label>
        </div>
      )}

      <datalist id="req-codes">{catalog.map((i) => <option key={i.code} value={i.code}>{[i.name, i.area].filter(Boolean).join(' · ')}</option>)}</datalist>
      <div className="req-sheet">
        <div className="shd"><img src={company.logo} alt="CEME" /><h2>BẢNG ĐỀ XUẤT KHỐI LƯỢNG VẬT TƯ</h2></div>
        <div className="rd">Dự án: {project.name}</div>
        <div className="rd">Hạng mục: <input value={f.hm ?? ''} onChange={(e) => set('hm', e.target.value)} /></div>
        <div className="rd">Địa điểm: <input value={f.loc ?? ''} onChange={(e) => set('loc', e.target.value)} /></div>
        <div className="overflow-x-auto">
          <table>
            <thead><tr><th style={{ width: 44 }}>STT</th><th style={{ width: 110 }}>Mã Vật tư</th><th>Tên Vật Tư</th><th>Quy cách/ thông số kỹ thuật</th><th style={{ width: 70 }}>Đơn vị tính</th><th style={{ width: 90 }}>Khối lượng đề xuất</th><th style={{ width: 130 }}>Vị trí thi công</th><th style={{ width: 130 }}>Ghi chú</th><th style={{ width: 34 }} /></tr></thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i}>
                  <td className="k">{i + 1}</td>
                  <td><input list="req-codes" value={l.code} onChange={(e) => setLine(i, 'code', e.target.value)} /></td>
                  <td><input value={l.name} onChange={(e) => setLine(i, 'name', e.target.value)} /></td>
                  <td><input value={l.spec} onChange={(e) => setLine(i, 'spec', e.target.value)} /></td>
                  <td><input value={l.unit} onChange={(e) => setLine(i, 'unit', e.target.value)} /></td>
                  <td><input type="number" min={0} step="any" value={l.qty} onChange={(e) => setLine(i, 'qty', e.target.value)} /></td>
                  <td><input value={l.loc} onChange={(e) => setLine(i, 'loc', e.target.value)} /></td>
                  <td><input value={l.note} onChange={(e) => setLine(i, 'note', e.target.value)} /></td>
                  <td className="k"><button title="Xóa dòng" onClick={() => setLines(lines.filter((_, j) => j !== i))}><X className="mx-auto h-3.5 w-3.5 text-slate-400 hover:text-rose-600" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="dt">Ngày......... tháng.........năm {y}</div>
        <div className="sgn"><span>Cán bộ đề xuất</span><span>Cán bộ QS</span><span>Chỉ Huy Trưởng</span><span>Phòng QLTC</span></div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => setLines([...lines, blank()])}><Plus className="h-4 w-4" />Thêm dòng vật tư</Button>
        <span className="flex-1" />
        <Button variant="secondary" onClick={() => onClose()}>Hủy</Button>
        <Button loading={busy} onClick={save}>Lưu đề xuất</Button>
      </div>
    </div>
  );
}

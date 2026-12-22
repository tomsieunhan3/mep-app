import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type ReactNode } from 'react';
import { addDoc, deleteDoc, doc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import clsx from 'clsx';
import { ArrowLeft, CalendarRange, CheckCircle2, FileUp, Grid3x3, LayoutDashboard, ListChecks, ListTree, LockKeyhole, Plus, Printer, Receipt, Save, Trash2, Undo2, Wand2, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../lib/firebase';
import { itemsCol } from '../../lib/hooks';
import { can } from '../../lib/permissions';
import { fmtDate, fmtMoney, fmtNum } from '../../lib/format';
import { companyNow } from '../../lib/company';
import { esc } from '../../lib/print';
import { printDoc } from '../../lib/printDoc';
import { addDays, todayStr, uid } from '../../lib/schedule';
import { readWorkbook } from '../../lib/xlsReader';
import * as B from '../../lib/boq';
import type { Area, Line, Loc, Pay, QMap, Sum } from '../../lib/boq';
import { MonthTable, PayTable, printReport, RP_CSS, Stat, SysTable } from '../../components/ValueReport';
import type { Contract } from '../../lib/contracts';
import type { Project } from '../../lib/types';
import { Badge, Button, EmptyState, Modal, Spinner, toast } from '../../components/ui';

const MOD = 'boqSplit';
const errMsg = (e: any) => (e.code === 'permission-denied' ? 'Không có quyền cập nhật (Phân quyền → dòng "Bóc tách & báo cáo giá trị")' : e.message);
/** % đã chia: làm tròn xuống để chưa chia hết thì không hiện 100% */
const pct = (a: number, b: number) => (b ? Math.min(100, Math.floor((a / b) * 1000 + 1e-6) / 10) : 0);

type Hist = { ver: string; file: string; at: string; by: string; total: number; n: number };
type Meta = { id: string; ver: string; file: string; tree: string; history: Hist[]; createdBy: string };

// ===================== DỮ LIỆU =====================
function useBoq(project: Project, contractId: string) {
  const { profile } = useAuth();
  const [docs, setDocs] = useState<Record<string, any>[] | null>(null);
  useEffect(() => onSnapshot(query(itemsCol(project.id, MOD), where('contractId', '==', contractId)),
    (s) => setDocs(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => { toast(errMsg(e), 'err'); setDocs([]); }), [project.id, contractId]);

  const data = useMemo(() => {
    if (!docs) return null;
    const meta = docs.find((d) => d.kind === 'boq') as Meta | undefined;
    const lines: Line[] = meta ? docs.filter((d) => d.kind === 'lines' && d.ver === meta.ver).sort((a, b) => a.i - b.i).flatMap((d) => JSON.parse(d.json)) : [];
    const tree: Area[] = meta ? JSON.parse(meta.tree) : [];
    const alloc: Record<string, QMap> = {};
    docs.filter((d) => d.kind === 'alloc').forEach((d) => Object.entries(d.a ?? {}).forEach(([k, s]) => { const m = B.dec(s as string); if (Object.keys(m).length) alloc[k] = m; }));
    const pays = (docs.filter((d) => d.kind === 'pay') as Pay[]).sort((a, b) => a.no - b.no);
    const plan = (docs.find((d) => d.kind === 'plan')?.p ?? {}) as Record<string, string>;
    const prog = (docs.find((d) => d.kind === 'prog')?.g ?? {}) as Record<string, string>;
    const saved = docs.find((d) => d.kind === 'sum')?.json as string | undefined;
    return { meta, lines, tree, alloc, pays, plan, prog, saved, cv: B.cellValues(lines, alloc), ids: new Set(docs.map((d) => d.id)), by: new Map(lines.map((x) => [x.k, x])), locs: B.flatten(tree) };
  }, [docs]);

  const base = (kind: string) => ({ kind, contractId, projectId: project.id, module: MOD, createdBy: profile!.uid, createdAt: serverTimestamp() });
  const stamp = { updatedAt: serverTimestamp(), updatedBy: profile!.uid };
  const ref = (id: string) => doc(itemsCol(project.id, MOD), id);
  /** ghi gộp theo từng khóa con (2 người sửa 2 dòng khác nhau không đè nhau) */
  const merge = (id: string, kind: string, patch: Record<string, any>) => ({ ref: ref(id), data: { ...(data!.ids.has(id) ? {} : base(kind)), ...patch, ...stamp } });
  async function saveAlloc(ch: Record<string, QMap>) {
    const groups: Record<string, Record<string, string>> = {};
    for (const k in ch) { const x = data!.by.get(k); if (x) (groups[B.groupKey(x)] ??= {})[k] = B.enc(ch[k]); }
    const b = writeBatch(db);
    for (const g in groups) { const w = merge(`${contractId}_A_${g}`, 'alloc', { a: groups[g] }); b.set(w.ref, w.data, { merge: true }); }
    await b.commit();
  }
  const savePlan = (p: Record<string, string>) => { const w = merge(`${contractId}_P`, 'plan', { p }); return setDoc(w.ref, w.data, { merge: true }); };
  const saveProg = (g: Record<string, string>) => { const w = merge(`${contractId}_G`, 'prog', { g }); return setDoc(w.ref, w.data, { merge: true }); };
  const saveSum = (json: string) => { const w = merge(`${contractId}_S`, 'sum', { json }); return setDoc(w.ref, w.data, { merge: true }); };
  const saveTree = (tree: Area[]) => updateDoc(ref(contractId), { tree: JSON.stringify(tree), ...stamp });
  async function saveBoq(lines: Line[], file: string, total: number) {
    const ver = uid(), b = writeBatch(db), N = 100;
    for (let i = 0; i * N < lines.length; i++) b.set(ref(`${contractId}_L_${ver}_${i}`), { ...base('lines'), ver, i, json: JSON.stringify(lines.slice(i * N, i * N + N)) });
    const h: Hist = { ver, file, at: new Date().toISOString(), by: profile!.uid, total, n: lines.length };
    const w = merge(contractId, 'boq', { ver, file, tree: JSON.stringify(B.suggestTree(lines, data!.tree)), history: [...(data!.meta?.history ?? []), h] });
    b.set(w.ref, w.data, { merge: true });
    await b.commit();
  }
  const addPayDoc = (p: Record<string, any>) => addDoc(itemsCol(project.id, MOD), { ...base('pay'), ...p });
  const savePay = (id: string, p: Record<string, any>) => updateDoc(ref(id), { ...p, ...stamp });
  const delPay = (id: string) => deleteDoc(ref(id));
  return { data, saveAlloc, savePlan, saveProg, saveSum, saveTree, saveBoq, addPayDoc, savePay, delPay };
}
type Api = ReturnType<typeof useBoq>;
type Data = NonNullable<Api['data']>;
type Ctx = { api: Api; d: Data; edit: boolean; project: Project; contract: Contract; rep: Sum };

const TABS = [
  { k: 'sum', label: 'Báo cáo', icon: LayoutDashboard }, { k: 'split', label: 'Bóc tách', icon: Grid3x3 }, { k: 'loc', label: 'Khu – tầng – zone', icon: ListTree },
  { k: 'plan', label: 'Kế hoạch', icon: CalendarRange }, { k: 'prog', label: 'Thực hiện', icon: ListChecks }, { k: 'pay', label: 'Thanh toán', icon: Receipt },
] as const;

export default function BoqSplitPage({ project, contract, onBack }: { project: Project; contract: Contract; onBack: () => void }) {
  const { profile, perms } = useAuth();
  const api = useBoq(project, contract.id);
  const [tab, setTab] = useState<(typeof TABS)[number]['k']>('sum');
  const [imp, setImp] = useState(false);
  const dirty = useRef(false);
  const edit = can(profile, project, perms, MOD, 'edit') && can(profile, project, perms, MOD, 'create');
  const d = api.data;
  const rep = useMemo(() => (d?.meta ? B.report(d, contract.name, contract.contractNo ?? '', todayStr()) : null), [d, contract.name, contract.contractNo]);
  // giữ bản tổng hợp cho trang Báo cáo giá trị luôn khớp số liệu mới nhất
  useEffect(() => { if (!rep || !edit || !d) return; const j = JSON.stringify(rep); if (j === d.saved) return; const t = setTimeout(() => api.saveSum(j).catch(() => {}), 800); return () => clearTimeout(t); }, [rep, d?.saved, edit]);
  useEffect(() => { const f = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault(); }; window.addEventListener('beforeunload', f); return () => window.removeEventListener('beforeunload', f); }, []);
  const leave = (go: () => void) => { if (dirty.current && !confirm('Có thay đổi chưa lưu. Bỏ các thay đổi này?')) return; dirty.current = false; go(); };

  if (!d) return <Spinner />;
  const ctx: Ctx = { api, d, edit, project, contract, rep: rep! };
  const setDirty = (v: boolean) => { dirty.current = v; };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => leave(onBack)} className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft className="h-4 w-4" />Hợp đồng</button>
        <p className="min-w-0 flex-1 font-semibold"><LockKeyhole className="mr-1 inline h-4 w-4 text-amber-600" />{contract.name}</p>
        {d.meta && <span className="text-xs text-slate-500">BOQ: {d.meta.file} · {d.lines.length} dòng{d.meta.history.length > 1 && ` · bản ${d.meta.history.length}`}</span>}
        {edit && <Button size="sm" variant={d.meta ? 'secondary' : 'primary'} onClick={() => leave(() => setImp(true))}><FileUp className="h-3.5 w-3.5" />{d.meta ? 'Nhập BOQ điều chỉnh' : 'Nhập BOQ từ Excel'}</Button>}
      </div>
      {!d.meta ? (
        <div className="card"><EmptyState icon={Grid3x3} title="Chưa nhập BOQ" desc="Chọn file PL03 hoặc PL06 (.xls / .xlsx). App đọc khối lượng, đơn giá, đối soát tổng rồi mới lưu. Hai phụ lục cùng giá trị thì chỉ cần nhập một file."
          action={edit ? <Button onClick={() => setImp(true)}><FileUp className="h-4 w-4" />Nhập BOQ từ Excel</Button> : undefined} /></div>
      ) : (
        <>
          <div className="flex flex-wrap gap-1 border-b border-slate-200">
            {TABS.map((t) => <button key={t.k} onClick={() => t.k !== tab && leave(() => setTab(t.k))} className={clsx('-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm', tab === t.k ? 'border-brand-600 font-medium text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800')}><t.icon className="h-4 w-4" />{t.label}</button>)}
          </div>
          {tab === 'sum' && <Overview {...ctx} />}
          {tab === 'split' && <SplitTab {...ctx} setDirty={setDirty} />}
          {tab === 'loc' && <LocTab {...ctx} setDirty={setDirty} />}
          {tab === 'plan' && <PlanTab {...ctx} setDirty={setDirty} />}
          {tab === 'prog' && <ProgTab {...ctx} setDirty={setDirty} />}
          {tab === 'pay' && <PayTab {...ctx} setDirty={setDirty} leave={leave} />}
        </>
      )}
      {imp && <ImportModal {...ctx} onClose={() => setImp(false)} />}
    </div>
  );
}

// ===================== NHẬP BOQ =====================
function ImportModal({ api, d, onClose }: Ctx & { onClose: () => void }) {
  const [res, setRes] = useState<{ file: string; p: B.Parsed } | null>(null);
  const [busy, setBusy] = useState(false);
  async function pick(f?: File) {
    if (!f) return;
    setBusy(true); setRes(null);
    try {
      const p = B.parseBoq(await readWorkbook(f));
      if (!p.lines.length) throw new Error('Không thấy bảng BOQ trong file. Cần có các cột: STT, Mô tả công việc, ĐVT, Khối lượng, Đơn giá, Thành tiền');
      setRes({ file: f.name, p });
    } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  }
  const bad = res?.p.checks.filter((c) => !B.checkOk(c)) ?? [];
  const cmp = useMemo(() => {
    if (!res || !d.meta) return null;
    const now = new Map(res.p.lines.map((x) => [x.k, x]));
    const gone = d.lines.filter((x) => !now.has(x.k)), add = res.p.lines.filter((x) => !d.by.has(x.k));
    const chg = res.p.lines.filter((x) => { const o = d.by.get(x.k); return o && (Math.abs(o.qty - x.qty) > B.EPS || Math.abs(B.amount(o) - B.amount(x)) > 1); });
    return { gone, add, chg, goneSplit: gone.filter((x) => d.alloc[x.k]), old: d.lines.reduce((s, x) => s + B.amount(x), 0) };
  }, [res, d]);
  const block = bad.length > 0;
  async function save() {
    setBusy(true);
    try { await api.saveBoq(res!.p.lines, res!.file, res!.p.total); toast('Đã lưu BOQ'); onClose(); } catch (e: any) { toast(errMsg(e), 'err'); } finally { setBusy(false); }
  }
  return (
    <Modal open wide onClose={onClose} title={d.meta ? 'Nhập BOQ điều chỉnh' : 'Nhập BOQ từ Excel'}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button disabled={!res || block} loading={busy} onClick={save}>Lưu BOQ</Button></>}>
      <div className="space-y-4 text-sm">
        <input type="file" accept=".xls,.xlsx" className="input" onChange={(e) => pick(e.target.files?.[0])} />
        <p className="text-xs text-slate-500">File chỉ được đọc trên máy này. Khi nhập phụ lục điều chỉnh, các dòng trùng nội dung giữ nguyên phần đã chia; kế hoạch, % thực hiện và % thanh toán theo tầng cũng giữ nguyên.</p>
        {res && <>
          <p><b>{res.p.lines.length}</b> dòng · tổng <b>{fmtMoney(res.p.total)}</b> (chưa VAT){res.p.skipped.length > 0 && <span className="text-slate-500"> · bỏ qua sheet không có đơn giá: {res.p.skipped.join(', ')}</span>}</p>
          <div className="overflow-x-auto rounded-lg border border-slate-200"><table className="w-full">
            <thead><tr><th className="th">Đối soát</th><th className="th text-right">Trong file</th><th className="th text-right">App cộng lại</th><th className="th" /></tr></thead>
            <tbody className="divide-y divide-slate-100">{res.p.checks.map((c, i) => (
              <tr key={i} className={clsx(!B.checkOk(c) && 'bg-rose-50')}><td className="td"><span className="text-slate-400">{c.sheet} · </span>{c.name}</td><td className="td text-right">{fmtMoney(c.file)}</td><td className="td text-right">{fmtMoney(c.sum)}</td>
                <td className="td">{B.checkOk(c) ? <CheckCircle2 className="h-4 w-4 text-emerald-500" /> : <span className="text-rose-600">lệch {fmtMoney(c.sum - c.file)}</span>}</td></tr>))}</tbody>
          </table></div>
          {bad.length > 0 && <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-700">Tổng chưa khớp nên chưa lưu được. Kiểm tra lại các dòng lệch trong file Excel rồi chọn lại.</p>}
          {cmp && <div className="space-y-1 rounded-lg border border-slate-200 p-3">
            <p className="font-semibold">So với BOQ đang dùng: {fmtMoney(cmp.old)} → {fmtMoney(res.p.total)} ({res.p.total >= cmp.old ? '+' : ''}{fmtMoney(res.p.total - cmp.old)})</p>
            <p>{cmp.add.length} dòng mới · {cmp.chg.length} dòng đổi khối lượng / giá · {cmp.gone.length} dòng không còn</p>
            {cmp.goneSplit.length > 0 && <p className="text-amber-700">{cmp.goneSplit.length} dòng không còn đã được chia tầng – phần chia đó sẽ không dùng nữa: {cmp.goneSplit.slice(0, 3).map((x) => x.desc.slice(0, 40)).join('; ')}…</p>}
          </div>}
        </>}
      </div>
    </Modal>
  );
}

// ===================== BÁO CÁO =====================
const METRIC = { v: 'Giá trị hợp đồng (triệu đ)', dc: '% đã thực hiện', pc: '% đã thanh toán', g: 'Đã làm, chưa thanh toán (triệu đ)', r: 'Còn phải thực hiện (triệu đ)' } as const;
type C3 = { v: number; d: number; p: number };

function Overview({ d, rep, contract, project }: Ctx) {
  const [area, setArea] = useState(d.tree[0]?.name ?? '');
  const [me, setMe] = useState<keyof typeof METRIC>('dc');
  const [zones, setZones] = useState(false);
  const pp = useMemo(() => B.payPct(d.pays), [d.pays]), td = todayStr();
  const sys = [...new Set(d.lines.filter((x) => x.area === area).map((x) => x.sys))], A = d.tree.find((a) => a.name === area);
  const add = (xs: C3[]) => xs.reduce((o, c) => ({ v: o.v + c.v, d: o.d + c.d, p: o.p + c.p }), { v: 0, d: 0, p: 0 });
  const at = (ids: string[], s: string) => add(ids.map((id) => { const k = B.cellKey(id, s), v = d.cv[k] ?? 0; return { v, d: (v * B.doneAt(d.prog[k], td)) / 100, p: (v * (pp[k] ?? 0)) / 100 }; }));
  const rows = A ? [...[...A.floors].reverse().flatMap((f) => [{ id: f.id, name: f.name, ids: [f.id, ...(f.zones ?? []).map((z) => z.id)], z: false }, ...(zones ? (f.zones ?? []).map((z) => ({ id: z.id, name: z.name, ids: [z.id], z: true })) : [])]), { id: A.id, name: 'Chung toàn khu', ids: [A.id], z: false }] : [];
  const body = rows.map((r) => ({ r, c: sys.map((s) => at(r.ids, s)) })).filter((x) => x.c.some((c) => c.v));
  const isP = me === 'dc' || me === 'pc';
  const num = (c: C3) => (me === 'dc' ? c.d : me === 'pc' ? c.p : me === 'v' ? c.v : me === 'g' ? c.d - c.p : c.v - c.d);
  const show = (c: C3) => (isP ? (c.v > 0 ? `${fmtNum(B.pct(num(c), c.v))}%` : '') : B.fmtTr(num(c)));
  const tone = (c: C3) => { if (!isP || !(c.v > 0)) return ''; const x = num(c) / c.v; return x >= 0.9995 ? 'bg-emerald-100 text-emerald-800' : x > 0 ? 'bg-amber-50 text-amber-800' : 'text-slate-400'; };
  const all = sys.map((s) => at(rows.filter((r) => !r.z).flatMap((r) => r.ids), s));
  const un = sys.map((s, i) => ({ v: d.lines.filter((x) => x.area === area && x.sys === s).reduce((t, x) => t + B.amount(x), 0) - all[i].v, d: 0, p: 0 }));
  const tot = all.map((c, i) => ({ ...c, v: c.v + un[i].v }));
  function print() {
    const tr = (n: string, c: C3[], b = false) => `<tr${b ? ' class="b"' : ''}><td>${esc(n)}</td>${c.map((x) => `<td class="n">${show(x)}</td>`).join('')}<td class="n"><b>${show(add(c))}</b></td></tr>`;
    printDoc(`${METRIC[me]} – ${area}`, `<div class="rp"><div class="hd"><img src="${companyNow().logo}" alt="CEME"><div>Ngày ${fmtDate(td)}</div></div>
      <h1>${esc(METRIC[me].toUpperCase())} THEO TẦNG – ${esc(area.toUpperCase())}</h1><p class="sub">${esc(contract.name)} · Dự án ${esc(project.name)} · chưa VAT</p>
      <table class="t"><tr><th>Vị trí</th>${sys.map((s) => `<th>${esc(s)}</th>`).join('')}<th>Tổng</th></tr>${body.map((x) => tr((x.r.z ? '– ' : '') + x.r.name, x.c)).join('')}${!isP && add(un).v > 500 && me !== 'g' ? tr('Chưa chia', un) : ''}${tr('TỔNG', tot, true)}</table></div>`, RP_CSS, true);
  }
  const st = B.status(rep);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2"><Badge className={st[1]}>{st[0]}</Badge><span className="flex-1 text-sm text-slate-500">Số liệu đến {fmtDate(rep.asOf)}{rep.progDate && ` · cập nhật thực hiện gần nhất ${fmtDate(rep.progDate)}`}</span>
        <Button size="sm" onClick={() => printReport(project, rep)}><Printer className="h-3.5 w-3.5" />In báo cáo tổng hợp</Button></div>
      <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6"><Stat label="Giá trị hợp đồng (chưa VAT)" v={rep.total} sub={`Đã bóc tách ${fmtNum(pct(rep.split, rep.total))}%`} /><Stat label="Kế hoạch đến nay" v={rep.plan} of={rep.total} /><Stat label="Đã thực hiện" v={rep.done} of={rep.total} /><Stat label="Thanh toán các đợt" v={rep.pay} of={rep.total} /><Stat label="Chủ đầu tư đã duyệt" v={rep.appr} of={rep.total} /><Stat label="Đã nhận tiền" v={rep.recv} of={rep.total} /></div>
      {rep.split < rep.total - 1 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Còn {fmtMoney(rep.total - rep.split)} chưa chia theo tầng. Phần này chưa tính được kế hoạch và thực hiện, nên % của cả hợp đồng đang thấp hơn thực tế.</p>}
      <div className="grid items-start gap-4 xl:grid-cols-2"><SysTable s={rep} /><MonthTable s={rep} /></div>
      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3"><b className="mr-2">Theo tầng</b>
          <select aria-label="Khu" className="input w-auto" value={area} onChange={(e) => setArea(e.target.value)}>{d.tree.map((a) => <option key={a.id}>{a.name}</option>)}</select>
          <select aria-label="Số liệu" className="input w-auto" value={me} onChange={(e) => setMe(e.target.value as any)}>{Object.entries(METRIC).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          {A?.floors.some((f) => f.zones?.length) && <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="accent-brand-600" checked={zones} onChange={(e) => setZones(e.target.checked)} />Hiện zone</label>}
          <span className="flex-1" /><Button size="sm" variant="secondary" onClick={print}><Printer className="h-3.5 w-3.5" />In bảng này</Button></div>
        <div className="max-h-[65vh] overflow-auto"><table className="w-full text-sm tabular-nums">
          <thead className="sticky top-0 z-10 bg-white shadow-sm"><tr><th className="th">Vị trí</th>{sys.map((s) => <th key={s} className="th !whitespace-normal text-right">{s}</th>)}<th className="th text-right">Tổng</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {body.map(({ r, c }) => <tr key={r.id}><td className={clsx('td !py-1.5', r.z && '!pl-8 text-slate-500')}>{r.name}</td>{c.map((x, i) => <td key={i} className={clsx('td !py-1.5 text-right', tone(x))}>{show(x)}</td>)}<td className="td !py-1.5 text-right font-medium">{show(add(c))}</td></tr>)}
            {!isP && me !== 'g' && add(un).v > 500 && <tr className="bg-amber-50 text-amber-800"><td className="td">Chưa chia</td>{un.map((x, i) => <td key={i} className="td text-right">{show(x)}</td>)}<td className="td text-right">{show(add(un))}</td></tr>}
            <tr className="bg-slate-50 font-semibold"><td className="td">Tổng {area}</td>{tot.map((x, i) => <td key={i} className="td text-right">{show(x)}</td>)}<td className="td text-right">{show(add(tot))}</td></tr>
          </tbody></table></div>
      </div>
      <PayTable s={rep} />
    </div>
  );
}

// ===================== BÓC TÁCH =====================
const METHODS = { label: 'Theo nhãn tầng ghi sẵn trong BOQ', even: 'Chia đều các tầng', weight: 'Theo hệ số vị trí (diện tích…)', like: 'Theo tỷ lệ của một dòng mẫu', common: 'Để chung toàn khu (không chia)', clear: 'Xóa phần đã chia' } as const;

function SplitTab({ api, d, edit, setDirty }: Ctx & { setDirty: (v: boolean) => void }) {
  const groups = useMemo(() => {
    const m = new Map<string, { k: string; area: string; sys: string; gn: string; lines: Line[] }>();
    d.lines.forEach((x) => { const k = B.groupKey(x); if (!m.has(k)) m.set(k, { k, area: x.area, sys: x.sys, gn: x.gn, lines: [] }); m.get(k)!.lines.push(x); });
    return [...m.values()];
  }, [d.lines]);
  const [cur, setCur] = useState(groups[0]?.k ?? '');
  const [draft, setDraft] = useState<Record<string, QMap>>({});
  const [busy, setBusy] = useState(false);
  const n = Object.keys(draft).length;
  useEffect(() => setDirty(n > 0), [n]);
  const val = (x: Line) => draft[x.k] ?? d.alloc[x.k] ?? {};
  const done = (xs: Line[]) => pct(xs.reduce((s, x) => s + B.valM(x, B.sumQ(val(x))) + B.valL(x, B.sumQ(val(x))), 0), xs.reduce((s, x) => s + B.amount(x), 0));
  const g = groups.find((x) => x.k === cur) ?? groups[0];
  const auto = useMemo(() => {
    const out: Record<string, QMap> = {}; let v = 0;
    for (const x of d.lines) if (!d.alloc[x.k] && B.amount(x)) { const s = B.splitByLabel(x, d.tree); if (s) { out[x.k] = s; v += B.amount(x); } }
    return { out, n: Object.keys(out).length, v };
  }, [d]);

  async function save(ch: Record<string, QMap>) {
    for (const k in ch) {
      const x = d.by.get(k)!, s = B.sumQ(ch[k]);
      if (s > x.qty + B.EPS) return toast(`"${x.desc.slice(0, 60)}" chia vượt khối lượng hợp đồng: ${fmtNum(s)} / ${fmtNum(x.qty)} ${x.unit}`, 'err');
    }
    setBusy(true);
    try { await api.saveAlloc(ch); setDraft((o) => Object.fromEntries(Object.entries(o).filter(([k]) => !(k in ch)))); toast(`Đã lưu ${Object.keys(ch).length} dòng`); } catch (e: any) { toast(errMsg(e), 'err'); } finally { setBusy(false); }
  }
  const areas = [...new Set(groups.map((x) => x.area))];
  return (
    <div className="space-y-3">
      {edit && auto.n > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-brand-200 bg-brand-50 p-3 text-sm">
          <Wand2 className="h-5 w-5 text-brand-600" /><p className="flex-1"><b>{auto.n} dòng</b> ({fmtMoney(auto.v)}) đã ghi sẵn tầng trong BOQ. App chia được ngay; nhãn nhiều tầng được chia đều.</p>
          <Button size="sm" loading={busy} disabled={n > 0} title={n ? 'Lưu hoặc bỏ thay đổi trước' : ''} onClick={() => save(auto.out)}>Chia tự động các dòng này</Button>
        </div>
      )}
      <div className="grid items-start gap-3 lg:grid-cols-[260px_minmax(0,1fr)]">
        <div className="card max-h-[75vh] overflow-y-auto p-2 text-sm">
          {areas.map((a) => <div key={a} className="mb-2">
            <p className="px-2 py-1 text-xs font-semibold uppercase text-slate-400">{a} · {fmtNum(done(d.lines.filter((x) => x.area === a)))}%</p>
            {[...new Set(groups.filter((x) => x.area === a).map((x) => x.sys))].map((s) => <div key={s}>
              <p className="px-2 pt-1.5 text-xs font-medium text-slate-600">{s}</p>
              {groups.filter((x) => x.area === a && x.sys === s).map((x) => { const p = done(x.lines); return (
                <button key={x.k} onClick={() => setCur(x.k)} className={clsx('flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left', g?.k === x.k ? 'bg-brand-50 text-brand-700' : 'hover:bg-slate-50')}>
                  <span className="flex-1">{x.gn}{x.lines.some((l) => draft[l.k]) && <span className="text-amber-600"> •</span>}</span>
                  <span className={clsx('text-xs', p >= 100 ? 'text-emerald-600' : p > 0 ? 'text-amber-600' : 'text-slate-400')}>{fmtNum(p)}%</span>
                </button>); })}
            </div>)}
          </div>)}
        </div>
        {g && <GroupEditor key={g.k} d={d} g={g} edit={edit} val={val} draft={draft} busy={busy} onSet={(ch) => setDraft((o) => ({ ...o, ...ch }))} onSave={() => save(draft)} onReset={() => setDraft({})} />}
      </div>
    </div>
  );
}

function GroupEditor({ d, g, edit, val, draft, busy, onSet, onSave, onReset }: {
  d: Data; g: { area: string; sys: string; gn: string; lines: Line[] }; edit: boolean; val: (x: Line) => QMap; draft: Record<string, QMap>; busy: boolean; onSet: (c: Record<string, QMap>) => void; onSave: () => void; onReset: () => void;
}) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [zero, setZero] = useState(false);
  const [met, setMet] = useState<keyof typeof METHODS>('even');
  const [where, setWhere] = useState('');
  const [like, setLike] = useState('');
  const A = d.tree.find((a) => a.name === g.area)!;
  const lines = g.lines.filter((x) => zero || B.amount(x) > 0);
  const cols = d.locs.filter((l) => l.area === g.area && (l.leaf || g.lines.some((x) => val(x)[l.id])));
  const n = Object.keys(draft).length;

  function targets(): Loc[] | null {
    const leaf = d.locs.filter((l) => l.area === g.area && l.leaf && l.kind !== 'area');
    if (!where.trim()) return leaf;
    const names = B.floorsOf(where, A.floors.length > 0 && A.floors.every((f) => /^B\d/.test(f.name)));
    where.split(/[,;]/).map((x) => x.trim().toLowerCase()).forEach((t) => { const f = A.floors.find((y) => y.name.toLowerCase() === t); if (f && !names.includes(f.name)) names.push(f.name); });
    const fs = names.map((x) => A.floors.find((f) => f.name.toLowerCase() === x.toLowerCase()));
    const miss = names.filter((_, i) => !fs[i]);
    if (miss.length || !fs.length) { toast(miss.length ? `Khu ${g.area} không có tầng: ${miss.join(', ')}` : 'Chưa hiểu danh sách tầng. VD: 5-8, 11-27, Mái', 'err'); return null; }
    return leaf.filter((l) => fs.some((f) => f!.id === l.id || f!.id === l.floor));
  }
  function apply() {
    const xs = (sel.size ? lines.filter((x) => sel.has(x.k)) : lines).filter((x) => x.qty > 0);
    const has = xs.filter((x) => B.sumQ(val(x)) > 0).length;
    let f: (x: Line) => QMap | null;
    if (met === 'label') f = (x) => B.splitByLabel(x, d.tree);
    else if (met === 'clear') f = () => ({});
    else if (met === 'common') f = (x) => ({ [A.id]: x.qty });
    else if (met === 'like') { const m = g.lines.find((x) => x.k === like), q = m && val(m); if (!q || !B.sumQ(q)) return toast('Chọn dòng mẫu đã được chia', 'err'); f = (x) => (x.k === like ? null : B.splitQty(x.qty, Object.entries(q).map(([id, w]) => ({ id, w })), x.unit)); }
    else {
      const t = targets(); if (!t) return;
      if (met === 'weight' && !t.some((l) => l.w > 0)) return toast('Các vị trí này chưa có hệ số. Nhập ở tab "Khu – tầng – zone"', 'err');
      // chia đều = đều theo TẦNG; tầng có zone thì phần của tầng chia tiếp cho các zone
      const per = (l: Loc) => t.filter((y) => (y.floor ?? y.id) === (l.floor ?? l.id)).length;
      const w = t.map((l) => ({ id: l.id, w: met === 'weight' ? l.w : 1 / per(l) }));
      f = (x) => B.splitQty(x.qty, w, x.unit);
    }
    const ch: Record<string, QMap> = {}; let skip = 0;
    xs.forEach((x) => { const r = f(x); if (r) ch[x.k] = r; else skip++; });
    if (!Object.keys(ch).length) return toast('Không có dòng nào áp dụng được', 'err');
    if (has && !confirm(`${has} dòng đã có phần chia sẽ bị thay. Tiếp tục?`)) return;
    onSet(ch); if (skip && met === 'label') toast(`${skip} dòng không có nhãn tầng, giữ nguyên`);
  }
  const put = (x: Line, id: string, t: string) => {
    const v = B.parseNum(t); if (v === null || v < 0) return toast(`"${t}" không phải số hợp lệ`, 'err');
    if (Math.abs(v - B.round(val(x)[id] ?? 0, 4)) < 1e-9) return;
    onSet({ [x.k]: { ...val(x), [id]: v } });
  };
  /** dán cả khối từ Excel: hàng = dòng BOQ, cột = vị trí */
  function paste(e: ClipboardEvent, r: number, c: number) {
    const t = e.clipboardData.getData('text'); if (!/[\t\n]/.test(t.trim())) return;
    e.preventDefault();
    const ch: Record<string, QMap> = {}; let bad = 0;
    t.replace(/\r/g, '').replace(/\n$/, '').split('\n').forEach((row, i) => { const x = lines[r + i]; if (!x) return; const m = { ...val(x) }; row.split('\t').forEach((s, j) => { const l = cols[c + j], v = B.parseNum(s); if (!l) return; if (v === null) bad++; else m[l.id] = v; }); ch[x.k] = m; });
    onSet(ch); toast(bad ? `Đã dán, bỏ qua ${bad} ô không phải số` : `Đã dán ${Object.keys(ch).length} dòng`, bad ? 'err' : 'ok');
  }
  return (
    <div className="card min-w-0">
      <div className="space-y-2 border-b border-slate-100 p-3">
        <div className="flex flex-wrap items-center gap-2"><p className="flex-1 font-semibold">{g.gn}<span className="font-normal text-slate-500"> · {g.area} · {fmtMoney(g.lines.reduce((s, x) => s + B.amount(x), 0))}</span></p>
          <label className="flex items-center gap-1.5 text-xs text-slate-500"><input type="checkbox" className="accent-brand-600" checked={zero} onChange={(e) => setZero(e.target.checked)} />Hiện dòng giá trị 0</label>
          {n > 0 && <><Button size="sm" variant="secondary" onClick={onReset}><Undo2 className="h-3.5 w-3.5" />Bỏ thay đổi</Button><Button size="sm" loading={busy} onClick={onSave}><Save className="h-3.5 w-3.5" />Lưu {n} dòng</Button></>}
        </div>
        {edit && <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-500">{sel.size ? `${sel.size} dòng đã chọn:` : 'Cả nhóm:'}</span>
          <select aria-label="Cách chia" className="input w-auto" value={met} onChange={(e) => setMet(e.target.value as any)}>{Object.entries(METHODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          {(met === 'even' || met === 'weight') && <input aria-label="Các tầng" className="input w-56" placeholder="Tất cả tầng, hoặc: 5-8, 11-27, Mái" value={where} onChange={(e) => setWhere(e.target.value)} />}
          {met === 'like' && <select aria-label="Dòng mẫu" className="input w-64" value={like} onChange={(e) => setLike(e.target.value)}><option value="">— Dòng mẫu —</option>{g.lines.filter((x) => B.sumQ(val(x)) > 0).map((x) => <option key={x.k} value={x.k}>{x.desc.slice(0, 60)}</option>)}</select>}
          <Button size="sm" onClick={apply}>Áp dụng</Button>
          <span className="text-xs text-slate-400">hoặc gõ / dán từ Excel vào bảng</span>
        </div>}
      </div>
      <div className="max-h-[65vh] overflow-auto">
        <table className="border-separate border-spacing-0 text-xs tabular-nums">
          <thead><tr className="[&>th]:sticky [&>th]:top-0 [&>th]:z-20 [&>th]:border-b [&>th]:border-slate-200 [&>th]:bg-slate-50 [&>th]:px-2 [&>th]:py-2">
            <th className="!left-0 !z-30 min-w-[290px] text-left"><label className="flex items-center gap-2"><input type="checkbox" className="accent-brand-600" checked={sel.size > 0 && sel.size === lines.length} onChange={(e) => setSel(new Set(e.target.checked ? lines.map((x) => x.k) : []))} />Dòng BOQ</label></th>
            <th className="text-right">KL hợp đồng</th><th className="text-right">Còn chưa chia</th>{cols.map((l) => <th key={l.id} className="min-w-[58px] text-center" title={l.name}>{l.short}</th>)}
          </tr></thead>
          <tbody>{lines.map((x, r) => { const m = val(x), rest = B.round(x.qty - B.sumQ(m), 4); return (
            <tr key={x.k} className={clsx('[&>td]:border-b [&>td]:border-slate-100', draft[x.k] ? '[&>td]:bg-amber-50' : '[&>td]:bg-white')}>
              <td className="sticky left-0 z-10 w-[290px] px-2 py-1"><label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 accent-brand-600" checked={sel.has(x.k)} onChange={() => setSel((o) => { const s = new Set(o); s.has(x.k) ? s.delete(x.k) : s.add(x.k); return s; })} />
                <span title={[x.desc, x.spec, x.model].filter(Boolean).join('\n')}><span className="line-clamp-2">{x.desc}{x.bs && <Badge className="ml-1 bg-violet-100 text-violet-700">BS</Badge>}</span><span className="text-slate-400">{[x.loc, fmtMoney(B.amount(x))].filter(Boolean).join(' · ')}</span></span></label></td>
              <td className="whitespace-nowrap px-2 text-right">{fmtNum(x.qty)} {x.unit}</td>
              <td className={clsx('whitespace-nowrap px-2 text-right font-medium', rest < -B.EPS ? 'text-rose-600' : rest > B.EPS ? 'text-amber-600' : 'text-emerald-600')}>{Math.abs(rest) <= B.EPS ? '✓' : fmtNum(rest)}</td>
              {cols.map((l, c) => <td key={l.id} className="p-0.5">{edit && x.qty > 0
                ? <input key={m[l.id] ?? 0} aria-label={`${x.desc.slice(0, 40)} – ${l.short}`} inputMode="decimal" defaultValue={B.fmtQ(m[l.id])} onPaste={(e) => paste(e, r, c)} onFocus={(e) => e.target.select()} onBlur={(e) => put(x, l.id, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} className="w-14 rounded border border-transparent bg-transparent px-1 py-1 text-right hover:border-slate-300 focus:border-brand-500 focus:bg-white focus:outline-none" />
                : <span className="block px-1 text-right">{B.fmtQ(m[l.id])}</span>}</td>)}
            </tr>); })}</tbody>
        </table>
      </div>
    </div>
  );
}

// ===================== KHU – TẦNG – ZONE =====================
function LocTab({ api, d, edit, setDirty }: Ctx & { setDirty: (v: boolean) => void }) {
  const [tree, setTree] = useState<Area[]>(d.tree);
  const [aId, setA] = useState(d.tree[0]?.id ?? '');
  const [zs, setZs] = useState(''); const [zf, setZf] = useState(''); const [nf, setNf] = useState('');
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(tree) !== JSON.stringify(d.tree);
  useEffect(() => setTree(d.tree), [d.meta?.tree]);
  useEffect(() => setDirty(dirty), [dirty]);
  const A = tree.find((a) => a.id === aId) ?? tree[0];
  const used = useMemo(() => { const s = new Set<string>(); Object.values(d.alloc).forEach((m) => Object.keys(m).forEach((k) => s.add(k))); [...Object.keys(d.prog), ...Object.keys(B.payPct(d.pays))].forEach((k) => s.add(k.split('|')[0])); return s; }, [d]);
  const setF = (fs: Area['floors']) => setTree(tree.map((a) => (a.id === A.id ? { ...a, floors: fs } : a)));
  const nextId = (pre: string, ids: string[]) => { let i = 1; while (ids.includes(pre + i)) i++; return pre + i; };
  const hasW = (v: string) => { const n = B.parseNum(v); return n && n > 0 ? n : undefined; };
  function addZones() {
    const names = [...new Set(zs.split(/[,;]/).map((x) => x.trim()).filter(Boolean))]; if (!names.length) return toast('Nhập tên zone, VD: A, B, C', 'err');
    const want = zf.trim() ? B.floorsOf(zf, A.floors.every((f) => /^B\d/.test(f.name))) : A.floors.map((f) => f.name);
    let n = 0;
    setF(A.floors.map((f) => { if (!want.some((w) => w.toLowerCase() === f.name.toLowerCase())) return f; n++; const z = [...(f.zones ?? [])]; names.forEach((x) => { if (!z.some((y) => y.name === x)) z.push({ id: nextId(f.id + 'z', z.map((y) => y.id)), name: x }); }); return { ...f, zones: z }; }));
    toast(n ? `Đã thêm zone cho ${n} tầng – bấm Lưu` : 'Không có tầng nào khớp', n ? 'ok' : 'err');
  }
  async function save() { setBusy(true); try { await api.saveTree(tree); toast('Đã lưu khu – tầng – zone'); } catch (e: any) { toast(errMsg(e), 'err'); } finally { setBusy(false); } }
  const del = (id: string, fn: () => void) => (used.has(id) ? toast('Vị trí này đã có số liệu, không xóa được', 'err') : fn());
  if (!A) return null;
  return (
    <div className="card">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        {tree.map((a) => <button key={a.id} onClick={() => setA(a.id)} className={clsx('rounded-full border px-3 py-1 text-sm', a.id === A.id ? 'border-brand-500 bg-brand-50 font-medium' : 'border-slate-200')}>{a.name} ({a.floors.length} tầng)</button>)}
        <span className="flex-1" />
        {edit && dirty && <><Button size="sm" variant="secondary" onClick={() => setTree(d.tree)}><Undo2 className="h-3.5 w-3.5" />Bỏ thay đổi</Button><Button size="sm" loading={busy} onClick={save}><Save className="h-3.5 w-3.5" />Lưu</Button></>}
      </div>
      <p className="px-4 pt-3 text-xs text-slate-500">Danh sách tầng được gợi ý từ nhãn trong BOQ. <b>Hệ số</b> dùng cho cách chia "Theo hệ số": nhập diện tích sàn, số căn hoặc số đầu phun… miễn cùng một loại cho mọi tầng. Tầng có zone thì nhập hệ số cho từng zone.</p>
      {edit && <div className="flex flex-wrap items-end gap-2 px-4 py-3 text-sm">
        <div><label className="label">Thêm zone</label><input className="input w-40" placeholder="A, B, C" value={zs} onChange={(e) => setZs(e.target.value)} /></div>
        <div><label className="label">Cho các tầng</label><input className="input w-52" placeholder="Tất cả, hoặc: 3-8, 11-27" value={zf} onChange={(e) => setZf(e.target.value)} /></div>
        <Button size="sm" variant="secondary" className="mb-0.5" onClick={addZones}><Plus className="h-3.5 w-3.5" />Thêm zone</Button>
        <div className="ml-4"><label className="label">Thêm tầng</label><input className="input w-32" placeholder="VD: Lửng" value={nf} onChange={(e) => setNf(e.target.value)} /></div>
        <Button size="sm" variant="secondary" className="mb-0.5" onClick={() => { const v = nf.trim(); if (!v) return; if (A.floors.some((f) => f.name === v)) return toast('Tầng đã có', 'err'); setF([...A.floors, { id: nextId(A.id + 'f', A.floors.map((f) => f.id)), name: v }]); setNf(''); }}><Plus className="h-3.5 w-3.5" />Thêm tầng</Button>
      </div>}
      <div className="max-h-[60vh] overflow-auto"><table className="w-full text-sm">
        <thead className="sticky top-0 bg-white"><tr><th className="th w-28">Tầng</th><th className="th w-32">Hệ số</th><th className="th">Zone (tên · hệ số)</th><th className="th w-10" /></tr></thead>
        <tbody className="divide-y divide-slate-100">{A.floors.map((f) => { const set = (p: Partial<typeof f>) => setF(A.floors.map((y) => (y.id === f.id ? { ...y, ...p } : y))); return (
          <tr key={f.id}><td className="td font-medium">{f.name}</td>
            <td className="td">{f.zones?.length ? <span className="text-xs text-slate-400">theo zone</span> : <input key={f.w} disabled={!edit} aria-label={`Hệ số ${f.name}`} className="input !py-1 w-24" defaultValue={B.fmtQ(f.w)} onBlur={(e) => set({ w: hasW(e.target.value) })} />}</td>
            <td className="td"><div className="flex flex-wrap gap-2">{f.zones?.map((z) => <span key={z.id} className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-0.5">{z.name}<input key={z.w} disabled={!edit} aria-label={`Hệ số ${f.name} ${z.name}`} placeholder="hệ số" className="w-16 rounded border border-slate-200 px-1 text-right text-xs" defaultValue={B.fmtQ(z.w)} onBlur={(e) => set({ zones: f.zones!.map((y) => (y.id === z.id ? { ...y, w: hasW(e.target.value) } : y)) })} />
              {edit && <button title="Xóa zone" className="text-slate-400 hover:text-rose-600" onClick={() => del(z.id, () => set({ zones: f.zones!.filter((y) => y.id !== z.id) }))}><X className="h-3.5 w-3.5" /></button>}</span>)}</div></td>
            <td className="td">{edit && <button title="Xóa tầng" className="text-slate-400 hover:text-rose-600" onClick={() => ([f.id, ...(f.zones ?? []).map((z) => z.id)].some((i) => used.has(i)) ? toast('Tầng này đã có số liệu, không xóa được', 'err') : setF(A.floors.filter((y) => y.id !== f.id)))}><Trash2 className="h-4 w-4" /></button>}</td></tr>); })}</tbody>
      </table></div>
    </div>
  );
}

// ===================== KẾ HOẠCH =====================
function PlanTab({ api, d, edit, setDirty }: Ctx & { setDirty: (v: boolean) => void }) {
  const [area, setArea] = useState(d.tree[0]?.name ?? '');
  const sysL = [...new Set(d.lines.filter((x) => x.area === area).map((x) => x.sys))];
  const [sys0, setSys] = useState('');
  const sys = sysL.includes(sys0) ? sys0 : sysL[0] ?? '';
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [from, setFrom] = useState(todayStr()); const [len, setLen] = useState('14'); const [gap, setGap] = useState('7'); const [down, setDown] = useState(false);
  const [busy, setBusy] = useState(false);
  const n = Object.keys(draft).length; useEffect(() => setDirty(n > 0), [n]);
  const plan = { ...d.plan, ...draft }, td = todayStr();
  const key = (l: Loc) => B.cellKey(l.id, sys);
  const rows = d.locs.filter((l) => l.area === area && (d.cv[key(l)] ?? 0) > 0);
  function roll() {
    const L = Math.round(Number(len)), g = Math.round(Number(gap)); if (!from || !(L > 0) || !(g >= 0)) return toast('Nhập ngày bắt đầu, số ngày mỗi tầng (> 0) và số ngày cách nhau', 'err');
    const seq = rows.filter((l) => l.kind !== 'area'), fl = [...new Set(seq.map((l) => l.floor ?? l.id))]; if (down) fl.reverse();
    if (!fl.length) return toast('Hệ này chưa chia theo tầng', 'err');
    setDraft((o) => ({ ...o, ...Object.fromEntries(seq.map((l) => { const s = addDays(from, fl.indexOf(l.floor ?? l.id) * g); return [key(l), `${s};${addDays(s, L - 1)}`]; })) }));
  }
  const setD = (k: string, i: 0 | 1, v: string) => { const p = (plan[k] ?? ';').split(';'); p[i] = v; setDraft((o) => ({ ...o, [k]: p.join(';') })); };
  async function save() {
    const bad = Object.values(draft).find((v) => { const [a, b] = v.split(';'); return !!a !== !!b || (a && b && a > b); });
    if (bad) return toast('Có vị trí thiếu ngày hoặc ngày kết thúc trước ngày bắt đầu', 'err');
    setBusy(true); try { await api.savePlan(draft); setDraft({}); toast('Đã lưu kế hoạch'); } catch (e: any) { toast(errMsg(e), 'err'); } finally { setBusy(false); }
  }
  return (
    <div className="space-y-4">
      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
          <select aria-label="Khu" className="input w-auto" value={area} onChange={(e) => setArea(e.target.value)}>{d.tree.map((a) => <option key={a.id}>{a.name}</option>)}</select>
          <select aria-label="Hệ" className="input w-auto" value={sys} onChange={(e) => setSys(e.target.value)}>{sysL.map((s) => <option key={s}>{s}</option>)}</select>
          <span className="flex-1" />
          {n > 0 && <><Button size="sm" variant="secondary" onClick={() => setDraft({})}><Undo2 className="h-3.5 w-3.5" />Bỏ thay đổi</Button><Button size="sm" loading={busy} onClick={save}><Save className="h-3.5 w-3.5" />Lưu kế hoạch</Button></>}
        </div>
        {edit && rows.length > 0 && <div className="flex flex-wrap items-end gap-2 border-b border-slate-100 p-3 text-sm">
          <div><label className="label">Tầng đầu tiên bắt đầu</label><input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div><label className="label">Số ngày mỗi tầng</label><input type="number" className="input w-28" value={len} onChange={(e) => setLen(e.target.value)} /></div>
          <div><label className="label">Tầng sau cách (ngày)</label><input type="number" className="input w-32" value={gap} onChange={(e) => setGap(e.target.value)} /></div>
          <label className="mb-2 flex items-center gap-1.5"><input type="checkbox" className="accent-brand-600" checked={down} onChange={(e) => setDown(e.target.checked)} />Làm từ trên xuống</label>
          <Button size="sm" className="mb-1" onClick={roll}><Wand2 className="h-3.5 w-3.5" />Xếp lịch cuốn chiếu</Button>
        </div>}
        {!rows.length ? <EmptyState icon={CalendarRange} title="Hệ này chưa được chia theo vị trí" desc="Chia khối lượng ở tab Bóc tách trước, sau đó đặt ngày cho từng tầng." /> : (
          <div className="max-h-[50vh] overflow-auto"><table className="w-full text-sm tabular-nums"><thead className="sticky top-0 bg-white shadow-sm"><tr><th className="th">Vị trí</th><th className="th text-right">Giá trị</th><th className="th">Bắt đầu</th><th className="th">Kết thúc</th><th className="th text-right">Kế hoạch đến nay</th><th className="th text-right">Đã thực hiện</th><th className="th">Tình trạng</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{rows.map((l) => { const k = key(l), v = d.cv[k], [a, b] = (plan[k] ?? '').split(';'), kh = B.planPct(plan[k], td) * 100, th = B.doneAt(d.prog[k], td);
              const st = th >= 100 ? ['Đã xong', 'bg-emerald-100 text-emerald-700'] : !a || !b ? ['Chưa có kế hoạch', 'bg-slate-100 text-slate-600'] : td < a ? ['Chưa đến', 'bg-slate-100 text-slate-600'] : kh - th > 10 ? [td > b ? 'Quá hạn, chưa xong' : 'Chậm so kế hoạch', 'bg-rose-100 text-rose-700'] : ['Đúng kế hoạch', 'bg-blue-100 text-blue-700'];
              return <tr key={l.id} className={clsx(draft[k] !== undefined && 'bg-amber-50')}><td className="td">{l.kind === 'area' ? 'Chung toàn khu' : l.short}</td><td className="td text-right">{fmtMoney(v)}</td>
                {([0, 1] as const).map((i) => <td key={i} className="td !py-1.5">{edit ? <input type="date" aria-label={`${l.short} ${i ? 'kết thúc' : 'bắt đầu'}`} className="input !py-1 w-36" value={(i ? b : a) ?? ''} onChange={(e) => setD(k, i, e.target.value)} /> : fmtDate(i ? b : a)}</td>)}
                <td className="td text-right">{fmtNum(Math.round(kh * 10) / 10)}%</td><td className="td text-right">{fmtNum(th)}%</td><td className="td"><Badge className={st[1]}>{st[0]}</Badge></td></tr>; })}</tbody></table></div>)}
      </div>
    </div>
  );
}

// ===================== LƯỚI % THEO TẦNG × HỆ (dùng cho Thực hiện và Thanh toán) =====================
function PctGrid({ d, edit, val, sub, dirty, max, onSet, extra }: {
  d: Data; edit: boolean; val: (k: string) => number; sub?: (k: string) => ReactNode; dirty: (k: string) => boolean; max: (k: string) => number; onSet: (ch: QMap) => void; extra?: ReactNode;
}) {
  const [area, setArea] = useState(d.tree[0]?.name ?? '');
  const [where, setWhere] = useState(''); const [bs, setBs] = useState(''); const [bp, setBp] = useState('100');
  const A = d.tree.find((a) => a.name === area), sys = [...new Set(d.lines.filter((x) => x.area === area).map((x) => x.sys))];
  const has = (l: Loc) => sys.some((s) => d.cv[B.cellKey(l.id, s)] > 0);
  const locs = d.locs.filter((l) => l.area === area && has(l)), rows = [...locs.filter((l) => l.kind !== 'area')].reverse().concat(locs.filter((l) => l.kind === 'area'));
  function bulk() {
    const v = B.parseNum(bp); if (v === null || v < 0 || v > 100) return toast('Nhập % từ 0 đến 100', 'err');
    let ls = rows;
    if (where.trim()) {
      const want = [...B.floorsOf(where, !!A?.floors.length && A.floors.every((f) => /^B\d/.test(f.name))), ...where.split(/[,;]/).map((x) => x.trim())].map((x) => x.toLowerCase());
      const fs = A?.floors.filter((f) => want.includes(f.name.toLowerCase())).map((f) => f.id) ?? [];
      ls = rows.filter((l) => fs.includes(l.floor ?? l.id) || (l.kind === 'area' && want.includes('chung')));
      if (!ls.length) return toast('Không thấy tầng nào khớp. VD: 1-10, 12, Mái', 'err');
    }
    const ch: QMap = {}; ls.forEach((l) => sys.filter((s) => !bs || s === bs).forEach((s) => { const k = B.cellKey(l.id, s); if (d.cv[k] > 0) ch[k] = Math.min(v, max(k)); }));
    onSet(ch);
  }
  const put = (k: string, el: HTMLInputElement) => { const v = B.parseNum(el.value), m = max(k); if (v === null || v < 0 || v > m + 1e-6) { toast(v !== null && v > m ? `Tối đa còn ${fmtNum(m)}%` : 'Nhập % từ 0 đến 100', 'err'); el.value = B.fmtQ(val(k)); return; } if (Math.abs(v - val(k)) > 1e-9) onSet({ [k]: v }); };
  if (!Object.keys(d.cv).length) return <div className="card"><EmptyState icon={Grid3x3} title="Chưa chia giá trị theo tầng" desc="Chia khối lượng ở tab Bóc tách trước, sau đó mới cập nhật được theo tầng." /></div>;
  return (
    <div className="card">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3 text-sm">
        <select aria-label="Khu" className="input w-auto" value={area} onChange={(e) => { setArea(e.target.value); setBs(''); }}>{d.tree.map((a) => <option key={a.id}>{a.name}</option>)}</select>
        {edit && <><span className="ml-2 text-slate-500">Điền nhanh:</span><input aria-label="Các tầng" className="input w-44" placeholder="Mọi tầng, hoặc 1-10, Mái" value={where} onChange={(e) => setWhere(e.target.value)} />
          <select aria-label="Hệ" className="input w-auto" value={bs} onChange={(e) => setBs(e.target.value)}><option value="">Mọi hệ</option>{sys.map((s) => <option key={s}>{s}</option>)}</select>
          <span className="flex items-center gap-1"><input aria-label="Phần trăm" className="input !w-16 text-right" value={bp} onChange={(e) => setBp(e.target.value)} />%</span><Button size="sm" variant="secondary" onClick={bulk}>Điền</Button></>}
        <span className="flex-1" />{extra}
      </div>
      <div className="max-h-[62vh] overflow-auto"><table className="w-full text-sm tabular-nums">
        <thead className="sticky top-0 z-10 bg-white shadow-sm"><tr><th className="th">Vị trí</th>{sys.map((s) => <th key={s} className="th !whitespace-normal text-right">{s}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">{rows.map((l) => <tr key={l.id}><td className="td !py-1.5 font-medium">{l.kind === 'area' ? 'Chung toàn khu' : l.short}</td>{sys.map((s) => { const k = B.cellKey(l.id, s), v = val(k); return (
          <td key={s} className={clsx('px-3 py-1 text-right', dirty(k) && 'bg-amber-50')} title={d.cv[k] ? `Giá trị: ${fmtMoney(d.cv[k])}` : ''}>{d.cv[k] > 0 && <span className="inline-flex items-center gap-2">{sub && <span className="text-xs text-slate-400">{sub(k)}</span>}
            {edit ? <input key={v} aria-label={`${l.short} – ${s}`} inputMode="decimal" defaultValue={B.fmtQ(v)} placeholder="0" onFocus={(e) => e.target.select()} onBlur={(e) => put(k, e.target)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} className={clsx('w-16 rounded border border-slate-200 px-1.5 py-1 text-right focus:border-brand-500 focus:outline-none', v >= 99.95 && 'bg-emerald-50 text-emerald-700')} /> : <b className="w-14">{fmtNum(v)}</b>}%</span>}</td>); })}</tr>)}</tbody></table></div>
    </div>
  );
}

// ===================== THỰC HIỆN =====================
function ProgTab({ api, d, edit, setDirty }: Ctx & { setDirty: (v: boolean) => void }) {
  const [date, setDate] = useState(todayStr());
  const [draft, setDraft] = useState<QMap>({});
  const [busy, setBusy] = useState(false);
  const n = Object.keys(draft).length; useEffect(() => setDirty(n > 0), [n]);
  const val = (k: string) => draft[k] ?? B.doneAt(d.prog[k], date);
  async function save() { setBusy(true); try { await api.saveProg(Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, B.setDone(d.prog[k], date, v)]))); setDraft({}); toast(`Đã lưu % thực hiện đến ${fmtDate(date)}`); } catch (e: any) { toast(errMsg(e), 'err'); } finally { setBusy(false); } }
  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-center gap-3 p-3 text-sm"><label className="flex items-center gap-2">Khối lượng thực hiện đến ngày<input aria-label="Đến ngày" type="date" max={todayStr()} disabled={n > 0} className="input w-40" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
        <span className="flex-1 text-xs text-slate-500">Nhập % <b>lũy kế</b> đã làm được của từng tầng. Mỗi ngày cập nhật được giữ lại để báo cáo theo tháng. "KH" là kế hoạch đến ngày đó.</span>
        {n > 0 && <><Button size="sm" variant="secondary" onClick={() => setDraft({})}><Undo2 className="h-3.5 w-3.5" />Bỏ thay đổi</Button><Button size="sm" loading={busy} onClick={save}><Save className="h-3.5 w-3.5" />Lưu {n} ô</Button></>}</div>
      <PctGrid d={d} edit={edit} val={val} dirty={(k) => k in draft} max={() => 100} onSet={(c) => setDraft((o) => ({ ...o, ...c }))}
        sub={(k) => { const kh = Math.round(B.planPct(d.plan[k], date) * 100); return /^\d.*;\d/.test(d.plan[k] ?? '') ? <span className={clsx(kh - val(k) > 10 && 'text-rose-600')}>KH {kh}%</span> : null; }} />
    </div>
  );
}

// ===================== THANH TOÁN (ghi nhận để theo dõi) =====================
function PayTab(ctx: Ctx & { setDirty: (v: boolean) => void; leave: (go: () => void) => void }) {
  const { api, d, edit, rep } = ctx;
  const [open, setOpen] = useState(''); const [busy, setBusy] = useState(false);
  const p = d.pays.find((x) => x.id === open);
  if (p) return <PayEditor key={p.id} {...ctx} p={p} onBack={() => ctx.leave(() => setOpen(''))} />;
  async function add() { const no = Math.max(0, ...d.pays.map((x) => x.no)) + 1; setBusy(true); try { const r = await api.addPayDoc({ no, name: `Đợt ${no}`, date: todayStr(), c: '', amt: 0, apprValue: 0, paidValue: 0, paidDate: '', note: '' }); setOpen(r.id); } catch (e: any) { toast(errMsg(e), 'err'); } finally { setBusy(false); } }
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2"><p className="flex-1 text-sm text-slate-500">Ghi nhận các đợt thanh toán đã phát sinh để theo dõi và báo cáo. Bấm vào một đợt để xem hoặc cập nhật.</p>{edit && <Button loading={busy} onClick={add}><Plus className="h-4 w-4" />Thêm đợt</Button>}</div>
      <PayTable s={rep} onOpen={(i) => setOpen([...d.pays].sort((a, b) => a.date.localeCompare(b.date) || a.no - b.no)[i].id)} />
    </div>
  );
}
function PayEditor({ api, d, edit, p, onBack, setDirty }: Ctx & { p: Pay; onBack: () => void; setDirty: (v: boolean) => void }) {
  const [c, setC] = useState<QMap>(() => B.dec(p.c));
  const [f, setF] = useState({ name: p.name, date: p.date, amt: p.amt ?? 0, apprValue: p.apprValue ?? 0, paidValue: p.paidValue ?? 0, paidDate: p.paidDate ?? '', note: p.note ?? '' });
  const [ch, setCh] = useState(false); const [busy, setBusy] = useState(false);
  useEffect(() => setDirty(ch), [ch]);
  const other = useMemo(() => B.payPct(d.pays.filter((x) => x.id !== p.id)), [d.pays, p.id]);
  const grid = Object.values(c).some((v) => v > 0), V = B.payAmount({ c: B.enc(c), amt: f.amt }, d.cv);
  const set = (x: Partial<typeof f>) => { setF({ ...f, ...x }); setCh(true); };
  const max = (k: string) => Math.max(0, B.round(100 - (other[k] ?? 0), 2));
  function fromDone() { const o: QMap = {}; for (const k in d.cv) { const v = B.round(B.doneAt(d.prog[k], f.date) - (other[k] ?? 0), 2); if (v > 0) o[k] = v; } if (!Object.keys(o).length) return toast(`Đến ${fmtDate(f.date)} không có phần đã làm nào chưa thanh toán`, 'err'); if (grid && !confirm('Thay các % đang nhập của đợt này?')) return; setC(o); setCh(true); }
  async function save() {
    if (!f.date) return toast('Nhập ngày của đợt', 'err');
    setBusy(true); try { await api.savePay(p.id, { ...f, name: f.name.trim() || p.name, c: B.enc(c) }); setCh(false); toast('Đã lưu'); } catch (e: any) { toast(errMsg(e), 'err'); } finally { setBusy(false); }
  }
  async function del() { if (!confirm(`Xóa ${p.name}?`)) return; try { await api.delPay(p.id); setDirty(false); toast('Đã xóa'); } catch (e: any) { toast(errMsg(e), 'err'); } }
  const money = (k: 'amt' | 'apprValue' | 'paidValue', label: string) => <div><label className="label">{label}</label><input key={f[k]} aria-label={label} disabled={!edit} className="input text-right" defaultValue={f[k] ? fmtNum(f[k]) : ''} onBlur={(e) => { const v = B.parseNum(e.target.value); if (v === null || v < 0) return toast('Số tiền không hợp lệ', 'err'); if (v !== f[k]) set({ [k]: v }); }} /></div>;
  const text = (k: 'name' | 'date' | 'paidDate' | 'note', label: string, type = 'text') => <div><label className="label">{label}</label><input type={type} aria-label={label} disabled={!edit} className="input" value={f[k]} onChange={(e) => set({ [k]: e.target.value })} /></div>;
  return (
    <div className="space-y-3">
      <div className="card space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2"><button onClick={onBack} className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft className="h-4 w-4" />Các đợt</button><b className="flex-1">{p.name}</b>
          {edit && <Button size="sm" variant="ghost" className="text-rose-600" onClick={del}><Trash2 className="h-3.5 w-3.5" />Xóa</Button>}{edit && <Button size="sm" disabled={!ch} loading={busy} onClick={save}><Save className="h-3.5 w-3.5" />Lưu</Button>}</div>
        <div className="grid gap-3 sm:grid-cols-4">{text('name', 'Tên đợt')}{text('date', 'Ngày', 'date')}
          {grid ? <div><label className="label">Giá trị đợt (theo bảng dưới)</label><p className="input bg-slate-50 text-right font-semibold">{fmtMoney(V)}</p></div> : money('amt', 'Giá trị đợt (đ)')}{text('note', 'Ghi chú')}
          {money('apprValue', 'Chủ đầu tư duyệt (đ)')}{money('paidValue', 'Đã nhận (đ)')}{text('paidDate', 'Ngày nhận tiền', 'date')}</div>
        <p className="text-xs text-slate-500">Biết đợt này thanh toán cho tầng nào thì nhập % ở bảng dưới để báo cáo được theo tầng. Chưa biết thì chỉ cần nhập giá trị đợt.</p>
      </div>
      <PctGrid d={d} edit={edit} val={(k) => c[k] ?? 0} dirty={() => false} max={max} onSet={(x) => { setC((o) => ({ ...o, ...x })); setCh(true); }}
        sub={(k) => (other[k] ? `đợt khác ${fmtNum(other[k])}%` : null)} extra={edit && <Button size="sm" variant="secondary" onClick={fromDone}><Wand2 className="h-3.5 w-3.5" />Lấy theo phần đã thực hiện</Button>} />
    </div>
  );
}

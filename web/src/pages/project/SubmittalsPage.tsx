import { useMemo, useState } from 'react';
import { addDoc, arrayUnion, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import clsx from 'clsx';
import { AlertTriangle, CheckCircle2, FileCheck2, History, Pencil, Plus, Printer, Search, Send, Trash2, Undo2, XCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { itemsCol, useItems } from '../../lib/hooks';
import { can } from '../../lib/permissions';
import { fmtDate, fmtDateTime, fmtMoney, fmtNum } from '../../lib/format';
import { SYSTEMS } from '../../config/modules';
import { roleDef } from '../../config/roles';
import { companyNow } from '../../lib/company';
import { esc } from '../../lib/print';
import { printDoc } from '../../lib/printDoc';
import { todayStr } from '../../lib/schedule';
import type { Project } from '../../lib/types';
import {
  CHECK, CHECKS, FINAL, grpDef, lastRound, lateInfo, LG, normalize, PHASES, phaseOf, respDateOf, revLabel, ST, ST_COLOR, statusesOf, stLabel, subDateOf,
  SUB_GROUPS, SUBMIT_TO, type GroupKey, type Round, type Sub,
} from '../../lib/submittals';
import { FieldInput, FileList } from '../../components/FieldInput';
import { Avatar, Badge, Button, EmptyState, Modal, Spinner, toast } from '../../components/ui';

const MOD = 'records';
/** người phụ trách hồ sơ = người lập / đẩy hồ sơ lên */
const ownerOf = (r: Partial<Sub>) => r.assignee || r.createdBy || '';
const h = (by: string, action: string, note = '') => ({ at: new Date().toISOString(), by, action, note });

/** Nhóm hiển thị ở tab "Đệ trình & trình duyệt"; nhóm Khối lượng & thanh toán nằm ở tab "Nghiệm thu & thanh toán" (QcPaymentPage) */
export const SUBMITTAL_TAB_GROUPS: GroupKey[] = ['phaply', 'detrinh', 'nghiemthu'];

export default function SubmittalsPage({ project, groups = SUBMITTAL_TAB_GROUPS, title = 'ĐỆ TRÌNH & TRÌNH DUYỆT' }: { project: Project; groups?: GroupKey[]; title?: string }) {
  const GS = SUB_GROUPS.filter((g) => groups.includes(g.key));
  const { profile, perms, users } = useAuth();
  const { items } = useItems(project.id, MOD);
  const [grp, setGrp] = useState<GroupKey>(groups.includes('detrinh') ? 'detrinh' : groups[0]);
  const [st, setSt] = useState('');
  const [sub, setSub] = useState('');
  const [sys, setSys] = useState('');
  const [q, setQ] = useState('');
  const [onlyLate, setOnlyLate] = useState(false);
  const [form, setForm] = useState<Partial<Sub> | null>(null);
  const [openId, setOpenId] = useState('');
  const canCreate = can(profile, project, perms, MOD, 'create');
  const today = todayStr();

  const all = useMemo(() => (items ?? []).map(normalize), [items]);
  const G = grpDef(grp);
  const inGrp = all.filter((r) => r.grp === grp);
  const list = inGrp
    .filter((r) => (!st || r.status === st) && (!sub || r.sub === sub) && (!sys || r.sys === sys) && (!onlyLate || lateInfo(r, today)))
    .filter((r) => !q || [r.no, r.name, r.sys, r.loc, r.to, r.comment, r.note, r.period, users[ownerOf(r)]?.displayName, ...(r.rounds ?? []).map((x) => `${x.comment ?? ''} ${x.fixNote ?? ''}`)].join(' ').toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => statusesOf(grp).indexOf(a.status) - statusesOf(grp).indexOf(b.status) || String(b.no ?? '').localeCompare(String(a.no ?? ''), 'vi', { numeric: true }));
  const open = all.find((r) => r.id === openId);
  const legal = grp === 'phaply';
  const subs = legal ? [] : [...new Set([...G.subs, ...inGrp.map((r) => r.sub).filter(Boolean) as string[]])];

  if (!items) return <Spinner />;

  function printReport() {
    const rows = (gk: GroupKey) => all.filter((r) => r.grp === gk).sort((a, b) => String(a.no ?? '').localeCompare(String(b.no ?? ''), 'vi', { numeric: true }));
    const sum = `<table class="t"><tr><th>Nhóm hồ sơ</th>${PHASES.map((s) => `<th>${esc(s)}</th>`).join('')}<th>Tổng</th><th>Quá hạn</th></tr>
      ${GS.map((g) => { const xs = rows(g.key); return `<tr><td>${esc(g.label)}</td>${PHASES.map((_, i) => `<td class="c">${xs.filter((r) => phaseOf(r) === i).length || ''}</td>`).join('')}<td class="c"><b>${xs.length}</b></td><td class="c" style="color:#b00">${xs.filter((r) => lateInfo(r, today)).length || ''}</td></tr>`; }).join('')}</table>`;
    const detail = GS.map((g, gi) => { const xs = rows(g.key); return `<h2>${gi + 2}. ${esc(g.label)} (${xs.length})</h2>${xs.length ? `<table class="t"><tr><th style="width:18mm">Số</th>${g.subs.length ? '<th style="width:22mm">Loại</th>' : ''}<th>Tên hồ sơ</th><th style="width:22mm">Hệ</th><th style="width:12mm">Lần</th><th style="width:20mm">Trình cho</th><th style="width:19mm">Ngày trình</th><th style="width:19mm">Phản hồi</th><th style="width:30mm">Trạng thái</th><th style="width:48mm">Ý kiến / ghi chú</th></tr>
      ${xs.map((r) => { const late = lateInfo(r, today); return `<tr><td>${esc(r.no)}</td>${g.subs.length ? `<td>${esc(r.sub)}</td>` : ''}<td>${esc(r.name)}${g.key === 'thanhtoan' && r.value ? `<br><i>Đề nghị: ${esc(fmtMoney(r.value))}${r.apprValue ? ' · Duyệt: ' + esc(fmtMoney(r.apprValue)) : ''}</i>` : ''}</td><td>${esc(r.sys)}</td><td class="c">${esc(revLabel(r).replace('Lần ', ''))}</td><td>${esc(r.to)}</td><td class="c">${esc(fmtDate(subDateOf(r)))}</td><td class="c">${esc(fmtDate(respDateOf(r)))}</td><td>${esc(stLabel(r))}${late ? `<br><b style="color:#b00">${esc(late)}</b>` : ''}</td><td>${esc((r.grp === 'phaply' ? lastRound(r)?.comment : '') || r.comment || r.back || r.note || '')}</td></tr>`; }).join('')}</table>` : '<p><i>Không có hồ sơ.</i></p>'}`; }).join('');
    printDoc(`Tình trạng hồ sơ ${project.code} ${today}`, `<div class="rp">
      <div class="hd"><img src="${companyNow().logo}" alt="CEME"><div>Ngày ${today.split('-').reverse().join('/')}</div></div>
      <h1>BÁO CÁO TÌNH TRẠNG HỒ SƠ ${esc(title)}</h1><p class="sub">Dự án: ${esc(project.name)} (${esc(project.code)})</p>
      <h2>1. Tổng hợp</h2>${sum}${detail}
      <div class="sg"><div><b>NGƯỜI LẬP</b><i>(Ký, ghi rõ họ tên)</i></div><div><b>CHỈ HUY TRƯỞNG</b><i>(Ký, ghi rõ họ tên)</i></div></div></div>`,
    `.rp{color:#000;font:11pt/1.35 "Times New Roman",Times,serif}.rp .hd{display:flex;align-items:center}.rp .hd img{height:12mm}.rp .hd div{flex:1;text-align:right;font-style:italic}
     .rp h1{text-align:center;font-size:15pt;margin:8px 0 2px}.rp .sub{text-align:center;font-style:italic;margin:0 0 6px}.rp h2{font-size:12pt;margin:10px 0 4px;break-after:avoid}
     .rp table.t{width:100%;border-collapse:collapse}.rp .t th,.rp .t td{border:1px solid #000;padding:2px 4px;vertical-align:top;font-size:10pt}.rp .t th{background:#f0f0f0}.rp .t tr{break-inside:avoid}.rp td.c{text-align:center}
     .rp .sg{display:grid;grid-template-columns:1fr 1fr;text-align:center;margin-top:12px;break-inside:avoid}.rp .sg i{display:block;font-size:10pt}.rp .sg div{min-height:28mm}`, true);
  }

  return (
    <div className="space-y-4">
      {/* các nhóm hồ sơ (ẩn khi chỉ có 1 nhóm) */}
      {GS.length > 1 && <div className="no-print flex flex-wrap gap-2">
        {GS.map((g) => {
          const xs = all.filter((r) => r.grp === g.key), pend = xs.filter((r) => !FINAL.includes(r.status)).length, late = xs.filter((r) => lateInfo(r, today)).length;
          return (
            <button key={g.key} onClick={() => { setGrp(g.key); setSt(''); setSub(''); }}
              className={clsx('card flex min-w-[180px] flex-1 flex-col items-start px-4 py-3 text-left transition', grp === g.key ? 'ring-2 ring-brand-500' : 'hover:bg-slate-50')}>
              <span className="font-semibold">{g.label}</span>
              <span className="text-xs text-slate-500">{g.subs.join(' · ') || 'Giấy phép, hợp đồng, bảo lãnh…'}</span>
              <span className="mt-1 text-sm">{xs.length} hồ sơ · <b>{pend}</b> đang xử lý{late > 0 && <span className="text-rose-600"> · {late} trễ</span>}</span>
            </button>
          );
        })}
      </div>}

      {/* trạng thái */}
      <div className="no-print flex flex-wrap gap-1.5">
        <button onClick={() => setSt('')} className={clsx('rounded-full border px-3 py-1 text-sm', !st ? 'border-brand-500 bg-brand-50 font-medium' : 'border-slate-200 bg-white')}>Tất cả ({inGrp.length})</button>
        {statusesOf(grp).map((s) => { const n = inGrp.filter((r) => r.status === s).length; return (
          <button key={s} onClick={() => setSt(st === s ? '' : s)} className={clsx('rounded-full border px-3 py-1 text-sm', st === s ? 'border-brand-500 bg-brand-50 font-medium' : 'border-slate-200 bg-white', !n && 'opacity-50')}>
            <span className={clsx('mr-1 inline-block h-2 w-2 rounded-full', ST_COLOR[s].split(' ')[0])} />{s} ({n})</button>
        ); })}
      </div>

      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
          <div className="relative min-w-[200px] flex-1"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" /><input className="input pl-8" placeholder={`Tìm trong ${G.label.toLowerCase()}…`} value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {subs.length > 0 && <select className="input w-auto" value={sub} onChange={(e) => setSub(e.target.value)}><option value="">Mọi loại</option>{subs.map((x) => <option key={x}>{x}</option>)}</select>}
          {!legal && <select className="input w-auto" value={sys} onChange={(e) => setSys(e.target.value)}><option value="">Mọi hệ</option>{SYSTEMS.map((x) => <option key={x}>{x}</option>)}</select>}
          <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="accent-brand-600" checked={onlyLate} onChange={(e) => setOnlyLate(e.target.checked)} />Trễ hạn</label>
          <Button variant="secondary" onClick={printReport}><Printer className="h-4 w-4" />In báo cáo tình trạng</Button>
          {canCreate && <Button onClick={() => setForm({ grp, sub: legal ? '' : sub || G.subs[0] || '', status: legal ? LG.doing : ST.prep, rev: 0, to: 'TVGS', sys: legal ? '' : sys })}><Plus className="h-4 w-4" />Thêm hồ sơ</Button>}
        </div>
        {list.length === 0 ? <EmptyState icon={FileCheck2} title={`Chưa có ${G.label.toLowerCase()}`} desc={q || st || sub || sys || onlyLate ? 'Không có hồ sơ phù hợp bộ lọc.' : 'Bấm “Thêm hồ sơ” để bắt đầu theo dõi.'} /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr>
                <th className="th">Số</th>{G.subs.length > 0 && <th className="th">Loại</th>}<th className="th">Tên hồ sơ</th>{!legal && <th className="th">Hệ</th>}<th className="th">Lần</th><th className="th">Trình cho</th>
                <th className="th">Ngày trình</th><th className="th">Phản hồi</th><th className="th">Trạng thái</th><th className="th">Phụ trách</th><th className="th">File</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((r) => { const late = lateInfo(r, today), who = users[ownerOf(r)]; return (
                  <tr key={r.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setOpenId(r.id)}>
                    <td className="td whitespace-nowrap font-medium">{r.no}</td>{G.subs.length > 0 && <td className="td">{r.sub}</td>}
                    <td className="td">{r.name}{grp === 'thanhtoan' && r.value ? <p className="text-xs text-slate-500">Đề nghị {fmtMoney(r.value)}{r.apprValue ? ` · duyệt ${fmtMoney(r.apprValue)}` : ''}</p> : null}</td>
                    {!legal && <td className="td">{r.sys}</td>}<td className="td whitespace-nowrap">{revLabel(r)}</td><td className="td">{r.to}</td>
                    <td className="td whitespace-nowrap">{fmtDate(subDateOf(r))}</td><td className="td whitespace-nowrap">{fmtDate(respDateOf(r))}</td>
                    <td className="td"><Badge className={ST_COLOR[r.status]}>{stLabel(r)}</Badge>{late && <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-rose-600"><AlertTriangle className="h-3 w-3" />{late}</p>}</td>
                    <td className="td">{who ? <span className="flex items-center gap-1.5"><Avatar name={who.displayName} src={who.photoURL} size={20} />{who.displayName}</span> : <span className="text-slate-300">—</span>}</td>
                    <td className="td text-slate-500">{(r.files?.length ?? 0) + (r.respFiles?.length ?? 0) + (r.doneFiles?.length ?? 0) + (r.scanFiles?.length ?? 0) + (r.rounds ?? []).reduce((a, x) => a + x.handover.length + (x.cmtFiles?.length ?? 0), 0) || ''}</td>
                  </tr>
                ); })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {open && <Detail project={project} r={open} onClose={() => setOpenId('')} onEdit={() => { setForm(open); setOpenId(''); }} />}
      {form && <SubForm project={project} initial={form} all={all} groups={groups} onClose={() => setForm(null)} />}
    </div>
  );
}

// ===================== CHI TIẾT + LUỒNG TRÌNH DUYỆT =====================
type Step = { to: string; label: string; date?: 'intDate' | 'subDate' | 'respDate'; note?: 'back' | 'comment'; noteReq?: boolean; files?: boolean; tone?: 'danger' | 'secondary' };

function Detail({ project, r, onClose, onEdit }: { project: Project; r: Sub; onClose: () => void; onEdit: () => void }) {
  const { profile, perms, users } = useAuth();
  const [step, setStep] = useState<Step | null>(null);
  const uidMe = profile!.uid;
  const canEdit = can(profile, project, perms, MOD, 'edit') || r.createdBy === uidMe;
  const isAsg = ownerOf(r) === uidMe;
  const canApprove = can(profile, project, perms, MOD, 'approve');
  const canDel = can(profile, project, perms, MOD, 'delete');
  const work = canEdit || isAsg;
  const G = grpDef(r.grp);

  const legal = r.grp === 'phaply';
  const [lstep, setLstep] = useState<LStep | null>(null);
  const lsteps: LStep[] = [];
  if (legal && work) {
    const n = r.rounds?.length ?? 0;
    if (r.status === LG.doing || r.status === LG.fixed) lsteps.push({ kind: 'submit', label: `Trình duyệt lần ${n + 1}` });
    if (r.status === LG.sub) { lsteps.push({ kind: 'comment', label: 'Có comment', tone: 'secondary' }); lsteps.push({ kind: 'done', label: 'Được duyệt – hoàn thành' }); }
    if (r.status === LG.cmt) lsteps.push({ kind: 'fix', label: `Đã điều chỉnh lần ${n}` });
  }
  const steps: Step[] = [];
  if (!legal && work && (r.status === ST.prep || r.status === ST.rejected)) steps.push({ to: ST.internal, label: r.status === ST.rejected ? 'Trình nội bộ (lần mới)' : 'Trình nội bộ', date: 'intDate' });
  if (!legal && canApprove && r.status === ST.internal) {
    steps.push({ to: ST.prep, label: 'Trả lại sửa', note: 'back', noteReq: true, tone: 'danger' });
    steps.push({ to: ST.submitted, label: 'Đồng ý – đã trình TVGS/CĐT', date: 'subDate', files: true });
  }
  if (!legal && work && r.status === ST.submitted) {
    steps.push({ to: ST.rejected, label: 'Không duyệt – trình lại', date: 'respDate', note: 'comment', noteReq: true, files: true, tone: 'danger' });
    steps.push({ to: ST.okNote, label: 'Duyệt có ý kiến', date: 'respDate', note: 'comment', noteReq: true, files: true, tone: 'secondary' });
    steps.push({ to: ST.ok, label: 'Được duyệt', date: 'respDate', note: 'comment', files: true });
  }

  async function remove() {
    if (!confirm(`Xóa hồ sơ ${r.no} – ${r.name}?`)) return;
    try { await deleteDoc(doc(itemsCol(project.id, MOD), r.id)); toast('Đã xóa'); onClose(); } catch (e: any) { toast(e.code === 'permission-denied' ? 'Không có quyền xóa' : e.message, 'err'); }
  }
  const info: [string, React.ReactNode][] = legal ? [
    ['Nhóm', G.label], ['Trình cho', r.to], ['Số lần trình', r.rounds?.length || ''], ['Phụ trách', users[ownerOf(r)]?.displayName], ['Hạn trình', fmtDate(r.due)],
    ['Ngày hoàn thành', fmtDate(r.doneDate)],
  ] : [
    ['Nhóm', `${G.label}${r.sub ? ' – ' + r.sub : ''}`], ['Hệ', r.sys], ['Vị trí / hạng mục', r.loc], ['Trình cho', r.to], ['Lần trình', revLabel(r)],
    ['Phụ trách', users[ownerOf(r)]?.displayName], ['Hạn trình', fmtDate(r.due)], ['Ngày trình nội bộ', fmtDate(r.intDate)], ['Ngày trình TVGS/CĐT', fmtDate(r.subDate)], ['Ngày phản hồi', fmtDate(r.respDate)],
    ...(r.grp === 'thanhtoan' ? [['Đợt', r.period], ['Giá trị đề nghị', r.value ? fmtMoney(r.value) : ''], ['Giá trị được duyệt', r.apprValue ? fmtMoney(r.apprValue) : '']] as [string, React.ReactNode][] : []),
    ...(r.grp === 'nghiemthu' && r.qty ? [['Khối lượng nghiệm thu', `${fmtNum(r.qty)} ${r.unit ?? ''}`]] as [string, React.ReactNode][] : []),
  ];
  const late = lateInfo(r, todayStr());

  return (
    <Modal open wide onClose={onClose} title={`${r.no ?? ''} · ${r.name}`}
      footer={<>
        {canDel && <Button variant="ghost" className="mr-auto text-rose-600" onClick={remove}><Trash2 className="h-4 w-4" />Xóa</Button>}
        {canEdit && <Button variant="secondary" onClick={onEdit}><Pencil className="h-4 w-4" />Sửa thông tin</Button>}
        {lsteps.map((s) => <Button key={s.kind} variant={s.tone === 'secondary' ? 'secondary' : 'primary'} onClick={() => setLstep(s)}>
          {s.kind === 'submit' ? <Send className="h-4 w-4" /> : s.kind === 'comment' ? <Undo2 className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}{s.label}</Button>)}
        {steps.map((s) => <Button key={s.label} variant={s.tone === 'danger' ? 'danger' : s.tone === 'secondary' ? 'secondary' : 'primary'} onClick={() => setStep(s)}>
          {s.to === ST.internal || s.to === ST.submitted ? <Send className="h-4 w-4" /> : s.to === ST.prep ? <Undo2 className="h-4 w-4" /> : s.to === ST.rejected ? <XCircle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}{s.label}</Button>)}
      </>}>
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2"><Badge className={ST_COLOR[r.status]}>{stLabel(r)}</Badge>{late && <span className="flex items-center gap-1 text-xs font-medium text-rose-600"><AlertTriangle className="h-3.5 w-3.5" />{late}</span>}
          {r.status === ST.internal && !canApprove && <span className="text-xs text-slate-500">Chờ chỉ huy kiểm tra, đồng ý trình.</span>}</div>
        <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
          {info.filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex gap-2"><dt className="w-40 shrink-0 text-slate-500">{k}</dt><dd className="font-medium">{v}</dd></div>)}
        </dl>
        {legal && <LegalRounds r={r} />}
        {!legal && r.comment && <p className={clsx('rounded-lg px-3 py-2', r.status === ST.rejected ? 'bg-rose-50 text-rose-700' : 'bg-teal-50 text-teal-800')}><b>Ý kiến TVGS/CĐT:</b> {r.comment}</p>}
        {r.back && r.status === ST.prep && <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800"><b>Chỉ huy trả lại:</b> {r.back}</p>}
        {r.grp === 'nghiemthu' && (
          <div><p className="label">Tình trạng hồ sơ nghiệm thu</p>
            <div className="flex flex-wrap gap-1.5">{CHECKS.map((c) => { const v = (r as any)[c.key] ?? 'Không yêu cầu'; return v === 'Không yêu cầu' ? null : <Badge key={c.key} className={v === 'Đã có' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}>{c.label}: {v}</Badge>; })}</div></div>
        )}
        {r.note && <div><p className="label">Ghi chú</p><p className="whitespace-pre-wrap">{r.note}</p></div>}
        {legal ? (r.status === LG.done || r.doneFiles?.length || r.scanFiles?.length) ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div><p className="label">Biên bản xác nhận hoàn thành</p><FileList files={r.doneFiles} /></div>
            <div><p className="label">File scan hồ sơ đã duyệt</p><FileList files={r.scanFiles} /></div>
          </div>
        ) : null : (
          <div className="grid gap-4 sm:grid-cols-2">
            <div><p className="label">File hồ sơ trình</p><FileList files={r.files} /></div>
            <div><p className="label">Văn bản phản hồi / hồ sơ được duyệt</p><FileList files={r.respFiles} /></div>
          </div>
        )}
        {r.history?.length ? (
          <div><p className="label flex items-center gap-1"><History className="h-3.5 w-3.5" />Lịch sử</p>
            <ul className="space-y-1 text-xs text-slate-600">{[...r.history].reverse().map((x, i) => <li key={i}><b>{users[x.by]?.displayName ?? '—'}</b> · {x.action}{x.note && ` – ${x.note}`} <span className="text-slate-400">({fmtDateTime({ toDate: () => new Date(x.at) })})</span></li>)}</ul></div>
        ) : null}
      </div>
      {step && <StepModal project={project} r={r} step={step} onClose={() => setStep(null)} />}
      {lstep && <LegalStepModal project={project} r={r} step={lstep} onClose={() => setLstep(null)} />}
    </Modal>
  );
}

function StepModal({ project, r, step, onClose }: { project: Project; r: Sub; step: Step; onClose: () => void }) {
  const { profile } = useAuth();
  const [date, setDate] = useState(todayStr());
  const [note, setNote] = useState('');
  const [files, setFiles] = useState(r.respFiles ?? []);
  const [busy, setBusy] = useState(false);
  async function go() {
    if (step.noteReq && !note.trim()) return toast('Nhập nội dung ý kiến / lý do', 'err');
    setBusy(true);
    const p: Record<string, any> = { status: step.to, updatedAt: serverTimestamp(), updatedBy: profile!.uid, history: arrayUnion(h(profile!.uid, step.label, note.trim())) };
    if (step.date) p[step.date] = date;
    if (step.note) p[step.note] = note.trim();
    if (step.files) p.respFiles = files;
    if (step.to === ST.internal && r.status === ST.rejected) p.rev = (r.rev ?? 0) + 1; // trình lại = lần trình mới
    if (step.to === ST.internal) { p.respDate = ''; }
    try { await updateDoc(doc(itemsCol(project.id, MOD), r.id), p); toast(`Đã chuyển: ${step.to}`); onClose(); }
    catch (e: any) { toast(e.code === 'permission-denied' ? (step.to === ST.submitted ? 'Cần quyền Duyệt (chỉ huy) để đồng ý trình' : 'Không có quyền cập nhật hồ sơ này') : e.message, 'err'); }
    finally { setBusy(false); }
  }
  const dateLabel = step.date === 'intDate' ? 'Ngày trình nội bộ' : step.date === 'subDate' ? 'Ngày trình TVGS/CĐT' : 'Ngày nhận phản hồi';
  return (
    <Modal open onClose={onClose} title={`${step.label} · ${r.no}`}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button variant={step.tone === 'danger' ? 'danger' : 'primary'} loading={busy} onClick={go}>Xác nhận</Button></>}>
      <div className="space-y-3 text-sm">
        {step.date && <div><label className="label">{dateLabel}</label><input type="date" className="input w-auto" max={todayStr()} value={date} onChange={(e) => setDate(e.target.value)} /></div>}
        {step.note && <div><label className="label">{step.note === 'back' ? 'Lý do trả lại / yêu cầu sửa' : 'Ý kiến của TVGS / CĐT'}{step.noteReq && ' *'}</label>
          <textarea autoFocus className="input min-h-[90px]" value={note} onChange={(e) => setNote(e.target.value)} /></div>}
        {step.files && <div><label className="label">{step.to === ST.submitted ? 'Văn bản trình / phiếu chuyển (nếu có)' : 'Văn bản phản hồi, hồ sơ có chữ ký duyệt'}</label>
          <FieldInput field={{ key: 'respFiles', label: 'File', type: 'files' }} value={files} onChange={setFiles} project={project} moduleKey={MOD} /></div>}
      </div>
    </Modal>
  );
}

// ===================== HỒ SƠ PHÁP LÝ: các lần trình =====================
type LStep = { kind: 'submit' | 'comment' | 'fix' | 'done'; label: string; tone?: 'secondary' };

function LegalRounds({ r }: { r: Sub }) {
  const rs = r.rounds ?? [];
  if (!rs.length) return <p className="text-slate-400">Chưa trình duyệt lần nào.</p>;
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full text-sm">
        <thead><tr><th className="th">Lần</th><th className="th">Trình duyệt</th><th className="th">Comment</th><th className="th">Điều chỉnh</th></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {rs.map((x) => (
            <tr key={x.n} className="align-top">
              <td className="td font-semibold">{x.n}</td>
              <td className="td"><p>{fmtDate(x.subDate)}</p><p className="text-xs text-slate-500">Biên bản giao nhận:</p><FileList files={x.handover} /></td>
              <td className="td">{x.cmtDate ? <><p>{fmtDate(x.cmtDate)}</p><p className="whitespace-pre-wrap text-amber-800">{x.comment}</p>{x.cmtFiles?.length ? <FileList files={x.cmtFiles} /> : null}</> : <span className="text-slate-300">—</span>}</td>
              <td className="td">{x.fixDate ? <><p>{fmtDate(x.fixDate)}</p><p className="whitespace-pre-wrap">{x.fixNote}</p></> : <span className="text-slate-300">—</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LegalStepModal({ project, r, step, onClose }: { project: Project; r: Sub; step: LStep; onClose: () => void }) {
  const { profile } = useAuth();
  const [date, setDate] = useState(todayStr());
  const [text, setText] = useState('');
  const [files, setFiles] = useState<Sub['files']>([]);
  const [scan, setScan] = useState(r.scanFiles ?? []);
  const [busy, setBusy] = useState(false);
  const rounds = [...(r.rounds ?? [])];
  const last = rounds.length - 1;

  async function go() {
    const p: Record<string, any> = { updatedAt: serverTimestamp(), updatedBy: profile!.uid };
    if (step.kind === 'submit') {
      if (!files?.length) return toast('Đính kèm biên bản giao nhận hồ sơ của lần trình này', 'err');
      rounds.push({ n: rounds.length + 1, subDate: date, handover: files } as Round);
      Object.assign(p, { status: LG.sub, rounds });
    } else if (step.kind === 'comment') {
      if (!text.trim()) return toast('Nhập nội dung comment', 'err');
      rounds[last] = { ...rounds[last], cmtDate: date, comment: text.trim(), cmtFiles: files ?? [] };
      Object.assign(p, { status: LG.cmt, rounds });
    } else if (step.kind === 'fix') {
      if (!text.trim()) return toast('Nhập nội dung đã điều chỉnh', 'err');
      rounds[last] = { ...rounds[last], fixDate: date, fixNote: text.trim() };
      Object.assign(p, { status: LG.fixed, rounds });
    } else {
      if (!files?.length) return toast('Đính kèm biên bản xác nhận hoàn thành', 'err');
      Object.assign(p, { status: LG.done, doneDate: date, doneFiles: files, scanFiles: scan ?? [] });
    }
    p.history = arrayUnion(h(profile!.uid, step.label, text.trim()));
    setBusy(true);
    try { await updateDoc(doc(itemsCol(project.id, MOD), r.id), p); toast(`Đã cập nhật: ${step.label}`); onClose(); }
    catch (e: any) { toast(e.code === 'permission-denied' ? 'Không có quyền cập nhật hồ sơ này' : e.message, 'err'); }
    finally { setBusy(false); }
  }
  const dateLabel = { submit: 'Ngày trình', comment: 'Ngày nhận comment', fix: 'Ngày điều chỉnh xong', done: 'Ngày hoàn thành' }[step.kind];
  return (
    <Modal open onClose={onClose} title={`${step.label} · ${r.no}`}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={busy} onClick={go}>Xác nhận</Button></>}>
      <div className="space-y-3 text-sm">
        <div><label className="label">{dateLabel}</label><input type="date" className="input w-auto" max={todayStr()} value={date} onChange={(e) => setDate(e.target.value)} /></div>
        {(step.kind === 'comment' || step.kind === 'fix') && <div><label className="label">{step.kind === 'comment' ? 'Nội dung comment *' : 'Nội dung đã điều chỉnh *'}</label>
          <textarea autoFocus className="input min-h-[90px]" value={text} onChange={(e) => setText(e.target.value)} /></div>}
        {step.kind === 'submit' && <div><label className="label">Biên bản giao nhận hồ sơ *</label>
          <FieldInput field={{ key: 'handover', label: 'File', type: 'files' }} value={files ?? []} onChange={setFiles} project={project} moduleKey={MOD} /></div>}
        {step.kind === 'comment' && <div><label className="label">File comment (nếu có)</label>
          <FieldInput field={{ key: 'cmtFiles', label: 'File', type: 'files' }} value={files ?? []} onChange={setFiles} project={project} moduleKey={MOD} /></div>}
        {step.kind === 'done' && <>
          <div><label className="label">Biên bản xác nhận hoàn thành *</label>
            <FieldInput field={{ key: 'doneFiles', label: 'File', type: 'files' }} value={files ?? []} onChange={setFiles} project={project} moduleKey={MOD} /></div>
          <div><label className="label">File scan hồ sơ đã duyệt (nếu cần)</label>
            <FieldInput field={{ key: 'scanFiles', label: 'File', type: 'files' }} value={scan} onChange={setScan} project={project} moduleKey={MOD} /></div>
        </>}
      </div>
    </Modal>
  );
}

// ===================== FORM =====================
function SubForm({ project, initial, all, groups, onClose }: { project: Project; initial: Partial<Sub>; all: Sub[]; groups: GroupKey[]; onClose: () => void }) {
  const { profile, users } = useAuth();
  const [f, setF] = useState<Partial<Sub>>({ files: [], ...initial });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Sub, v: any) => setF((x) => ({ ...x, [k]: v }));
  const G = grpDef(f.grp);
  const nextNo = (g: GroupKey) => { const p = grpDef(g).prefix; const n = all.reduce((m, r) => Math.max(m, String(r.no ?? '').startsWith(p) ? parseInt(String(r.no).slice(p.length)) || 0 : 0), 0); return p + String(n + 1).padStart(3, '0'); };

  async function save() {
    if (!f.name?.trim()) return toast('Nhập tên hồ sơ', 'err');
    setBusy(true);
    const data: Record<string, any> = {
      grp: f.grp, sub: f.sub ?? '', name: f.name.trim(), sys: f.sys ?? '', loc: f.loc?.trim() ?? '', to: f.to ?? '', assignee: f.id ? ownerOf(f) : profile!.uid, due: f.due ?? '',
      note: f.note?.trim() ?? '', files: f.files ?? [],
    };
    if (f.grp === 'phaply') { Object.assign(data, { sub: '', sys: '', loc: '' }); if (f.status === LG.done) data.scanFiles = f.scanFiles ?? []; }
    if (f.grp === 'thanhtoan') Object.assign(data, { period: f.period?.trim() ?? '', value: Number(f.value) || 0, apprValue: Number(f.apprValue) || 0 });
    if (f.grp === 'nghiemthu') { Object.assign(data, { qty: Number(f.qty) || 0, unit: f.unit?.trim() ?? '' }); CHECKS.forEach((c) => (data[c.key] = (f as any)[c.key] ?? 'Không yêu cầu')); }
    try {
      if (f.id) {
        const orig = initial as Sub;
        // bản ghi Sổ hồ sơ cũ: ghi lại nhóm / trạng thái theo mẫu mới (không đổi trạng thái thực tế)
        if (orig.cat !== undefined) data.status = orig.status;
        // đổi nhóm → cấp số mới theo nhóm
        if (f.grp !== grpDef((all.find((x) => x.id === f.id) ?? orig).grp).key || !f.no) data.no = nextNo(f.grp!);
        await updateDoc(doc(itemsCol(project.id, MOD), f.id), { ...data, updatedAt: serverTimestamp(), updatedBy: profile!.uid, history: arrayUnion(h(profile!.uid, 'Sửa thông tin')) });
      } else {
        await addDoc(itemsCol(project.id, MOD), { ...data, no: nextNo(f.grp!), status: f.grp === 'phaply' ? LG.doing : ST.prep, rev: 0, ...(f.grp === 'phaply' ? { rounds: [] } : {}), projectId: project.id, module: MOD, createdBy: profile!.uid, createdAt: serverTimestamp(), history: [h(profile!.uid, 'Lập hồ sơ')] });
      }
      toast('Đã lưu hồ sơ'); onClose();
    } catch (e: any) { toast(e.code === 'permission-denied' ? 'Không có quyền lập / sửa hồ sơ' : e.message, 'err'); } finally { setBusy(false); }
  }

  return (
    <Modal open wide onClose={onClose} title={f.id ? `Sửa hồ sơ ${f.no ?? ''}` : `Thêm ${G.label.toLowerCase()}`}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={busy} onClick={save}>Lưu</Button></>}>
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="sm:col-span-2"><label className="label">Nhóm hồ sơ</label>
          <select className="input" value={f.grp} onChange={(e) => setF({ ...f, grp: e.target.value as GroupKey, sub: grpDef(e.target.value).subs[0] ?? '' })}>{SUB_GROUPS.filter((g) => groups.includes(g.key) || g.key === f.grp).map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}</select></div>
        {f.grp !== 'phaply' && <div className="sm:col-span-2"><label className="label">Loại</label>
          {G.subs.length ? <select className="input" value={f.sub ?? ''} onChange={(e) => set('sub', e.target.value)}>{[...new Set([...G.subs, ...(f.sub ? [f.sub] : [])])].map((x) => <option key={x}>{x}</option>)}</select>
            : <input className="input" value={f.sub ?? ''} onChange={(e) => set('sub', e.target.value)} placeholder="VD: Giấy phép, Hợp đồng, Bảo lãnh, Bảo hiểm…" />}</div>}
        <div className="sm:col-span-4"><label className="label">Tên hồ sơ *</label><input className="input" value={f.name ?? ''} onChange={(e) => set('name', e.target.value)}
          placeholder={f.grp === 'detrinh' ? 'VD: Đệ trình vật liệu cáp điện hạ thế' : f.grp === 'nghiemthu' ? 'VD: Nghiệm thu lắp đặt máng cáp tầng 5' : f.grp === 'thanhtoan' ? 'VD: Hồ sơ thanh toán đợt 3' : 'VD: Bộ hồ sơ pháp lý dự án Cổ Loa'} /></div>
        {f.grp !== 'phaply' && <><div><label className="label">Hệ</label><select className="input" value={f.sys ?? ''} onChange={(e) => set('sys', e.target.value)}><option value="">—</option>{[...new Set([...SYSTEMS, ...(f.sys ? [f.sys] : [])])].map((x) => <option key={x}>{x}</option>)}</select></div>
        <div><label className="label">Vị trí / hạng mục</label><input className="input" value={f.loc ?? ''} onChange={(e) => set('loc', e.target.value)} /></div></>}
        <div><label className="label">Trình cho</label><select className="input" value={f.to ?? ''} onChange={(e) => set('to', e.target.value)}><option value="">—</option>{[...new Set([...SUBMIT_TO, ...(f.to ? [f.to] : [])])].map((x) => <option key={x}>{x}</option>)}</select></div>
        <div><label className="label">Hạn trình</label><input type="date" className="input" value={f.due ?? ''} onChange={(e) => set('due', e.target.value)} /></div>
        <div className="sm:col-span-2"><label className="label">Người phụ trách</label>
          <p className="input flex items-center gap-2 bg-slate-50 text-slate-700">{users[f.id ? ownerOf(f) : profile!.uid]?.displayName ?? '—'}
            {(() => { const u = f.id ? ownerOf(f) : profile!.uid; const r = project.members?.[u]; return r ? <span className="text-xs text-slate-400">({roleDef(r)?.short}) · người lập hồ sơ</span> : null; })()}</p></div>
        {f.grp === 'thanhtoan' && <>
          <div className="sm:col-span-2"><label className="label">Đợt / giai đoạn</label><input className="input" value={f.period ?? ''} onChange={(e) => set('period', e.target.value)} placeholder="VD: Đợt 3 – đến 30/11/2026" /></div>
          <div className="sm:col-span-2"><label className="label">Giá trị đề nghị (đ)</label><input type="number" className="input" value={f.value ?? ''} onChange={(e) => set('value', e.target.value)} /></div>
          <div className="sm:col-span-2"><label className="label">Giá trị được duyệt (đ)</label><input type="number" className="input" value={f.apprValue ?? ''} onChange={(e) => set('apprValue', e.target.value)} /></div>
        </>}
        {f.grp === 'nghiemthu' && <>
          <div><label className="label">Khối lượng nghiệm thu</label><input type="number" step="any" className="input" value={f.qty ?? ''} onChange={(e) => set('qty', e.target.value)} /></div>
          <div><label className="label">Đơn vị</label><input className="input" value={f.unit ?? ''} onChange={(e) => set('unit', e.target.value)} /></div>
          <div className="sm:col-span-4"><p className="label">Tình trạng hồ sơ nghiệm thu</p>
            <div className="grid gap-2 sm:grid-cols-5">{CHECKS.map((c) => (
              <div key={c.key}><p className="mb-0.5 text-xs text-slate-500">{c.label}</p>
                <select className="input" value={(f as any)[c.key] ?? 'Không yêu cầu'} onChange={(e) => set(c.key as keyof Sub, e.target.value)}>{CHECK.map((x) => <option key={x}>{x}</option>)}</select></div>
            ))}</div></div>
        </>}
        <div className="sm:col-span-4"><label className="label">Ghi chú</label><textarea className="input min-h-[60px]" value={f.note ?? ''} onChange={(e) => set('note', e.target.value)} /></div>
        {f.grp === 'phaply' ? (
          <p className="text-xs text-slate-500 sm:col-span-4">Hồ sơ pháp lý trình 1 bộ: mỗi lần trình duyệt đính kèm <b>biên bản giao nhận</b>; khi hoàn thành đính kèm <b>biên bản xác nhận hoàn thành</b> và file scan hồ sơ đã duyệt (nếu cần) – thao tác ở màn hình chi tiết hồ sơ.</p>
        ) : (
          <div className="sm:col-span-4"><label className="label">File hồ sơ trình</label>
            <FieldInput field={{ key: 'files', label: 'File', type: 'files' }} value={f.files ?? []} onChange={(v) => set('files', v)} project={project} moduleKey={MOD} /></div>
        )}
        {f.grp === 'phaply' && f.status === LG.done && (
          <div className="sm:col-span-4"><label className="label">File scan hồ sơ đã duyệt (nếu cần)</label>
            <FieldInput field={{ key: 'scanFiles', label: 'File', type: 'files' }} value={f.scanFiles ?? []} onChange={(v) => set('scanFiles', v)} project={project} moduleKey={MOD} /></div>
        )}
      </div>
    </Modal>
  );
}

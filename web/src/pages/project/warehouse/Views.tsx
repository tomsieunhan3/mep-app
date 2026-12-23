import { useMemo, useState } from 'react';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import clsx from 'clsx';
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, ClipboardList, FileWarning, PackageX, Plus, RotateCcw, Search, Undo2 } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { db } from '../../../lib/firebase';
import { itemsCol } from '../../../lib/hooks';
import { fmtDate, fmtNum } from '../../../lib/format';
import { r1, todayStr } from '../../../lib/schedule';
import {
  DOC_TYPES, contractRows, holdings, missingInsp, missingSign, moves, nextNo, stock, stockFromMove, stockState, textMatch, type DocType, type WhDoc,
} from '../../../lib/warehouse';
import { Badge, Button, EmptyState, Modal, toast } from '../../../components/ui';
import type { WH } from './WarehousePage';

const byDate = (a: WhDoc, b: WhDoc) => b.date.localeCompare(a.date) || String(b.no).localeCompare(String(a.no));

// ================= TỔNG QUAN =================
export function OverviewView({ W }: { W: WH }) {
  const st = useMemo(() => stock(W.docs), [W.docs]);
  const low = W.catalog.filter((i) => (st[i.code] ?? 0) < (+(i.min ?? 0) || 0) && (+(i.min ?? 0) > 0 || (st[i.code] ?? 0) < 0));
  const mo = todayStr().slice(0, 7);
  const md = W.docs.filter((d) => d.date.startsWith(mo));
  const noSign = W.docs.filter(missingSign).length, noInsp = W.docs.filter(missingInsp).length;
  const ct = contractRows(W.contracts, W.docs, 'Nhập').filter((r) => r.st !== 'ok').length;
  const recent = [...W.docs].sort(byDate).slice(0, 8);
  const T = ({ n, label, icon: I, warn, onClick }: { n: number; label: string; icon: any; warn?: boolean; onClick?: () => void }) => (
    <button onClick={onClick} className={clsx('card flex items-center gap-3 p-4 text-left transition hover:shadow-md', warn && n > 0 && 'border-amber-300 bg-amber-50')}>
      <div className={clsx('rounded-xl p-2.5', warn && n > 0 ? 'bg-amber-100 text-amber-700' : 'bg-brand-50 text-brand-600')}><I className="h-5 w-5" /></div>
      <div><p className="text-2xl font-semibold">{n}</p><p className="text-xs text-slate-500">{label}</p></div>
    </button>
  );
  return (
    <div className="space-y-5">
      {W.canDoc('create') && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => W.newDoc('Nhập')}><ArrowDownToLine className="h-4 w-4" />Nhập kho</Button>
          <Button onClick={() => W.newDoc('Xuất')}><ArrowUpFromLine className="h-4 w-4" />Bàn giao cho tổ đội</Button>
          <Button variant="secondary" onClick={() => W.newDoc('Hoàn trả')}><Undo2 className="h-4 w-4" />Hoàn trả về kho</Button>
          <Button variant="secondary" onClick={() => W.newDoc('Hao hụt')}><PackageX className="h-4 w-4" />Hao hụt</Button>
        </div>
      )}
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Cần xử lý</p>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <T n={low.length} label="Vật tư dưới tồn tối thiểu" icon={AlertTriangle} warn onClick={() => W.go('stock')} />
          <T n={noInsp} label="Phiếu nhập thiếu biên bản nghiệm thu" icon={FileWarning} warn onClick={() => W.go('Nhập')} />
          <T n={noSign} label="Phiếu chưa có bản ký" icon={FileWarning} warn onClick={() => W.go('lookup')} />
          <T n={ct} label="Vật tư gần / vượt hợp đồng" icon={AlertTriangle} warn onClick={() => W.go('contract')} />
        </div>
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Tháng {mo.slice(5)}/{mo.slice(0, 4)}</p>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {(Object.keys(DOC_TYPES) as DocType[]).map((t) => <T key={t} n={md.filter((d) => d.type === t).length} label={`Phiếu ${DOC_TYPES[t].label.toLowerCase()}`} icon={ClipboardList} onClick={() => W.go(t)} />)}
        </div>
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <div className="card">
          <p className="border-b border-slate-100 px-4 py-3 font-semibold">Vật tư dưới tồn tối thiểu</p>
          {low.length === 0 ? <p className="px-4 py-6 text-sm text-emerald-600">Tất cả vật tư đủ hàng.</p> : (
            <table className="w-full"><thead className="bg-slate-50"><tr><th className="th">Vật tư</th><th className="th text-right">Tồn</th><th className="th text-right">Tối thiểu</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{low.slice(0, 12).map((i) => (
                <tr key={i.code}><td className="td">{i.code} – {i.name}</td><td className="td text-right font-semibold text-rose-600">{fmtNum(st[i.code] ?? 0)} {i.unit}</td><td className="td text-right">{fmtNum(i.min ?? 0)}</td></tr>
              ))}</tbody></table>
          )}
        </div>
        <div className="card">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3"><p className="font-semibold">Phiếu gần đây</p><button className="text-sm text-brand-600 hover:underline" onClick={() => W.go('lookup')}>Tra cứu tất cả →</button></div>
          {recent.length === 0 ? <EmptyState icon={ClipboardList} title="Chưa có phiếu kho" /> : <DocTable W={W} rows={recent} compact />}
        </div>
      </div>
      <div className="card"><p className="border-b border-slate-100 px-4 py-3 font-semibold">Vật tư đang giao cho tổ đội</p><HoldTable W={W} /></div>
    </div>
  );
}

// ================= DANH SÁCH PHIẾU =================
function DocTable({ W, rows, compact }: { W: WH; rows: WhDoc[]; compact?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead className="bg-slate-50"><tr>
          <th className="th">Số phiếu</th><th className="th">Ngày</th>{compact && <th className="th">Loại</th>}<th className="th">NCC / Tổ đội</th><th className="th">Vật tư</th>
          {!compact && <><th className="th">Nghiệm thu / CO-CQ</th><th className="th">Bản ký</th></>}
        </tr></thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((d) => (
            <tr key={d.id} className="cursor-pointer hover:bg-brand-50/40" onClick={() => W.openDoc(d)}>
              <td className="td whitespace-nowrap font-semibold text-brand-700">{d.no}</td><td className="td whitespace-nowrap">{fmtDate(d.date)}</td>
              {compact && <td className="td"><Badge className={DOC_TYPES[d.type].color}>{DOC_TYPES[d.type].label}</Badge></td>}
              <td className="td">{d.type === 'Nhập' || d.tf ? d.sup : d.team || 'Tại kho'}{(() => { const ls = [...new Set([d.loc, ...d.lines.map((l) => l.loc)].filter(Boolean))]; return ls.length ? <span className="text-xs text-slate-400"> · {ls.slice(0, 3).join(', ')}{ls.length > 3 && '…'}</span> : null; })()}</td>
              <td className="td text-sm"><span className="text-slate-500">{d.lines.length} dòng · </span>{d.lines.slice(0, 2).map((l) => `${W.item(l.code)?.name ?? l.code} ×${fmtNum(l.qty)}`).join('; ')}{d.lines.length > 2 && '…'}</td>
              {!compact && <>
                <td className="td">{d.type === 'Nhập' ? <div className="flex flex-wrap gap-1">
                  <Badge className={d.insp === 'Đạt' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}>{d.insp}</Badge>
                  {missingInsp(d) && <Badge className="bg-amber-100 text-amber-800">Thiếu BB</Badge>}
                  <Badge className={d.co === 'Có' ? undefined : 'bg-amber-100 text-amber-800'}>CO: {d.co}</Badge><Badge className={d.cq === 'Có' ? undefined : 'bg-amber-100 text-amber-800'}>CQ: {d.cq}</Badge>
                </div> : d.reason}</td>
                <td className="td">{missingSign(d) ? <Badge className="bg-amber-100 text-amber-800">Chưa có</Badge> : <Badge className="bg-emerald-100 text-emerald-700">Đã có</Badge>}</td>
              </>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DocList({ W, type, extra }: { W: WH; type: DocType; extra?: () => void }) {
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const rows = W.docs.filter((d) => d.type === type && (!from || d.date >= from) && (!to || d.date <= to))
    .filter((d) => !q || textMatch([d.no, d.sup, d.team, d.dn, d.req, d.loc, d.reason, d.note, ...d.lines.map((l) => `${l.code} ${W.item(l.code)?.name ?? ''}`)].join(' '), q))
    .sort(byDate);
  return (
    <div className="card">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <div className="relative min-w-[200px] flex-1"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <input className="input pl-8" placeholder="Tìm số phiếu, vật tư, tổ đội, NCC…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} title="Từ ngày" />
        <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} title="Đến ngày" />
        {extra && <Button variant="secondary" onClick={extra}><ClipboardList className="h-4 w-4" />Kiểm kê kho</Button>}
        {W.canDoc('create') && <Button onClick={() => W.newDoc(type)}><Plus className="h-4 w-4" />Lập phiếu {DOC_TYPES[type].label.toLowerCase()}</Button>}
      </div>
      {rows.length === 0 ? <EmptyState icon={ClipboardList} title="Không có phiếu nào" /> : <DocTable W={W} rows={rows} />}
      <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-400">{rows.length} phiếu</p>
    </div>
  );
}

// ================= XUẤT NHẬP TỒN =================
export function StockView({ W }: { W: WH }) {
  const [from, setFrom] = useState(todayStr().slice(0, 7) + '-01');
  const [to, setTo] = useState(todayStr());
  const [onlyLow, setOnlyLow] = useState(false);
  const [q, setQ] = useState('');
  const [grp, setGrp] = useState('');
  const open = useMemo(() => stock(W.docs, from ? prevDay(from) : undefined), [W.docs, from]);
  const mv = useMemo(() => moves(W.docs, from, to), [W.docs, from, to]);
  const all = useMemo(() => moves(W.docs, undefined, to), [W.docs, to]);
  const hold = useMemo(() => holdings(W.docs.filter((d) => !to || d.date <= to)), [W.docs, to]);
  const groups = [...new Set(W.catalog.map((i) => i.group).filter(Boolean) as string[])];
  const rows = W.catalog
    .filter((i) => !grp || i.group === grp)
    .filter((i) => !q || textMatch(`${i.code} ${i.name} ${i.spec ?? ''}`, q))
    .map((i) => {
      const m = mv[i.code], a = all[i.code], end = stockFromMove(a);
      const hh = (m?.['Hao hụt'] ?? 0) + (m?.['HH tổ'] ?? 0);
      const atTeams = Object.values(hold).reduce((s, o) => s + Math.max(o[i.code] ?? 0, 0), 0);
      const totIn = (a?.['Nhập'] ?? 0) + (a?.['Nhận chuyển'] ?? 0), totHH = (a?.['Hao hụt'] ?? 0) + (a?.['HH tổ'] ?? 0);
      return { i, open: open[i.code] ?? 0, m, hh, end, atTeams, rate: totIn ? (totHH / totIn) * 100 : 0, used: !!(a || m) };
    })
    .filter((r) => r.used || (+(r.i.min ?? 0) > 0))
    .filter((r) => !onlyLow || r.end < (+(r.i.min ?? 0) || 0) || r.end <= 0);

  return (
    <div className="card">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <span className="text-sm text-slate-500">Kỳ</span>
        <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
        <span>–</span><input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
        <div className="relative min-w-[160px] flex-1"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" /><input className="input pl-8" placeholder="Tìm vật tư" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="input w-auto" value={grp} onChange={(e) => setGrp(e.target.value)}><option value="">Tất cả nhóm</option>{groups.map((g) => <option key={g}>{g}</option>)}</select>
        <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="accent-brand-600" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} />Chỉ vật tư cần đặt thêm</label>
      </div>
      {rows.length === 0 ? <EmptyState icon={ClipboardList} title="Không có vật tư phát sinh" /> : (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-slate-50"><tr>
              <th className="th">Mã</th><th className="th">Vật tư</th><th className="th">ĐVT</th><th className="th text-right">Tồn đầu</th><th className="th text-right">Nhập</th><th className="th text-right">Bàn giao</th>
              <th className="th text-right">Hoàn trả</th><th className="th text-right">Hao hụt</th><th className="th text-right">Nhận chuyển</th><th className="th text-right">Chuyển đi</th><th className="th text-right">Tồn cuối</th><th className="th text-right">Ở tổ đội</th><th className="th">Tình trạng</th><th className="th text-right">% HH</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => { const s = stockState(r.i.min, r.end); return (
                <tr key={r.i.code} className="hover:bg-slate-50">
                  <td className="td font-medium">{r.i.code}</td><td className="td">{r.i.name}{r.i.spec && <span className="text-xs text-slate-400"> {r.i.spec}</span>}</td><td className="td">{r.i.unit}</td>
                  <td className="td text-right">{fmtNum(r1(r.open))}</td><td className="td text-right text-emerald-700">{fmtNum(r1(r.m?.['Nhập'] ?? 0))}</td>
                  <td className="td text-right text-blue-700">{fmtNum(r1(r.m?.['Xuất'] ?? 0))}</td><td className="td text-right">{fmtNum(r1(r.m?.['Hoàn trả'] ?? 0))}</td>
                  <td className={clsx('td text-right', r.hh > 0 && 'text-rose-600')}>{fmtNum(r1(r.hh))}</td><td className="td text-right">{fmtNum(r1(r.m?.['Nhận chuyển'] ?? 0))}</td><td className="td text-right">{fmtNum(r1(r.m?.['Chuyển đi'] ?? 0))}</td>
                  <td className="td text-right font-semibold">{fmtNum(r1(r.end))}</td><td className="td text-right">{fmtNum(r1(r.atTeams))}</td>
                  <td className="td"><Badge className={s.color}>{s.label}</Badge></td><td className="td text-right">{r.rate ? `${r1(r.rate)}%` : ''}</td>
                </tr>
              ); })}
            </tbody>
          </table>
        </div>
      )}
      <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">Tồn = Nhập − Bàn giao + Hoàn trả − Hao hụt tại kho + Nhận chuyển − Chuyển đi. Hao hụt tại tổ đội trừ vào số tổ đội đang giữ. % HH = tổng hao hụt / tổng nhập và nhận chuyển.</p>
    </div>
  );
}
const prevDay = (d: string) => new Date(Date.parse(d) - 864e5).toISOString().slice(0, 10);

// ================= VẬT TƯ TẠI TỔ ĐỘI =================
function HoldTable({ W, team }: { W: WH; team?: string }) {
  const h = useMemo(() => holdings(W.docs), [W.docs]);
  const rows = Object.entries(h).filter(([t]) => !team || t === team).flatMap(([t, o]) => Object.entries(o).filter(([, v]) => v > 1e-9).map(([c, v]) => ({ t, c, v })))
    .sort((a, b) => a.t.localeCompare(b.t, 'vi') || a.c.localeCompare(b.c));
  if (!rows.length) return <p className="px-4 py-6 text-sm text-slate-400">Không có vật tư nào đang ở tổ đội.</p>;
  return (
    <table className="w-full"><thead className="bg-slate-50"><tr><th className="th">Tổ đội</th><th className="th">Vật tư</th><th className="th text-right">Đang giữ</th></tr></thead>
      <tbody className="divide-y divide-slate-100">{rows.map((r, i) => (
        <tr key={i}><td className="td font-medium">{r.t}</td><td className="td">{r.c} – {W.item(r.c)?.name}</td><td className="td text-right">{fmtNum(r1(r.v))} {W.item(r.c)?.unit}</td></tr>
      ))}</tbody></table>
  );
}
export function HoldingsView({ W }: { W: WH }) {
  const h = useMemo(() => holdings(W.docs), [W.docs]);
  const teams = Object.keys(h).filter((t) => Object.values(h[t]).some((v) => v > 1e-9)).sort((a, b) => a.localeCompare(b, 'vi'));
  const [team, setTeam] = useState('');
  return (
    <div className="card">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <select className="input w-auto" value={team} onChange={(e) => setTeam(e.target.value)}><option value="">Tất cả tổ đội</option>{teams.map((t) => <option key={t}>{t}</option>)}</select>
        <span className="flex-1" />
        {W.canDoc('create') && team && <Button variant="secondary" onClick={() => W.newDoc('Hoàn trả', { team })}><RotateCcw className="h-4 w-4" />Lập phiếu hoàn trả cho {team}</Button>}
      </div>
      <HoldTable W={W} team={team} />
      <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">Đang giữ = Bàn giao − Hoàn trả − Hao hụt tại tổ đội.</p>
    </div>
  );
}

// ================= TRA CỨU & THỐNG KÊ =================
export function LookupView({ W }: { W: WH }) {
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [team, setTeam] = useState('');
  const [code, setCode] = useState('');
  const [att, setAtt] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const rows = W.docs
    .filter((d) => (!type || d.type === type) && (!team || d.team === team) && (!from || d.date >= from) && (!to || d.date <= to))
    .filter((d) => !code || d.lines.some((l) => l.code === code))
    .filter((d) => !att || (att === 'no' ? missingSign(d) || missingInsp(d) : !missingSign(d)))
    .filter((d) => !q || textMatch([d.no, d.sup, d.team, d.dn, d.req, d.loc, d.reason, d.note, ...d.lines.map((l) => `${l.code} ${W.item(l.code)?.name ?? ''}`)].join(' '), q))
    .sort(byDate);
  const teams = [...new Set(W.docs.map((d) => d.team).filter(Boolean) as string[])];
  const total = code ? rows.reduce((s, d) => s + d.lines.filter((l) => l.code === code).reduce((a, l) => a + (+l.qty || 0), 0) * (d.type === 'Nhập' || d.type === 'Hoàn trả' || d.type === 'Nhận chuyển' ? 1 : -1), 0) : null;
  return (
    <div className="card">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <div className="relative min-w-[200px] flex-1"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" /><input className="input pl-8" placeholder="Từ khóa (không cần dấu)…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="input w-auto" value={type} onChange={(e) => setType(e.target.value)}><option value="">Mọi loại phiếu</option>{Object.keys(DOC_TYPES).map((t) => <option key={t} value={t}>{DOC_TYPES[t as DocType].label}</option>)}</select>
        <select className="input w-auto" value={team} onChange={(e) => setTeam(e.target.value)}><option value="">Mọi tổ đội</option>{teams.map((t) => <option key={t}>{t}</option>)}</select>
        <select className="input w-48" value={code} onChange={(e) => setCode(e.target.value)}><option value="">Mọi vật tư</option>{W.catalog.map((i) => <option key={i.code} value={i.code}>{i.code} – {i.name}</option>)}</select>
        <select className="input w-auto" value={att} onChange={(e) => setAtt(e.target.value)}><option value="">Bản ký: tất cả</option><option value="no">Thiếu bản ký / BB nghiệm thu</option><option value="yes">Đã có bản ký</option></select>
        <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} /><input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      {rows.length === 0 ? <EmptyState icon={Search} title="Không có phiếu nào khớp" /> : <DocTable W={W} rows={rows} compact />}
      <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">{rows.length} phiếu{total !== null && ` · Biến động kho của ${code}: ${total >= 0 ? '+' : ''}${fmtNum(r1(total))} ${W.item(code)?.unit ?? ''}`}</p>
    </div>
  );
}

// ================= KIỂM KÊ =================
export function Stocktake({ W, onClose }: { W: WH; onClose: () => void }) {
  const { profile } = useAuth();
  const st = useMemo(() => stock(W.docs), [W.docs]);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const items = W.catalog.filter((i) => (st[i.code] ?? 0) !== 0 || counts[i.code] !== undefined || q).filter((i) => !q || textMatch(`${i.code} ${i.name}`, q));

  async function apply() {
    const neg: { code: string; qty: number; note: string }[] = [], pos: typeof neg = [];
    for (const [c, v] of Object.entries(counts)) {
      if (v === '') continue;
      const df = Number(v) - (st[c] ?? 0);
      if (df < -1e-9) neg.push({ code: c, qty: r1(-df), note: 'Kiểm kê thiếu' });
      else if (df > 1e-9) pos.push({ code: c, qty: r1(df), note: 'Kiểm kê thừa' });
    }
    if (!neg.length && !pos.length) return toast('Số thực tế khớp sổ sách, không cần điều chỉnh.');
    if (!confirm(`Ghi nhận ${neg.length} vật tư thiếu (lập biên bản hao hụt) và ${pos.length} vật tư thừa (lập phiếu nhập)?`)) return;
    setBusy(true);
    try {
      const b = writeBatch(db), d = todayStr(), nt = `Kiểm kê ngày ${fmtDate(d)}`;
      const base = { date: d, note: nt, projectId: W.project.id, module: 'whDocs', createdBy: profile!.uid, createdAt: serverTimestamp(), who: profile!.displayName, files: {}, team: '', loc: '', sys: '', req: '', dn: '' };
      if (neg.length) b.set(doc(itemsCol(W.project.id, 'whDocs')), { ...base, type: 'Hao hụt', no: nextNo(W.docs, 'Hao hụt'), reason: 'Kiểm kê thiếu', sup: '', lines: neg });
      if (pos.length) b.set(doc(itemsCol(W.project.id, 'whDocs')), { ...base, type: 'Nhập', no: nextNo(W.docs, 'Nhập'), sup: 'Kiểm kê thừa', reason: '', insp: 'Đạt', inspNote: '', co: 'Không có', cq: 'Không có', lines: pos });
      await b.commit();
      toast(`Đã ghi nhận: ${neg.length} vật tư thiếu, ${pos.length} vật tư thừa.`); onClose();
    } catch (e: any) { toast(e.code === 'permission-denied' ? 'Không có quyền' : e.message, 'err'); } finally { setBusy(false); }
  }
  return (
    <Modal open wide onClose={onClose} title="Kiểm kê kho"
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={busy} onClick={apply}>Ghi nhận chênh lệch</Button></>}>
      <p className="mb-3 text-sm text-slate-500">Nhập số đếm thực tế. Ô để trống = không kiểm. App tự lập biên bản hao hụt (thiếu) và phiếu nhập (thừa) ngày hôm nay.</p>
      <input className="input mb-3" placeholder="Tìm vật tư để kiểm (cả vật tư đang tồn 0)…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="max-h-[55vh] overflow-auto rounded-lg border border-slate-200">
        <table className="w-full">
          <thead className="sticky top-0 bg-slate-50"><tr><th className="th">Vật tư</th><th className="th text-right">Sổ sách</th><th className="th w-32">Thực tế</th><th className="th text-right">Chênh lệch</th></tr></thead>
          <tbody className="divide-y divide-slate-100">{items.map((i) => {
            const v = counts[i.code], df = v === undefined || v === '' ? null : Number(v) - (st[i.code] ?? 0);
            return (
              <tr key={i.code}><td className="td">{i.code} – {i.name}</td><td className="td text-right">{fmtNum(r1(st[i.code] ?? 0))} {i.unit}</td>
                <td className="td"><input type="number" step="any" className="input py-1" value={v ?? ''} onChange={(e) => setCounts({ ...counts, [i.code]: e.target.value })} /></td>
                <td className={clsx('td text-right font-semibold', df !== null && df < 0 && 'text-rose-600', df !== null && df > 0 && 'text-emerald-600')}>{df === null ? '' : `${df > 0 ? '+' : ''}${fmtNum(r1(df))}`}</td></tr>
            );
          })}</tbody>
        </table>
      </div>
    </Modal>
  );
}

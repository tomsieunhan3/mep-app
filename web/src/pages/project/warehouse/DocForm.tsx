import { useMemo, useState } from 'react';
import { addDoc, doc, serverTimestamp, updateDoc, arrayUnion } from 'firebase/firestore';
import { Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { itemsCol } from '../../../lib/hooks';
import { fmtNum } from '../../../lib/format';
import { todayStr } from '../../../lib/schedule';
import { SYSTEMS } from '../../../config/modules';
import {
  CO_OPTS, DOC_TYPES, FILE_GROUPS, contractRows, expandLocs, holdings, nextNo, quotaTable, stock, type FileGroups, type Line, type WhDoc,
} from '../../../lib/warehouse';
import { FieldInput } from '../../../components/FieldInput';
import { Button, Modal, toast } from '../../../components/ui';
import type { WH } from './WarehousePage';

const MOD = 'whDocs';
type LineIn = { code: string; text: string; qty: number | string; note: string; loc: string };
export const REASONS = ['Hao hụt thi công (cắt, nối, uốn)', 'Hư hỏng', 'Mất mát', 'Kiểm kê thiếu', 'Khác'];

export function DocForm({ W, initial, onClose, onSaved }: { W: WH; initial: Partial<WhDoc>; onClose: () => void; onSaved: (d: WhDoc) => void }) {
  const { profile, users } = useAuth();
  const type = initial.type!;
  const T = DOC_TYPES[type];
  const label = (c: string) => { const i = W.item(c); return i ? `${i.code} — ${i.name}${i.spec ? ` (${i.spec})` : ''}` : c; };
  const [f, setF] = useState<Partial<WhDoc>>({
    date: todayStr(), team: '', sup: '', note: '', reason: initial.type === 'Hao hụt' ? REASONS[0] : '', loc: '', sys: '', dn: '', insp: undefined, co: 'Có', cq: 'Có', files: {}, ...initial,
  });
  const [lines, setLines] = useState<LineIn[]>(
    (initial.lines ?? []).length ? initial.lines!.map((l) => ({ code: l.code, text: label(l.code), qty: l.qty, note: l.note ?? '', loc: l.loc ?? initial.loc ?? '' })) : [{ code: '', text: '', qty: '', note: '', loc: '' }],
  );
  const [busy, setBusy] = useState(false);
  const set = (k: keyof WhDoc, v: any) => setF((x) => ({ ...x, [k]: v }));
  const hasLoc = type === 'Xuất' || type === 'Hoàn trả';
  const others = useMemo(() => W.docs.filter((d) => d.id !== f.id), [W.docs, f.id]);
  const st = useMemo(() => stock(others), [others]);
  const hold = useMemo(() => holdings(others), [others]);
  const avail = (code: string) => (type === 'Hoàn trả' || (type === 'Hao hụt' && f.team) ? hold[f.team ?? '']?.[code] ?? 0 : st[code] ?? 0);

  function setLine(i: number, patch: Partial<LineIn>) {
    setLines((ls) => ls.map((l, j) => {
      if (j !== i) return l;
      const n = { ...l, ...patch };
      if (patch.text !== undefined) n.code = patch.text.split(' — ')[0].trim();
      return n;
    }));
  }

  async function save() {
    if (!f.date || f.date > todayStr()) return toast('Ngày không hợp lệ (không được sau hôm nay)', 'err');
    const ls: Line[] = [];
    let split = 0;
    for (const l of lines.filter((x) => x.text || x.qty)) {
      if (!W.item(l.code)) return toast(`Không tìm thấy vật tư "${l.text}" trong danh mục. Chọn từ danh sách gợi ý hoặc thêm ở tab Danh mục.`, 'err');
      if (!(Number(l.qty) > 0)) return toast(`Nhập số lượng cho ${l.code}`, 'err');
      const locs = hasLoc ? expandLocs(l.loc) : [];
      if (locs.length > 1) {
        // "Tầng 6 - Tầng 10" → tách từng tầng, chia đều (phần dư cho tầng đầu) – như app cũ
        const q = Number(l.qty), n = locs.length, isInt = Number.isInteger(q);
        const base = isInt ? Math.floor(q / n) : Math.round((q / n) * 1000) / 1000, rem = isInt ? q - base * n : Math.round((q - base * n) * 1000) / 1000;
        locs.forEach((lc, k) => { const v = base + (k === 0 ? rem : 0); if (v > 0) ls.push({ code: l.code, qty: v, note: l.note.trim(), loc: lc }); });
        split++;
      } else ls.push({ code: l.code, qty: Number(l.qty), note: l.note.trim(), ...(hasLoc ? { loc: locs[0] ?? '' } : {}) });
    }
    if (!ls.length) return toast('Thêm ít nhất một dòng vật tư', 'err');
    if ((type === 'Xuất' || type === 'Hoàn trả') && !f.team) return toast('Chọn tổ đội', 'err');
    if (type === 'Hao hụt' && !f.reason?.trim()) return toast('Chọn lý do hao hụt', 'err');
    if (type === 'Nhập' && !f.insp) return toast('Chọn tình trạng nghiệm thu vật tư đầu vào (Đạt / Không đạt)', 'err');
    if (type === 'Nhập' && f.insp === 'Không đạt' && !f.inspNote?.trim()) return toast('Ghi vướng mắc nghiệm thu (thiếu hàng, hư hỏng, sai chủng loại…)', 'err');

    // cảnh báo
    const warn: string[] = [];
    if (type !== 'Nhập') {
      const sum: Record<string, number> = {};
      ls.forEach((l) => (sum[l.code] = (sum[l.code] ?? 0) + l.qty));
      for (const c in sum) if (sum[c] > avail(c) + 1e-9) warn.push(`${c}: ${fmtNum(sum[c])} vượt ${type === 'Hoàn trả' || f.team ? 'số tổ đội đang giữ' : 'tồn kho'} (${fmtNum(avail(c))})`);
    }
    if ((type === 'Nhập' || type === 'Xuất') && W.contracts.length) {
      const after = contractRows(W.contracts, [...others, { ...(f as WhDoc), type, lines: ls }], type);
      after.filter((r) => r.st === 'over' && ls.some((l) => l.code === r.c.code)).forEach((r) => warn.push(`${r.c.code}: vượt khối lượng hợp đồng (${Math.round(r.pct)}%)`));
    }
    if (type === 'Xuất' && ls.some((l) => l.loc) && W.quotas.length) {
      const rows = quotaTable(W.quotas, [...others, { ...(f as WhDoc), type, lines: ls }]);
      rows.filter((r) => ls.some((l) => l.loc === r.loc && l.code === r.code) && r.quota > 0 && r.given > r.quota && ls.some((l) => l.code === r.code)).forEach((r) => warn.push(`${r.code}: vượt định mức ${r.loc} (${fmtNum(r.given)}/${fmtNum(r.quota)})`));
    }
    if (warn.length && !confirm(`Cảnh báo:\n• ${warn.join('\n• ')}\n\nVẫn lưu phiếu?`)) return;

    const data = {
      type, date: f.date, team: f.team ?? '', sup: f.sup ?? '', note: f.note?.trim() ?? '', reason: f.reason?.trim() ?? '',
      loc: '', sys: f.sys ?? '', dn: f.dn?.trim() ?? '', req: f.req?.trim() ?? '', lines: ls,
      ...(type === 'Nhập' ? { insp: f.insp, inspNote: f.inspNote?.trim() ?? '', co: f.co, cq: f.cq } : {}),
      files: f.files ?? {}, who: profile!.displayName,
    };
    setBusy(true);
    try {
      const h = { at: new Date().toISOString(), by: profile!.uid, action: f.id ? 'Sửa phiếu' : 'Lập phiếu', note: '' };
      if (f.id) {
        await updateDoc(doc(itemsCol(W.project.id, MOD), f.id), { ...data, updatedAt: serverTimestamp(), updatedBy: profile!.uid, history: arrayUnion(h) });
        toast(`Đã lưu phiếu${split ? ` – đã tách ${split} dòng theo tầng / zone` : ''}`); onSaved({ ...(f as WhDoc), ...data } as WhDoc);
      } else {
        const no = nextNo(W.docs, type);
        const ref = await addDoc(itemsCol(W.project.id, MOD), { ...data, no, history: [h], projectId: W.project.id, module: MOD, createdBy: profile!.uid, createdAt: serverTimestamp() });
        toast(`Đã lập ${no}${split ? ` – đã tách ${split} dòng theo tầng / zone` : ''}. Bạn có thể in biên bản.`); onSaved({ id: ref.id, no, createdBy: profile!.uid, ...data } as WhDoc);
      }
    } catch (e: any) { toast(e.code === 'permission-denied' ? 'Bạn không có quyền lập phiếu kho' : e.message, 'err'); } finally { setBusy(false); }
  }

  const teamOpts = W.teams.map((t) => t.name);
  const holdTeams = Object.entries(hold).filter(([, o]) => Object.values(o).some((v) => v > 0)).map(([t]) => t);

  return (
    <Modal open wide onClose={onClose} title={`${f.id ? `Sửa ${f.no}` : T.label} – ${T.title.toLowerCase()}`}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={busy} onClick={save}>{f.id ? 'Lưu phiếu' : 'Lập phiếu'}</Button></>}>
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <div><label className="label">Ngày *</label><input type="date" className="input" max={todayStr()} value={f.date ?? ''} onChange={(e) => set('date', e.target.value)} /></div>
          {type === 'Nhập' ? <>
            <div><label className="label">Nhà cung cấp / người giao</label><input className="input" list="wh-sup" value={f.sup ?? ''} onChange={(e) => set('sup', e.target.value)} /><datalist id="wh-sup">{W.suppliers.map((s) => <option key={s.id} value={s.name}>{s.items}</option>)}</datalist></div>
            <div><label className="label">Số phiếu giao hàng NCC</label><input className="input" value={f.dn ?? ''} onChange={(e) => set('dn', e.target.value)} /></div>
          </> : <>
            <div><label className="label">{type === 'Hao hụt' ? 'Tổ đội (bỏ trống = hao hụt tại kho)' : 'Tổ đội *'}</label>
              <select className="input" value={f.team ?? ''} onChange={(e) => set('team', e.target.value)}>
                <option value="">{type === 'Hao hụt' ? '— Tại kho —' : '— Chọn tổ đội —'}</option>
                {[...new Set([...(type === 'Xuất' ? teamOpts : [...holdTeams, ...teamOpts]), ...(f.team ? [f.team] : [])])].map((t) => <option key={t}>{t}</option>)}
              </select>
              {!teamOpts.length && <p className="mt-1 text-xs text-amber-600">Chưa có tổ đội – thêm ở tab Danh mục & tổ đội.</p>}
            </div>
            {type === 'Hao hụt'
              ? <div><label className="label">Lý do *</label><select className="input" value={f.reason ?? ''} onChange={(e) => set('reason', e.target.value)}>{[...new Set([...REASONS, ...(f.reason ? [f.reason] : [])])].map((x) => <option key={x}>{x}</option>)}</select></div>
              : <div><label className="label">Số đề xuất liên quan</label><input className="input" value={f.req ?? ''} onChange={(e) => set('req', e.target.value)} /></div>}
          </>}
        </div>
        {(type === 'Xuất' || type === 'Hoàn trả') && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="label">Hệ</label>
              <select className="input" value={f.sys ?? ''} onChange={(e) => set('sys', e.target.value)}><option value="">—</option>{SYSTEMS.map((s) => <option key={s}>{s}</option>)}</select></div>
            <p className="self-end text-xs text-slate-500">Ghi <b>vị trí từng dòng</b> như <i>Tầng 6 - Tầng 10</i>: khi lưu, dòng tự tách thành từng tầng và chia đều số lượng (phần dư cho tầng đầu). Có thể để trống.</p>
          </div>
        )}

        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-semibold">Vật tư</p>
            <Button size="sm" variant="secondary" onClick={() => setLines([...lines, { code: '', text: '', qty: '', note: '', loc: '' }])}><Plus className="h-3.5 w-3.5" />Thêm dòng</Button>
          </div>
          <datalist id="wh-locs">{[...new Set(W.quotas.map((q) => q.loc))].map((l) => <option key={l} value={l} />)}</datalist>
          <datalist id="wh-items">{W.catalog.map((i) => <option key={i.id} value={label(i.code)}>{i.area}</option>)}</datalist>
          <div className="space-y-2">
            {lines.map((l, i) => {
              const it = W.item(l.code);
              return (
                <div key={i} className={`grid gap-2 sm:items-start ${hasLoc ? 'sm:grid-cols-[2.2fr_110px_1.1fr_1fr_auto]' : 'sm:grid-cols-[2.2fr_120px_1fr_auto]'}`}>
                  <div>
                    <input className="input" list="wh-items" placeholder="Gõ mã hoặc tên vật tư…" value={l.text} onChange={(e) => setLine(i, { text: e.target.value })} />
                    {it && <p className="mt-0.5 text-xs text-slate-500">{it.area && <span className="block">{it.area}</span>}
                      {type === 'Nhập' ? `Tồn hiện tại: ${fmtNum(st[it.code] ?? 0)} ${it.unit ?? ''}` : `${type === 'Hoàn trả' || f.team ? `Tổ đội ${f.team || '?'} đang giữ` : 'Tồn kho'}: ${fmtNum(avail(it.code))} ${it.unit ?? ''}`}
                    </p>}
                  </div>
                  <input type="number" step="any" className="input" placeholder={`SL ${it?.unit ?? ''}`} value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} />
                  {hasLoc && <input className="input" list="wh-locs" placeholder="Vị trí: tầng / zone" value={l.loc} onChange={(e) => setLine(i, { loc: e.target.value })} />}
                  <input className="input" placeholder="Ghi chú dòng" value={l.note} onChange={(e) => setLine(i, { note: e.target.value })} />
                  <button className="px-2 py-2 text-slate-400 hover:text-rose-600" onClick={() => setLines(lines.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
                </div>
              );
            })}
          </div>
          {!W.catalog.length && <p className="mt-2 text-sm text-amber-600">Danh mục vật tư đang trống – thêm vật tư ở tab Danh mục & tổ đội trước.</p>}
        </div>

        {type === 'Nhập' && (
          <div className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-3">
            <div><label className="label">Nghiệm thu vật tư đầu vào *</label>
              <div className="flex gap-2">
                {(['Đạt', 'Không đạt'] as const).map((v) => (
                  <button key={v} onClick={() => set('insp', v)} className={`flex-1 rounded-lg border px-3 py-2 text-sm ${f.insp === v ? (v === 'Đạt' ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-rose-500 bg-rose-50 text-rose-700') : 'border-slate-300'}`}>{v}</button>
                ))}
              </div></div>
            <div><label className="label">Hồ sơ CO</label><select className="input" value={f.co} onChange={(e) => set('co', e.target.value)}>{CO_OPTS.map((o) => <option key={o}>{o}</option>)}</select></div>
            <div><label className="label">Hồ sơ CQ</label><select className="input" value={f.cq} onChange={(e) => set('cq', e.target.value)}>{CO_OPTS.map((o) => <option key={o}>{o}</option>)}</select></div>
            {f.insp === 'Không đạt' && <div className="sm:col-span-3"><label className="label">Vướng mắc nghiệm thu *</label><input className="input" value={f.inspNote ?? ''} onChange={(e) => set('inspNote', e.target.value)} placeholder="Thiếu hàng, hư hỏng, sai chủng loại… (chỉ ghi số lượng thực nhận đạt yêu cầu)" /></div>}
          </div>
        )}

        <div><label className="label">Ghi chú / hạng mục</label><input className="input" value={f.note ?? ''} onChange={(e) => set('note', e.target.value)} /></div>

        <div className="grid gap-3 sm:grid-cols-2">
          {FILE_GROUPS.filter((g) => !g.only || g.only === type).map((g) => (
            <div key={g.key}>
              <label className="label">{g.label}</label>
              <FieldInput field={{ key: g.key, label: g.label, type: 'files' }} value={(f.files as FileGroups)?.[g.key] ?? []} project={W.project} moduleKey={MOD}
                onChange={(v) => setF((x) => ({ ...x, files: { ...(x.files ?? {}), [g.key]: v } }))} />
            </div>
          ))}
        </div>
        {f.id && <p className="text-xs text-slate-400">Người lập: {users[f.createdBy ?? '']?.displayName}</p>}
      </div>
    </Modal>
  );
}

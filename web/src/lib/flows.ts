/**
 * Hai quy trình liên bộ phận:
 *  - LUÂN CHUYỂN VẬT TƯ giữa các dự án: projects/{bên giao}/transfers/{id}; khi duyệt có thêm bản song sinh cùng id ở dự án nhận.
 *    Hai bản luôn được ghi cùng lúc (transaction) và Firestore Rules bắt buộc giống nhau, trừ `seen` (đã xem) và `sign` (bản ký của từng bên).
 *  - CẤP PHÁT TRANG THIẾT BỊ: projects/{id}/equip/{id}
 */
import { useEffect, useMemo, useState } from 'react';
import { arrayUnion, collection, doc, onSnapshot, query, runTransaction, serverTimestamp, setDoc, updateDoc, where, type Query } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { db } from './firebase';
import { useItems } from './hooks';
import { can, isDirector, moduleEnabled } from './permissions';
import { todayStr } from './schedule';
import type { FileRef, Project } from './types';
import { useQuery } from './useAttendance';
import type { WhDoc } from './warehouse';

export type Step = { by: string; at: string; note?: string };
export type Hist = Step & { action: string };
export const trCol = (pid: string) => collection(db, 'projects', pid, 'transfers');
export const eqCol = (pid: string) => collection(db, 'projects', pid, 'equip');
export const flowErr = (e: any) => (e?.code === 'permission-denied' ? 'Bạn không có quyền, hoặc phiếu vừa được người khác xử lý' : e?.code === 'unavailable' ? 'Cần có mạng để thực hiện bước này' : e?.message ?? 'Có lỗi');
export const nowIso = () => new Date().toISOString();
export const hist = (by: string, action: string, note = ''): Hist => ({ at: nowIso(), by, action, note });
/** số phiếu kế tiếp: LC-CL-001 */
export const nextFlowNo = (pre: string, code: string, rows: { no?: string }[]) => { const p = `${pre}-${code}-`; return p + String(rows.reduce((n, r) => (r.no?.startsWith(p) ? Math.max(n, parseInt(r.no.slice(p.length)) || 0) : n), 0) + 1).padStart(3, '0'); };

// ---------------- luân chuyển vật tư ----------------
export const TR = { draft: 'Nháp', wait: 'Chờ duyệt', back: 'Trả lại', go: 'Đã duyệt', done: 'Đã nhận', off: 'Đã hủy' } as const;
export const TR_COLOR: Record<string, string> = { 'Nháp': 'bg-slate-100 text-slate-700', 'Chờ duyệt': 'bg-amber-100 text-amber-800', 'Trả lại': 'bg-rose-100 text-rose-800', 'Đã duyệt': 'bg-blue-100 text-blue-800', 'Đã nhận': 'bg-emerald-100 text-emerald-800', 'Đã hủy': 'bg-slate-200 text-slate-600' };
export const trLabel = (s: string) => (s === TR.go ? 'Đã duyệt, đang chuyển' : s);
export type TrLine = { code: string; name: string; spec: string; unit: string; qty: number; note: string };
export type Side = { id: string; name: string; code: string; addr: string };
export type Transfer = {
  id: string; no: string; date: string; month: string; from: string; to: string; a: Side; b: Side; reason: string; carrier: string; lines: TrLine[]; status: string;
  createdBy: string; projectId: string; history: Hist[]; appr?: Step; outDate?: string; recv?: Step; got?: number[]; inDate?: string; cancel?: Step; sign?: FileRef[]; seen?: string[];
};
export const shortOf = (t: Transfer) => (t.got ? t.lines.map((l, i) => ({ l, miss: l.qty - (t.got![i] ?? 0) })).filter((x) => x.miss > 1e-9) : []);

/** Phiếu kho của dự án + phiếu luân chuyển quy đổi (không lưu thêm phiếu, nên tồn kho hai bên luôn khớp phiếu luân chuyển) */
export function useWhDocs(pid: string, enabled = true) {
  const { items } = useItems(pid, 'whDocs', enabled), trs = useQuery<Transfer>(() => (enabled ? trCol(pid) : null), [pid, enabled]);
  return useMemo(() => (!items || !trs ? null : [...(items as WhDoc[]), ...trs.flatMap((t) => asWhDoc(t, pid))]), [items, trs, pid]);
}
export function asWhDoc(t: Transfer, pid: string): WhDoc[] {
  const base = { id: `tf:${t.id}`, tf: t.id, no: t.no, note: t.reason, createdBy: t.createdBy, files: { sign: t.sign ?? [] } };
  if (t.from === pid && (t.status === TR.go || t.status === TR.done)) return [{ ...base, type: 'Chuyển đi', date: t.outDate!, sup: t.b.name, lines: t.lines.map((l) => ({ code: l.code, qty: l.qty, note: l.note })) }];
  if (t.to === pid && t.status === TR.done) return [{ ...base, type: 'Nhận chuyển', date: t.inDate!, sup: t.a.name, lines: t.lines.map((l, i) => ({ code: l.code, qty: t.got?.[i] ?? 0, note: l.note })) }];
  return [];
}
/** Ghi một bước lên cả hai bản. `here` = dự án đang mở (bản đọc được để kiểm tra trạng thái mới nhất) */
export async function moveTransfer(t: Transfer, here: string, need: string, patch: Partial<Transfer>, h: Hist) {
  await runTransaction(db, async (tx) => {
    const s = await tx.get(doc(trCol(here), t.id)), cur = s.data() as Transfer | undefined;
    if (cur?.status !== need) throw new Error('Phiếu vừa được cập nhật ở máy khác, hãy xem lại');
    const p = { ...patch, history: [...(cur.history ?? []), h], updatedAt: h.at };
    if (patch.status === TR.go) { // duyệt: sinh bản cho dự án nhận
      const { id: _id, sign: _s, seen: _n, ...full } = { ...cur, ...p, id: '' };
      tx.update(doc(trCol(t.from), t.id), p); tx.set(doc(trCol(t.to), t.id), { ...full, sign: [], seen: [] });
    } else if (need === TR.go) { tx.update(doc(trCol(t.from), t.id), p); tx.update(doc(trCol(t.to), t.id), p); }
    else tx.update(doc(trCol(t.from), t.id), p);
  });
}

/** Danh bạ dự án (tên, mã) để kho chọn nơi nhận dù không thuộc dự án đó. App của Giám đốc tự cập nhật. */
export function useSites(mine: Project | null) {
  const [r, setR] = useState<Side[]>([]);
  useEffect(() => onSnapshot(doc(db, 'config', 'sites'), (s) => setR((s.exists() ? (s.data() as any).list : null) ?? []), () => {}), []);
  return r.filter((x) => x.id !== mine?.id);
}
export const sideOf = (p: Project): Side => ({ id: p.id, name: p.name, code: p.code, addr: p.location ?? '' });
export function useSyncSites(projects: Project[] | null) {
  const { profile } = useAuth(), dir = isDirector(profile), [old, setOld] = useState<string | null>(null);
  useEffect(() => (dir ? onSnapshot(doc(db, 'config', 'sites'), (s) => setOld(JSON.stringify(((s.exists() ? (s.data() as any).list : null) ?? []).map((x: Side) => [x.id, x.name, x.code, x.addr]))), () => {}) : undefined), [dir]);
  useEffect(() => {
    if (!dir || old === null || !projects?.length) return;
    const list = projects.filter((p) => !p.office && p.status !== 'done').map(sideOf);
    if (JSON.stringify(list.map((x) => [x.id, x.name, x.code, x.addr])) !== old) setDoc(doc(db, 'config', 'sites'), { list, updatedAt: serverTimestamp(), updatedBy: profile!.uid }).catch(() => {});
  }, [dir, old, projects]);
}

// ---------------- cấp phát trang thiết bị ----------------
export const EQ = { draft: 'Nháp', cht: 'Chờ CHT duyệt', dir: 'Chờ Giám đốc duyệt', work: 'Đang thực hiện', give: 'Chờ người nhận xác nhận', done: 'Hoàn tất', back: 'Trả lại', no: 'Từ chối' } as const;
export const EQ_COLOR: Record<string, string> = { 'Nháp': 'bg-slate-100 text-slate-700', 'Chờ CHT duyệt': 'bg-amber-100 text-amber-800', 'Chờ Giám đốc duyệt': 'bg-amber-100 text-amber-800', 'Đang thực hiện': 'bg-blue-100 text-blue-800', 'Chờ người nhận xác nhận': 'bg-violet-100 text-violet-800', 'Hoàn tất': 'bg-emerald-100 text-emerald-800', 'Trả lại': 'bg-rose-100 text-rose-800', 'Từ chối': 'bg-slate-200 text-slate-700' };
/** qty = đề xuất, ok = số được duyệt, who = người sử dụng */
export type EqLine = { name: string; spec: string; unit: string; qty: number; ok: number; who: string; note: string };
export type HandLine = { name: string; spec: string; unit: string; qty: number; serial: string; state: string };
export type Equip = {
  id: string; no: string; date: string; month: string; need: string; reason: string; lines: EqLine[]; recv: string; status: string; createdBy: string; projectId: string; history: Hist[];
  cht?: Step; dir?: Step; sec?: string; hand?: Step & { date: string; place: string; lines: HandLine[] }; done?: Step; sign?: FileRef[]; seen?: string[];
};
/** Chỉ huy trưởng / Giám đốc lập, hoặc nơi không có Chỉ huy trưởng (văn phòng) thì gửi thẳng Giám đốc */
export const firstStep = (p: Project, uid: string, dir: boolean) => (dir || p.members?.[uid] === 'cht' || !Object.values(p.members ?? {}).includes('cht') ? EQ.dir : EQ.cht);
export async function moveEquip(p: Project, e: Equip, need: string, patch: Partial<Equip>, h: Hist) {
  await runTransaction(db, async (tx) => {
    const ref = doc(eqCol(p.id), e.id), cur = (await tx.get(ref)).data() as Equip | undefined;
    if (cur?.status !== need) throw new Error('Đề xuất vừa được cập nhật ở máy khác, hãy xem lại');
    tx.update(ref, { ...patch, history: [...(cur.history ?? []), h], updatedAt: h.at });
  });
}

// ---------------- thông báo ----------------
export type Flow = { key: string; p: Project; title: string; text: string; status: string; color: string; to: string; act: boolean; seen: () => Promise<void> };
/** việc chờ tôi xử lý (act) và tin để biết của hai quy trình trên, ở mọi dự án của tôi */
export function useFlows(projects: Project[] | null): Flow[] {
  const { profile, perms, users } = useAuth(), uid = profile?.uid ?? '', dir = isDirector(profile);
  const [t, setT] = useState<Record<string, Transfer[]>>({}), [e, setE] = useState<Record<string, Equip[]>>({});
  const scope = (projects ?? []).filter((p) => p.status !== 'done').slice(0, 25), key = scope.map((p) => `${p.id}:${p.members?.[uid]}`).join();
  useEffect(() => {
    setT({}); setE({}); if (!uid) return;
    const off: (() => void)[] = [], d = todayStr(), prev = new Date(+d.slice(0, 4), +d.slice(5, 7) - 2, 15), months = [d.slice(0, 7), `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`];
    const on = (k: string, q: Query, set: any) => off.push(onSnapshot(q, (s) => set((o: any) => ({ ...o, [k]: s.docs.map((x) => ({ id: x.id, ...x.data() })) })), () => {}));
    scope.forEach((p) => {
      const member = !!p.members?.[uid];
      if (member && moduleEnabled(p, 'transfers')) { on(`${p.id}|o`, query(trCol(p.id), where('status', 'in', [TR.wait, TR.back, TR.go])), setT); on(`${p.id}|m`, query(trCol(p.id), where('month', 'in', months)), setT); }
      if (moduleEnabled(p, 'equip')) { on(`${p.id}|o`, query(eqCol(p.id), where('status', 'in', [EQ.cht, EQ.dir, EQ.work, EQ.give, EQ.back])), setE); if (member) on(`${p.id}|m`, query(eqCol(p.id), where('month', 'in', months)), setE); }
    });
    return () => off.forEach((f) => f());
  }, [key, uid, dir, perms]);
  const out = new Map<string, Flow>(), P = new Map(scope.map((p) => [p.id, p]));
  const add = (kind: 'transfers' | 'equip', p: Project, r: Transfer | Equip, title: string, text: string, act: boolean) => {
    if (!act && r.seen?.includes(`${uid}@${r.status}`)) return;
    out.set(kind + p.id + r.id, { key: kind + p.id + r.id, p, title, text, act, status: kind === 'equip' ? r.status : trLabel(r.status), color: (kind === 'equip' ? EQ_COLOR : TR_COLOR)[r.status], to: `/projects/${p.id}/${kind}?id=${r.id}`, seen: () => updateDoc(doc(kind === 'equip' ? eqCol(p.id) : trCol(p.id), r.id), { seen: arrayUnion(`${uid}@${r.status}`) }) });
  };
  for (const [k, rows] of Object.entries(t)) {
    const p = P.get(k.split('|')[0]); if (!p) continue; const role = p.members?.[uid], my = (a: 'approve' | 'edit') => can(profile, p, perms, 'transfers', a);
    for (const r of rows) {
      const out_ = r.from === p.id, tx = `${r.no}: ${r.a.name} → ${r.b.name}, ${r.lines.length} loại vật tư`, mine = r.createdBy === uid, miss = shortOf(r).length;
      if (r.status === TR.wait && out_ && my('approve')) add('transfers', p, r, 'Luân chuyển vật tư chờ bạn duyệt', tx, true);
      else if (r.status === TR.back && out_ && mine) add('transfers', p, r, 'Phiếu luân chuyển bị trả lại', `${tx}. Lý do: ${r.appr?.note ?? ''}`, true);
      else if (r.status === TR.go && !out_ && role === 'kho') add('transfers', p, r, 'Vật tư đang chuyển đến, chờ bạn nhận', tx, true);
      else if ([TR.go, TR.done, TR.off].includes(r.status as any) && r.appr && (role === 'tk' || (out_ ? mine && r.appr.by !== uid : role === 'cht') || (role === 'cht' && r.status !== TR.go && miss > 0) || (role === 'kho' && !out_ && r.status === TR.off)))
        add('transfers', p, r, r.status === TR.go ? 'Phiếu luân chuyển vật tư đã duyệt' : r.status === TR.off ? 'Phiếu luân chuyển đã hủy' : miss ? 'Đã nhận vật tư luân chuyển, có thiếu' : 'Đã nhận đủ vật tư luân chuyển', tx, false);
    }
  }
  for (const [k, rows] of Object.entries(e)) {
    const p = P.get(k.split('|')[0]); if (!p) continue;
    for (const r of rows) {
      const tx = `${r.no} (${p.code}): ${r.lines.slice(0, 2).map((l) => `${l.name} ×${l.ok}`).join(', ')}${r.lines.length > 2 ? '…' : ''}. ${users[r.createdBy]?.displayName ?? ''} đề xuất`, mine = r.createdBy === uid || r.recv === uid;
      if (r.status === EQ.cht && p.members?.[uid] && !dir && can(profile, p, perms, 'equip', 'approve')) add('equip', p, r, 'Đề xuất trang thiết bị chờ bạn duyệt', tx, true);
      else if (r.status === EQ.dir && dir) add('equip', p, r, 'Đề xuất trang thiết bị chờ Giám đốc duyệt', tx, true);
      else if (r.status === EQ.work && r.sec === uid) add('equip', p, r, r.done?.note ? 'Bàn giao thiết bị chưa đạt, cần làm lại' : 'Giám đốc giao bạn cấp phát trang thiết bị', r.done?.note ? `${tx}. Người nhận báo: ${r.done.note}` : tx, true);
      else if (r.status === EQ.give && r.recv === uid) add('equip', p, r, 'Xác nhận đã nhận trang thiết bị', tx, true);
      else if (r.status === EQ.back && r.createdBy === uid) add('equip', p, r, 'Đề xuất trang thiết bị bị trả lại', `${tx}. Lý do: ${r.history?.[r.history.length - 1]?.note ?? ''}`, true);
      else if (([EQ.work, EQ.no] as string[]).includes(r.status) && mine) add('equip', p, r, r.status === EQ.no ? 'Đề xuất trang thiết bị bị từ chối' : 'Đề xuất trang thiết bị đã được duyệt', tx, false);
      else if (r.status === EQ.done && (r.sec === uid || (p.members?.[uid] === 'cht') || (r.createdBy === uid && r.recv !== uid))) add('equip', p, r, 'Đã bàn giao xong trang thiết bị', tx, false);
    }
  }
  return [...out.values()].sort((a, b) => +b.act - +a.act);
}

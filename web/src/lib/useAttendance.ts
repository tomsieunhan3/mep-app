import { useCallback, useEffect, useRef, useState } from 'react';
import { GeoPoint, arrayRemove, doc, onSnapshot, query, serverTimestamp, updateDoc, where, type Query } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { S, attCol, byDirector, canDecide, leaveCol, receivers, type Att, type Leave } from './attendance';
import { isDirector } from './permissions';
import type { Project } from './types';

const rows = <T,>(s: any): T[] => s.docs.map((d: any) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }) as T);
/** theo dõi một truy vấn; null = đang tải */
export function useQuery<T>(make: () => Query | null, deps: unknown[]) {
  const [r, setR] = useState<T[] | null>(null);
  useEffect(() => { setR(null); const q = make(); if (!q) { setR([]); return; } return onSnapshot(q, (s) => setR(rows<T>(s)), () => setR([])); }, deps);
  return r;
}

export type Pos = { pt: GeoPoint; acc: number; t: number };
/**
 * Định vị: hỏi CÙNG LÚC vị trí theo mạng (Wi-Fi / nhà mạng / IP – laptop không GPS vẫn có, ra nhanh) và GPS (chính xác hơn, chậm hơn).
 * Có kết quả nào dùng ngay kết quả đó, chính xác hơn thì thay. Chỉ báo lỗi khi cả hai đều không được.
 */
export function usePosition() {
  const [pos, setPos] = useState<Pos | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const w = useRef<number>(), tm = useRef<number[]>([]), run = useRef(0);
  const stop = useCallback(() => { run.current++; if (w.current !== undefined) navigator.geolocation.clearWatch(w.current); w.current = undefined; tm.current.forEach(clearTimeout); tm.current = []; setBusy(false); }, []);
  const start = useCallback(() => {
    stop(); setErr(''); setPos(null);
    if (!navigator.geolocation) return setErr('Trình duyệt này không hỗ trợ định vị');
    setBusy(true); const id = run.current; let best = Infinity, fails = 0;
    const got = (p: GeolocationPosition) => {
      if (run.current !== id) return; const acc = Math.max(1, Math.round(p.coords.accuracy)); if (acc > best) return; best = acc;
      setPos({ pt: new GeoPoint(p.coords.latitude, p.coords.longitude), acc, t: Date.now() }); if (acc <= 20) stop();
    };
    const bad = (e: GeolocationPositionError) => {
      if (run.current !== id) return;
      if (e.code === 1) { setErr('Trình duyệt hoặc Windows đang chặn vị trí. Bấm biểu tượng bên trái địa chỉ trang → cho phép Vị trí. Trên Windows, mở Settings → Privacy & security → Location và bật cả "Location services" lẫn "Let desktop apps access your location". Xong bấm Định vị lại.'); return stop(); }
      if (++fails >= 2) { if (best === Infinity) setErr('Chưa lấy được vị trí. Bật Wi-Fi (không cần kết nối, máy dùng để dò vị trí), kiểm tra mục Location trong cài đặt máy, rồi định vị lại.'); stop(); }
    };
    navigator.geolocation.getCurrentPosition(got, bad, { enableHighAccuracy: false, maximumAge: 30000, timeout: 15000 });
    w.current = navigator.geolocation.watchPosition(got, bad, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    // đã có vị trí thì chờ GPS thêm tối đa 8 giây; chưa có thì tối đa 22 giây
    tm.current = [window.setTimeout(() => { if (best < Infinity) stop(); else tm.current.push(window.setInterval(() => { if (best < Infinity) stop(); }, 500)); }, 8000),
      window.setTimeout(() => { if (run.current !== id) return; if (best === Infinity) setErr('Chưa lấy được vị trí. Bật Wi-Fi hoặc GPS, kiểm tra mục Location trong cài đặt máy, rồi định vị lại.'); stop(); }, 22000)];
  }, [stop]);
  useEffect(() => stop, [stop]);
  return { pos, busy, err, start };
}

export type Notice = { p: Project; kind: 'att' | 'leave' | 'ot'; r: Att & Leave; decide: boolean };
/** thông báo của tôi ở các dự án: việc chờ tôi duyệt + mục chưa xem */
export function useNotices(projects: Project[] | null) {
  const { profile } = useAuth(); const [m, setM] = useState<Record<string, Notice[]>>({});
  const scope = (projects ?? []).filter((p) => p.status !== 'done').slice(0, 25);
  const key = scope.map((p) => `${p.id}:${p.members?.[profile?.uid ?? '']}:${Object.values(p.members ?? {}).includes('cht')}`).join();
  useEffect(() => {
    setM({}); if (!profile) return;
    const off: (() => void)[] = [];
    scope.forEach((p) => (['att', 'leave'] as const).forEach((kind) => {
      const c = kind === 'att' ? attCol(p.id) : leaveCol(p.id), on = (k: string, q: Query, decide: boolean) => off.push(onSnapshot(q, (s) => setM((o) => ({ ...o, [k]: rows<any>(s).map((r) => ({ p, kind, r, decide })) })), () => {}));
      on(`${p.id}${kind}n`, query(c, where('unread', 'array-contains', profile.uid)), false);
      if (isDirector(profile) || p.members?.[profile.uid] === 'cht') {
        on(`${p.id}${kind}w`, query(c, where('status', '==', S.wait)), true);
        if (kind === 'att') off.push(onSnapshot(query(c, where('otStatus', '==', S.wait)), (s) => setM((o) => ({ ...o, [`${p.id}ot`]: rows<any>(s).map((r) => ({ p, kind: 'ot' as const, r, decide: true })) })), () => {}));
      }
    }));
    return () => off.forEach((f) => f());
  }, [key, profile?.uid, profile?.role]);
  const seen = new Set<string>(), out: Notice[] = [];
  Object.values(m).flat().sort((a, b) => +b.decide - +a.decide).forEach((n) => {
    // Giám đốc chỉ được nhắc duyệt khi không có Chỉ huy trưởng duyệt thay
    if (n.decide && (!canDecide(profile, n.p, n.r.createdBy) || (isDirector(profile) && p0(n.p, profile!.uid) !== 'cht' && !byDirector(n.p, n.r.createdBy)))) return;
    const k = n.p.id + n.kind + n.r.id; if (!seen.has(k)) { seen.add(k); out.push(n); }
  });
  return out;
}
const p0 = (p: Project, u: string) => p.members?.[u];

export function useDecide(project: Project) {
  const { profile, userList } = useAuth();
  const ref = (kind: Notice['kind'], id: string) => doc(kind === 'leave' ? leaveCol(project.id) : attCol(project.id), id);
  const unread = (r: Att | Leave, k: 'off' | 'leave' | 'ot') => [...new Set([r.createdBy, ...receivers(project, userList, r.createdBy, k)])].filter((u) => u !== profile!.uid);
  return {
    decide: (kind: 'att' | 'leave', r: Att | Leave, status: string, note = '') => updateDoc(ref(kind, r.id), {
      status, decidedBy: profile!.uid, decidedAt: serverTimestamp(), decideNote: note,
      unread: unread(r, kind === 'att' ? 'off' : 'leave'),
    }),
    /** duyệt tăng ca; mins = số phút được duyệt (không vượt số đề nghị) */
    decideOt: (r: Att, status: string, mins: number, note = '') => updateDoc(ref('att', r.id), { otStatus: status, otMins: mins, otBy: profile!.uid, otAt: serverTimestamp(), otNote: note, unread: unread(r, 'ot') }),
    seen: (kind: Notice['kind'], id: string) => updateDoc(ref(kind, id), { unread: arrayRemove(profile!.uid) }),
  };
}

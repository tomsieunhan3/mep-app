/** QUẢN TRỊ: thông báo chung, bộ nhớ file Cloudflare R2, hoạt động người dùng, sao lưu dữ liệu */
import { useEffect, useRef, useState } from 'react';
import { arrayUnion, collection, doc, getDocsFromServer, onSnapshot, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { MODULES } from '../config/modules';
import { auth, db } from './firebase';
import { itemsCol } from './hooks';
import { isAdmin } from './permissions';
import { todayStr } from './schedule';
import type { Project } from './types';
import { APP_VERSION } from './version';

// ---------------- thông báo chung ----------------
export type Announce = { id: string; title: string; body: string; level: 'info' | 'important'; to: string[]; toLabel: string; until: string; on: boolean; createdBy: string; createdAt?: any; readBy: string[] };
export const annCol = () => collection(db, 'announcements');
/** những người được Quản trị cho phép gửi thông báo (config/notify, chỉ Quản trị sửa) */
export function useSenders() {
  const [s, setS] = useState<string[] | null>(null); // null = đang tải
  useEffect(() => onSnapshot(doc(db, 'config', 'notify'), (d) => setS((d.exists() ? (d.data() as any).senders : null) ?? []), () => setS([])), []);
  return s;
}
/** thông báo gửi cho tôi, còn hạn và chưa đọc */
export function useAnnouncements() {
  const { profile } = useAuth(), uid = profile?.uid ?? '', [m, setM] = useState<Record<string, Announce[]>>({}), known = useRef<Set<string> | null>(null);
  useEffect(() => {
    setM({}); known.current = null; if (!uid) return;
    // hai truy vấn riêng (gửi tất cả / gửi đích danh) để khớp Firestore Rules
    const off = ['*', uid].map((k) => onSnapshot(query(annCol(), where('on', '==', true), where('to', 'array-contains', k)), (s) => setM((o) => ({ ...o, [k]: s.docs.map((d) => ({ id: d.id, ...d.data() }) as Announce) })), () => setM((o) => ({ ...o, [k]: [] }))));
    return () => off.forEach((f) => f());
  }, [uid]);
  const t = todayStr(), ready = '*' in m && uid in m, all = new Map(Object.values(m).flat().map((a) => [a.id, a]));
  const list = [...all.values()].filter((a) => a.until >= t && a.createdBy !== uid && !a.readBy?.includes(uid)).sort((a, b) => (b.createdAt?.seconds ?? 9e12) - (a.createdAt?.seconds ?? 9e12));
  useEffect(() => { // có tin mới lúc app đang mở mà không nhìn vào: hiện thông báo trình duyệt (nếu đã cho phép)
    if (!ready) return; const ids = list.map((a) => a.id);
    if (known.current && document.hidden && typeof Notification !== 'undefined' && Notification.permission === 'granted') list.filter((a) => !known.current!.has(a.id)).forEach((a) => { try { new Notification(a.title, { body: a.body.slice(0, 160), tag: a.id, icon: '/favicon.png' }); } catch { /* điện thoại không hỗ trợ */ } });
    known.current = new Set(ids);
  }, [ready, list.map((a) => a.id).join()]);
  return { list, read: (id: string) => updateDoc(doc(annCol(), id), { readBy: arrayUnion(uid) }) };
}

// ---------------- hoạt động ----------------
export type Presence = { id: string; at: string; ver: string; device: string };
export const presCol = () => collection(db, 'presence');
/** ghi lần dùng gần nhất, tối đa mỗi giờ một lần trên mỗi máy */
export function usePresence() {
  const { profile } = useAuth(), uid = profile?.uid;
  useEffect(() => {
    if (!uid) return;
    const beat = () => {
      const k = `ceme-hoat-dong:${uid}`; try { if (document.hidden || Date.now() - Number(localStorage.getItem(k) ?? 0) < 36e5) return; localStorage.setItem(k, String(Date.now())); } catch { return; }
      setDoc(doc(presCol(), uid), { at: new Date().toISOString(), ver: String(APP_VERSION), device: /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? 'Điện thoại' : 'Máy tính' }).catch(() => {});
    };
    beat(); const t = setInterval(beat, 6e5); document.addEventListener('visibilitychange', beat); return () => { clearInterval(t); document.removeEventListener('visibilitychange', beat); };
  }, [uid]);
}

// ---------------- bộ nhớ R2 ----------------
export type R2File = { key: string; size: number; at: string; name: string; by: string; type: string };
export const FREE_BYTES = 10 * 1024 ** 3;
const API = (import.meta.env.VITE_R2_WORKER_URL || '').replace(/\/$/, '');
async function call(path: string, init?: RequestInit) {
  if (!API) throw new Error('Chưa cấu hình địa chỉ Worker (VITE_R2_WORKER_URL)');
  const t = await auth.currentUser?.getIdToken(); let r: Response;
  try { r = await fetch(API + path, { ...init, headers: { Authorization: `Bearer ${t}`, ...(init?.body ? { 'Content-Type': 'application/json' } : {}) } }); } catch { throw new Error('Không kết nối được máy chủ lưu trữ Cloudflare'); }
  if (r.status === 404) throw new Error('OLD_WORKER'); if (!r.ok) throw new Error((await r.text()) || `Lỗi ${r.status}`);
  return r.json();
}
export async function listR2(onStep?: (n: number) => void) {
  const out: R2File[] = []; let cursor = '';
  do { const r = await call(`/admin/list${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`); out.push(...r.files); cursor = r.cursor ?? ''; onStep?.(out.length); } while (cursor);
  return out;
}
export async function deleteR2(keys: string[]) { for (let i = 0; i < keys.length; i += 500) await call('/admin/delete', { method: 'POST', body: JSON.stringify({ keys: keys.slice(i, i + 500) }) }); }
export const partOf = (key: string) => { const [, pid = '', mod = ''] = key.split('/'); return { pid, mod }; };

// ---------------- đọc toàn bộ dữ liệu ----------------
/** Đọc thẳng từ máy chủ (không dùng bản lưu tạm). Lỗi ở bất kỳ phần nào thì dừng, để không kết luận / sao lưu thiếu. */
export async function readAll(o: { shared: boolean; extraMods?: string[]; onStep?: (s: string, n: number) => void }) {
  const out: Record<string, any> = {}; let n = 0;
  const take = async (q: any, base: string) => { const s = await getDocsFromServer(q); s.docs.forEach((d) => { out[`${base}/${d.id}`] = d.data(); n++; }); return s.docs; };
  const ps = await take(collection(db, 'projects'), 'projects');
  if (o.shared) for (const c of ['users', 'config', 'catalog', 'teams', 'announcements']) await take(collection(db, c), c);
  const mods = [...new Set([...MODULES.map((m) => m.key), ...(o.extraMods ?? [])])];
  for (const p of ps) {
    o.onStep?.((p.data() as Project).name ?? p.id, n);
    await Promise.all([...mods.map((m) => take(itemsCol(p.id, m), `projects/${p.id}/modules/${m}/items`)), ...['attendance', 'leaves', 'transfers', 'equip'].map((c) => take(collection(db, 'projects', p.id, c), `projects/${p.id}/${c}`))]);
  }
  return { data: out, count: n };
}
export function fileKeysIn(v: unknown, set = new Set<string>()) {
  if (typeof v === 'string') { if (v.startsWith('projects/')) set.add(v); } else if (Array.isArray(v)) v.forEach((x) => fileKeysIn(x, set)); else if (v && typeof v === 'object') Object.values(v).forEach((x) => fileKeysIn(x, set));
  return set;
}
/** File không còn phiếu nào nhắc tới. Bỏ qua file mới tải trong 2 ngày (có thể đang nằm ở phiếu chưa lưu). */
export async function findUnused(files: R2File[], onStep?: (s: string, n: number) => void) {
  const { data, count } = await readAll({ shared: false, extraMods: files.map((f) => partOf(f.key).mod).filter((m) => /^[\w-]+$/.test(m)), onStep }), used = fileKeysIn(data), old = Date.now() - 2 * 864e5;
  return { list: files.filter((f) => !used.has(f.key) && Date.parse(f.at) < old), count };
}
export const canSend = (p: any, senders: string[] | null) => isAdmin(p) || (!!p && !!senders?.includes(p.uid));

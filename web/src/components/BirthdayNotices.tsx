/**
 * Thông báo sinh nhật ở chuông, cho TẤT CẢ mọi người trong phòng: hôm nay, ngày mai và danh sách sinh nhật của tháng.
 * Tính từ ngày sinh trong hồ sơ (không lưu thêm dữ liệu); "Đã xem" ghi trên từng máy.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cake } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { monthBirthdays, upcomingBirthdays } from '../lib/birthday';
import { todayStr } from '../lib/schedule';
import { Avatar, Button } from './ui';

const KEY = 'ceme-sinh-nhat-da-xem', EV = 'ceme-sinh-nhat';
const read = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; } };
export type BirthdayNotice = { key: string; title: string; text: string; name?: string; photo?: string | null };

export function useBirthdayNotices() {
  const { userList, profile } = useAuth();
  const [seen, setSeen] = useState(read), [, tick] = useState(0);
  useEffect(() => { const f = () => setSeen(read()), t = setInterval(() => tick((n) => n + 1), 6e5); window.addEventListener(EV, f); window.addEventListener('storage', f); return () => { clearInterval(t); window.removeEventListener(EV, f); window.removeEventListener('storage', f); }; }, []);
  const d = todayStr(), month = d.slice(0, 7), out: BirthdayNotice[] = [];
  upcomingBirthdays(userList, 1).forEach((b) => {
    const me = b.u.uid === profile?.uid, now = b.daysLeft === 0; if (me && !now) return;
    out.push({ key: `${now ? 'd' : 'm'}:${d}:${b.u.uid}`, name: b.u.displayName, photo: b.u.photoURL, title: me ? 'Chúc mừng sinh nhật bạn! 🎉' : now ? `Hôm nay là sinh nhật ${b.u.displayName} 🎂` : `Ngày mai (${b.dm}) là sinh nhật ${b.u.displayName}`, text: me ? 'Cả phòng chúc bạn tuổi mới nhiều sức khỏe và niềm vui.' : [b.u.title, now ? 'Gửi lời chúc tới đồng nghiệp nhé!' : ''].filter(Boolean).join(' · ') });
  });
  const list = monthBirthdays(userList, month);
  if (list.length) out.push({ key: `t:${month}`, title: `Sinh nhật tháng ${+month.slice(5)}: ${list.length} người`, text: list.map((b) => `${b.u.displayName} (${b.dm})`).join(', ') });
  const mark = (k: string) => { try { localStorage.setItem(KEY, JSON.stringify([...read().filter((x) => x !== k), k].slice(-60))); } catch { /* trình duyệt chặn lưu */ } setSeen((s) => [...s, k]); window.dispatchEvent(new Event(EV)); };
  return { list: out.filter((x) => !seen.includes(x.key)), mark };
}

export const BirthdayRow = ({ n, onSeen, onGo }: { n: BirthdayNotice; onSeen: () => void; onGo: () => void }) => (
  <div className="flex items-start gap-3 bg-pink-50/60 px-4 py-3">
    {n.name ? <Avatar name={n.name} src={n.photo} size={32} /> : <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-pink-100 text-pink-600"><Cake className="h-4 w-4" /></span>}
    <div className="min-w-0 flex-1 text-sm"><p className="font-semibold">{n.title}</p>{n.text && <p className="text-slate-600">{n.text}</p>}{!n.name && <Link to="/#sinh-nhat" onClick={onGo} className="text-xs font-medium text-brand-600 hover:underline">Xem danh sách</Link>}</div>
    <Button size="sm" variant="secondary" onClick={onSeen}>Đã xem</Button>
  </div>
);

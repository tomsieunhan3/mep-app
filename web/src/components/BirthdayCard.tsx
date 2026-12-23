import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import clsx from 'clsx';
import { Cake, ChevronLeft, ChevronRight, Copy, PartyPopper } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { monthBirthdays, upcomingBirthdays } from '../lib/birthday';
import { isDirector } from '../lib/permissions';
import { todayStr } from '../lib/schedule';
import { Avatar, Button, toast } from './ui';

const shift = (m: string, n: number) => { const d = new Date(+m.slice(0, 4), +m.slice(5) - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

/** Lời chúc hôm nay + tổng hợp sinh nhật cả phòng theo tháng – chỉ hiện ngày/tháng, không hiện tuổi */
export function BirthdayCard() {
  const { userList, profile } = useAuth(), now = todayStr().slice(0, 7);
  const [month, setMonth] = useState(now), box = useRef<HTMLDivElement>(null), { hash, key } = useLocation();
  useEffect(() => { if (hash === '#sinh-nhat') { setMonth(now); box.current?.scrollIntoView({ block: 'center' }); } }, [hash, key]);
  const today = upcomingBirthdays(userList, 0), mine = today.some((b) => b.u.uid === profile?.uid), others = today.filter((b) => b.u.uid !== profile?.uid);
  const list = monthBirthdays(userList, month);
  // cuối tháng: nhắc luôn sinh nhật đầu tháng sau
  const next = month === now ? upcomingBirthdays(userList, 14).filter((b) => b.daysLeft > 0 && !list.some((x) => x.u.uid === b.u.uid)) : [];
  const missing = userList.filter((u) => u.active !== false && !u.dob);
  async function copy() {
    const t = `🎂 SINH NHẬT THÁNG ${+month.slice(5)}/${month.slice(0, 4)}\n${list.map((b) => `${b.dm}: ${b.u.displayName}${b.u.title ? ` – ${b.u.title}` : ''}`).join('\n')}`;
    try { await navigator.clipboard.writeText(t); toast('Đã sao chép danh sách, dán vào nhóm Zalo để gửi'); } catch { toast('Trình duyệt không cho sao chép', 'err'); }
  }
  return (
    <div className="mb-6 space-y-3">
      {mine && (
        <div className="flex items-center gap-3 rounded-xl bg-gradient-to-r from-pink-500 via-rose-500 to-amber-400 px-5 py-4 text-white shadow-sm">
          <PartyPopper className="h-7 w-7 shrink-0" />
          <div><p className="text-lg font-semibold">Chúc mừng sinh nhật {profile?.displayName.split(' ').slice(-1)[0]}! 🎉</p>
            <p className="text-sm text-white/90">Công ty Cổ phần Cơ Điện Thủ Đô chúc bạn tuổi mới thật nhiều sức khỏe, niềm vui và thành công.</p></div>
        </div>
      )}
      {others.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-pink-200 bg-pink-50 px-5 py-3">
          <div className="flex -space-x-2">{others.slice(0, 5).map((b) => <Avatar key={b.u.uid} name={b.u.displayName} src={b.u.photoURL} size={40} />)}</div>
          <div className="min-w-0 flex-1"><p className="font-semibold text-pink-900">🎂 Hôm nay là sinh nhật {others.map((b) => b.u.displayName).join(', ')}</p><p className="text-sm text-pink-800">Gửi lời chúc tới đồng nghiệp nhé!</p></div>
        </div>
      )}
      <div ref={box} id="sinh-nhat" className="card p-4">
        <div className="mb-3 flex flex-wrap items-center gap-1"><Cake className="mr-1 h-4 w-4 text-pink-500" /><p className="font-semibold">Sinh nhật tháng {+month.slice(5)}{month.slice(0, 4) !== now.slice(0, 4) ? `/${month.slice(0, 4)}` : ''}</p><span className="ml-1 text-sm text-slate-500">{list.length ? `${list.length} người` : ''}</span><span className="flex-1" />
          {list.length > 0 && <Button size="sm" variant="ghost" onClick={copy}><Copy className="h-3.5 w-3.5" />Sao chép</Button>}
          <button aria-label="Tháng trước" className="rounded-lg p-1.5 hover:bg-slate-100" onClick={() => setMonth(shift(month, -1))}><ChevronLeft className="h-4 w-4" /></button>
          {month !== now && <button className="text-xs font-medium text-brand-600 hover:underline" onClick={() => setMonth(now)}>Tháng này</button>}
          <button aria-label="Tháng sau" className="rounded-lg p-1.5 hover:bg-slate-100" onClick={() => setMonth(shift(month, 1))}><ChevronRight className="h-4 w-4" /></button></div>
        {list.length ? <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{list.map((b) => { const t = b.daysLeft === 0, past = b.daysLeft < 0; return (
          <li key={b.u.uid} className={clsx('flex items-center gap-3 rounded-xl border px-3 py-2', t ? 'border-pink-300 bg-pink-50' : 'border-slate-200')}>
            <span className={clsx('w-12 shrink-0 text-center text-sm font-semibold tabular-nums', t ? 'text-pink-600' : past ? 'text-slate-400' : 'text-slate-700')}>{b.dm}</span><Avatar name={b.u.displayName} src={b.u.photoURL} size={32} />
            <div className="min-w-0 flex-1 leading-tight"><p className={clsx('truncate text-sm font-medium', past && 'text-slate-500')}>{b.u.displayName}</p><p className={clsx('truncate text-xs', t ? 'font-semibold text-pink-600' : 'text-slate-500')}>{[t ? '🎂 Hôm nay' : b.daysLeft === 1 ? 'Ngày mai' : past ? 'Đã qua' : `Còn ${b.daysLeft} ngày`, b.u.title].filter(Boolean).join(' · ')}</p></div>
          </li>); })}</ul> : <p className="py-2 text-sm text-slate-500">Không có sinh nhật nào trong tháng này.</p>}
        {next.length > 0 && <p className="mt-3 text-sm text-slate-600">Sắp tới: {next.map((b) => `${b.u.displayName} (${b.dm})`).join(', ')}</p>}
        {profile && !profile.dob && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Bạn chưa khai ngày sinh. <Link to="/tai-khoan" className="font-medium underline">Bổ sung ở Tài khoản</Link> để mọi người biết mà chúc mừng.</p>}
        {isDirector(profile) && missing.length > 0 && <p className="mt-3 text-xs text-slate-500">Chưa khai ngày sinh ({missing.length}): {missing.map((u) => u.displayName).join(', ')}</p>}
      </div>
    </div>
  );
}

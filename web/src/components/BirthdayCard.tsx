import { Cake, PartyPopper } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { upcomingBirthdays } from '../lib/birthday';
import { Avatar } from './ui';

/** Sinh nhật hôm nay & 14 ngày tới – chỉ hiện ngày/tháng */
export function BirthdayCard() {
  const { userList, profile } = useAuth();
  const list = upcomingBirthdays(userList, 14);
  const mine = list.find((b) => b.u.uid === profile?.uid && b.daysLeft === 0);
  if (!list.length) return null;
  const today = list.filter((b) => b.daysLeft === 0 && b.u.uid !== profile?.uid);
  const soon = list.filter((b) => b.daysLeft > 0);
  return (
    <div className="mb-6 space-y-3">
      {mine && (
        <div className="flex items-center gap-3 rounded-xl bg-gradient-to-r from-pink-500 via-rose-500 to-amber-400 px-5 py-4 text-white shadow-sm">
          <PartyPopper className="h-7 w-7 shrink-0" />
          <div><p className="text-lg font-semibold">Chúc mừng sinh nhật {profile?.displayName.split(' ').slice(-1)[0]}! 🎉</p>
            <p className="text-sm text-white/90">Công ty Cổ phần Cơ Điện Thủ Đô chúc bạn tuổi mới thật nhiều sức khỏe, niềm vui và thành công.</p></div>
        </div>
      )}
      {(today.length > 0 || soon.length > 0) && (
        <div className="card p-4">
          <div className="mb-3 flex items-center gap-2"><Cake className="h-4 w-4 text-pink-500" /><p className="font-semibold">Sinh nhật đồng nghiệp</p><span className="text-xs text-slate-400">hôm nay & 14 ngày tới</span></div>
          <div className="flex flex-wrap gap-2">
            {[...today, ...soon].map((b) => (
              <div key={b.u.uid} className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 ${b.daysLeft === 0 ? 'border-pink-200 bg-pink-50' : 'border-slate-200 bg-white'}`}>
                <Avatar name={b.u.displayName} src={b.u.photoURL} size={32} />
                <div className="leading-tight">
                  <p className="text-sm font-medium">{b.u.displayName}</p>
                  <p className={`text-xs ${b.daysLeft === 0 ? 'font-semibold text-pink-600' : 'text-slate-500'}`}>
                    {b.daysLeft === 0 ? '🎂 Hôm nay' : b.daysLeft === 1 ? `Ngày mai · ${b.dm}` : `${b.dm} · còn ${b.daysLeft} ngày`}{b.u.title ? ` · ${b.u.title}` : ''}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

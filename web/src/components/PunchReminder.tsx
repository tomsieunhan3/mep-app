/** Trang Việc của tôi: nút chấm công nhanh cho dự án đang tham gia đã cài vị trí */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import { MapPin } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isOfficeRole } from '../config/roles';
import { attCol, attOf, hm, type Att } from '../lib/attendance';
import { moduleEnabled } from '../lib/permissions';
import { todayStr } from '../lib/schedule';
import type { Project } from '../lib/types';

export function PunchReminder({ projects }: { projects: Project[] }) {
  const { profile } = useAuth(), me = profile!.uid, atOffice = projects.some((p) => p.office && p.members?.[me]);
  const list = projects.filter((p) => p.status === 'active' && p.members?.[me] && (p.office || !atOffice || !isOfficeRole(p.members[me])) && moduleEnabled(p, 'timesheets') && Object.keys(attOf(p).sites).length);
  return list.length ? <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{list.slice(0, 6).map((p) => <Row key={p.id} p={p} me={me} />)}</div> : null;
}
function Row({ p, me }: { p: Project; me: string }) {
  const [r, setR] = useState<Att | null>(null), d = todayStr();
  useEffect(() => onSnapshot(doc(attCol(p.id), `${me}_${d}`), (s) => setR(s.exists() ? (s.data({ serverTimestamps: 'estimate' }) as Att) : null), () => setR(null)), [p.id, me, d]);
  return (
    <Link to={`/projects/${p.id}/timesheets?v=punch`} className="card flex items-center gap-3 p-4 transition hover:shadow-md">
      <div className={r ? 'rounded-xl bg-emerald-50 p-2.5 text-emerald-600' : 'rounded-xl bg-amber-50 p-2.5 text-amber-600'}><MapPin className="h-5 w-5" /></div>
      <div className="min-w-0 flex-1"><p className="truncate text-xs text-slate-500">{p.name}</p><p className="font-semibold">{r ? `Vào ${hm(r.ci?.at)}${r.co ? ` · Ra ${hm(r.co.at)}` : ''}` : 'Chưa chấm công hôm nay'}</p></div>
      <span className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white">{!r ? 'Vào ca' : r.co ? 'Xem' : 'Ra ca'}</span>
    </Link>
  );
}

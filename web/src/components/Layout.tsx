import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import clsx from 'clsx';
import { Building2, KeyRound, LayoutDashboard, LogOut, Menu, Network, Users, X, AlertTriangle, Gauge, RefreshCw, Cloud, CloudOff, ChartNoAxesCombined, Megaphone, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useProjects } from '../lib/hooks';
import { can, isAdmin, isDirector } from '../lib/permissions';
import { globalRoleLabel } from '../config/roles';
import { Avatar } from './ui';
import { NoticeBell } from './Notices';
import { useFlows, useSyncSites } from '../lib/flows';
import { ManpowerReminder } from './Manpower';
import { canSend, useAnnouncements, usePresence, useSenders } from '../lib/admin';
import { AnnouncePopup } from './Announcements';
import { useNotices } from '../lib/useAttendance';
import { Link } from 'react-router-dom';
import { FIREBASE_PROJECT, useNewVersion, useOnline, versionLabel } from '../lib/version';

export function Layout() {
  const { profile, logout, perms, permsInitialized, permsOutdated } = useAuth();
  const projects = useProjects();
  const manager = !!projects?.some((p) => !p.office && ['cht', 'chp', 'tk'].includes(p.members?.[profile?.uid ?? ''] ?? ''));
  const notices = useNotices(projects), flows = useFlows(projects);
  useSyncSites(projects);
  const ann = useAnnouncements(), senders = useSenders();
  usePresence();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const fresh = useNewVersion();
  const online = useOnline();

  const nav = [
    { to: '/', label: 'Việc của tôi', icon: LayoutDashboard, show: true },
    { to: '/dieu-hanh', label: 'Bảng điều hành', icon: Gauge, show: isDirector(profile) || manager },
    { to: '/bao-cao-gia-tri', label: 'Báo cáo giá trị', icon: ChartNoAxesCombined, show: isDirector(profile) || !!projects?.some((p) => can(profile, p, perms, 'boqSplit', 'view')) },
    { to: '/projects', label: 'Dự án', icon: Building2, show: true },
    { to: '/org', label: 'Sơ đồ tổ chức', icon: Network, show: true },
    { to: '/permissions', label: 'Phân quyền', icon: KeyRound, show: isDirector(profile) },
    { to: '/users', label: 'Người dùng', icon: Users, show: isAdmin(profile) },
    { to: '/quan-tri', label: isAdmin(profile) ? 'Quản trị' : 'Gửi thông báo', icon: isAdmin(profile) ? ShieldCheck : Megaphone, show: canSend(profile, senders) },
  ].filter((n) => n.show);

  const sidebar = (
    <div className="flex h-full flex-col bg-slate-900 text-slate-300">
      <div className="px-4 pb-4 pt-4">
        <div className="flex items-center justify-between">
          <Link to="/" onClick={() => setOpen(false)} className="rounded-xl bg-white px-3 py-2"><img src="/logo-ceme.png" alt="CEME" width={99} height={44} className="h-11 w-auto" /></Link>
          <NoticeBell list={notices} flows={flows} ann={ann} dark />
        </div>
        <p className="mt-3 px-1 text-sm font-semibold text-white">Phòng Kỹ thuật Thi công</p>
      </div>
      <nav className="flex-1 space-y-0.5 px-3">
        {nav.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'} onClick={() => setOpen(false)}
            className={({ isActive }) => clsx('flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition',
              isActive || (n.to !== '/' && loc.pathname.startsWith(n.to)) ? 'bg-white/10 font-medium text-white' : 'hover:bg-white/5 hover:text-white')}>
            <n.icon className="h-[18px] w-[18px]" />{n.label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-white/10 p-3">
        <div className="flex items-center gap-1 rounded-lg">
          <Link to="/tai-khoan" onClick={() => setOpen(false)} title="Tài khoản của tôi" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-2 hover:bg-white/5">
            <Avatar name={profile?.displayName} src={profile?.photoURL} size={34} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-white">{profile?.displayName}</p>
              <p className="truncate text-[11px] text-slate-300">{profile?.title || globalRoleLabel(profile?.role)} · <span className="text-slate-300">Tài khoản</span></p>
            </div>
          </Link>
          <button onClick={logout} title="Đăng xuất" className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"><LogOut className="h-4 w-4" /></button>
        </div>
        <p className="mt-1 flex items-center gap-1.5 px-2 text-[10px] text-[#9fb0c6]"
          title={online ? `Dữ liệu lưu trên Firebase (${FIREBASE_PROJECT ?? '?'}) – mọi máy đăng nhập đều thấy cùng dữ liệu, tự đồng bộ` : 'Mất mạng: đang dùng dữ liệu lưu tạm trên máy; thay đổi sẽ tự gửi lên khi có mạng lại'}>
          {online ? <Cloud className="h-3 w-3 text-emerald-400" /> : <CloudOff className="h-3 w-3 text-amber-400" />}
          <span className="truncate">{online ? 'Đã đồng bộ' : 'Ngoại tuyến'} · {versionLabel()} · {FIREBASE_PROJECT}</span>
        </p>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      <aside className="no-print fixed inset-y-0 left-0 hidden w-60 lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-64">{sidebar}</div>
          <button className="absolute left-[16.5rem] top-4 text-white" onClick={() => setOpen(false)}><X /></button>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-60 print:pl-0">
        <header className="no-print sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white/80 px-4 py-3 backdrop-blur lg:hidden">
          <button onClick={() => setOpen(true)}><Menu className="h-5 w-5" /></button>
          <img src="/logo-ceme.png" alt="CEME" width={63} height={28} className="h-7 w-auto" /><span className="min-w-0 flex-1 truncate text-sm font-semibold">Phòng Kỹ thuật Thi công</span><NoticeBell list={notices} flows={flows} ann={ann} />
        </header>
        <AnnouncePopup s={ann} />
        <ManpowerReminder projects={projects} />
        {fresh && (
          <div className="no-print flex flex-wrap items-center gap-2 border-b border-blue-200 bg-blue-50 px-6 py-2 text-sm text-blue-800">
            <RefreshCw className="h-4 w-4" />Đã có bản cập nhật mới của app.
            <button onClick={() => location.reload()} className="font-medium underline">Tải lại ngay</button>
          </div>
        )}
        {!online && (
          <div className="no-print flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-6 py-2 text-sm text-amber-800">
            <CloudOff className="h-4 w-4" />Mất mạng – đang dùng dữ liệu lưu tạm trên máy. Thay đổi sẽ tự đồng bộ khi có mạng lại.
          </div>
        )}
        {permsInitialized && permsOutdated && isDirector(profile) && (
          <div className="flex flex-wrap items-center gap-2 border-b border-amber-200 bg-amber-50 px-6 py-2 text-sm text-amber-800">
            <AlertTriangle className="h-4 w-4" />Đã có bảng phân quyền mặc định mới (mỗi bộ phận chỉ xem phần của mình).
            <Link to="/permissions" className="font-medium underline">Xem & áp dụng</Link>
          </div>
        )}
        {!permsInitialized && isDirector(profile) && (
          <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-6 py-2 text-sm text-amber-800">
            <AlertTriangle className="h-4 w-4" />Chưa khởi tạo bảng phân quyền.
            <Link to="/permissions" className="font-medium underline">Khởi tạo ngay</Link>
          </div>
        )}
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6"><Outlet /></main>
      </div>
    </div>
  );
}

import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { isAdmin, isDirector } from './lib/permissions';
import { Layout } from './components/Layout';
import { Button, Spinner, Toaster } from './components/ui';
import { FileViewer } from './components/FileViewer';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Projects from './pages/Projects';
import ProjectDetail from './pages/ProjectDetail';
import OrgPage from './pages/OrgPage';
import PermissionsPage from './pages/PermissionsPage';
import UsersPage from './pages/UsersPage';
import ControlBoard from './pages/ControlBoard';
import AccountPage from './pages/AccountPage';
import AdminPage from './pages/AdminPage';
import ValueReportPage from './pages/ValueReportPage';

function Gate() {
  const { user, profile, loading, logout } = useAuth();
  if (loading) return <Spinner className="min-h-screen" />;
  if (!user) return <Login />;
  if (!profile) return <Spinner className="min-h-screen" />;
  if (!profile.active)
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
        <Lock className="h-10 w-10 text-slate-400" />
        <p className="font-semibold">Tài khoản đã bị khóa</p>
        <p className="text-sm text-slate-500">Liên hệ quản trị hệ thống để được mở lại.</p>
        <Button variant="secondary" onClick={logout}>Đăng xuất</Button>
      </div>
    );
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="projects" element={<Projects />} />
        <Route path="projects/:id/:tab?" element={<ProjectDetail />} />
        <Route path="org" element={<OrgPage />} />
        <Route path="dieu-hanh" element={<ControlBoard />} />
        <Route path="bao-cao-gia-tri" element={<ValueReportPage />} />
        <Route path="tai-khoan" element={<AccountPage />} />
        <Route path="quan-tri" element={<AdminPage />} />
        <Route path="permissions" element={isDirector(profile) ? <PermissionsPage /> : <Navigate to="/" />} />
        <Route path="users" element={isAdmin(profile) ? <UsersPage /> : <Navigate to="/" />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Gate />
        <FileViewer />
        <Toaster />
      </BrowserRouter>
    </AuthProvider>
  );
}

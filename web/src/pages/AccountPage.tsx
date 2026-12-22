import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword, updateProfile } from 'firebase/auth';
import { Camera, KeyRound, Lock, Save, ShieldCheck, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { auth, db } from '../lib/firebase';
import { useProjects } from '../lib/hooks';
import { globalRoleLabel, roleDef } from '../config/roles';
import { PROJECT_STATUS } from '../lib/types';
import { isBirthdayToday } from '../lib/birthday';
import { Avatar, Badge, Button, PageHeader, toast } from '../components/ui';

/** Thu nhỏ ảnh đại diện về 160×160 (cắt vuông giữa ảnh) → data URL JPEG nhẹ */
function shrinkAvatar(f: File): Promise<string> {
  return new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = (e) => {
      const im = new Image();
      im.onload = () => {
        const s = Math.min(im.width, im.height), c = document.createElement('canvas');
        c.width = c.height = 160;
        c.getContext('2d')!.drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, 0, 0, 160, 160);
        ok(c.toDataURL('image/jpeg', 0.85));
      };
      im.onerror = () => no(new Error('Không đọc được ảnh'));
      im.src = e.target!.result as string;
    };
    r.readAsDataURL(f);
  });
}

export default function AccountPage() {
  const { profile, user } = useAuth();
  const projects = useProjects();
  const fileRef = useRef<HTMLInputElement>(null);
  const [f, setF] = useState({ displayName: '', title: '', phone: '', zalo: '', dob: '', note: '', photoURL: '' as string | null });
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState({ cur: '', next: '', again: '' });
  const [pwBusy, setPwBusy] = useState(false);

  useEffect(() => {
    if (profile) setF({ displayName: profile.displayName ?? '', title: profile.title ?? '', phone: profile.phone ?? '', zalo: profile.zalo ?? '', dob: profile.dob ?? '', note: (profile as any).note ?? '', photoURL: profile.photoURL ?? null });
  }, [profile?.uid]);
  if (!profile) return null;

  const isPasswordUser = !!user?.providerData?.some((p) => p.providerId === 'password');
  const myProjects = (projects ?? []).filter((p) => p.members?.[profile.uid]);
  const dirty = f.displayName !== (profile.displayName ?? '') || f.title !== (profile.title ?? '') || f.phone !== (profile.phone ?? '')
    || f.zalo !== (profile.zalo ?? '') || f.dob !== (profile.dob ?? '') || f.note !== ((profile as any).note ?? '') || (f.photoURL ?? null) !== (profile.photoURL ?? null);

  async function save() {
    const name = f.displayName.trim();
    if (!name) return toast('Họ tên không được để trống', 'err');
    if (f.phone && !/^[0-9+().\s-]{8,20}$/.test(f.phone.trim())) return toast('Số điện thoại không hợp lệ', 'err');
    if (f.dob && (f.dob > new Date().toISOString().slice(0, 10) || f.dob < '1940-01-01')) return toast('Ngày sinh không hợp lệ', 'err');
    setBusy(true);
    try {
      // chỉ gửi các trường cá nhân – vai trò / trạng thái do Quản trị quyết định (Firestore Rules cũng chặn)
      await updateDoc(doc(db, 'users', profile!.uid), {
        displayName: name, title: f.title.trim(), phone: f.phone.trim(), zalo: f.zalo.trim(), dob: f.dob, note: f.note.trim(), photoURL: f.photoURL ?? null, updatedAt: serverTimestamp(),
      });
      if (auth.currentUser && auth.currentUser.displayName !== name) await updateProfile(auth.currentUser, { displayName: name }).catch(() => {});
      toast('Đã lưu thông tin tài khoản');
    } catch (e: any) { toast(e.code === 'permission-denied' ? 'Không lưu được – thông tin không hợp lệ' : e.message, 'err'); } finally { setBusy(false); }
  }

  async function changePw() {
    if (pw.next.length < 6) return toast('Mật khẩu mới tối thiểu 6 ký tự', 'err');
    if (pw.next !== pw.again) return toast('Nhập lại mật khẩu mới không khớp', 'err');
    const u = auth.currentUser;
    if (!u?.email) return;
    setPwBusy(true);
    try {
      await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, pw.cur));
      await updatePassword(u, pw.next);
      setPw({ cur: '', next: '', again: '' });
      toast('Đã đổi mật khẩu');
    } catch (e: any) {
      toast(e.code === 'auth/invalid-credential' || e.code === 'auth/wrong-password' ? 'Mật khẩu hiện tại không đúng' : e.code === 'auth/too-many-requests' ? 'Thử sai quá nhiều lần, vui lòng đợi ít phút' : e.message, 'err');
    } finally { setPwBusy(false); }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Tài khoản của tôi" subtitle="Cập nhật thông tin cá nhân và mật khẩu đăng nhập" />
      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        {/* ---- Thông tin cá nhân ---- */}
        <div className="card p-5">
          <div className="mb-5 flex items-center gap-4">
            <div className="relative">
              <Avatar name={f.displayName} src={f.photoURL} size={84} />
              <button onClick={() => fileRef.current?.click()} title="Đổi ảnh đại diện"
                className="absolute -bottom-1 -right-1 rounded-full border-2 border-white bg-brand-600 p-1.5 text-white shadow hover:bg-brand-700"><Camera className="h-4 w-4" /></button>
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={async (e) => {
                const x = e.target.files?.[0]; e.target.value = '';
                if (x) try { setF({ ...f, photoURL: await shrinkAvatar(x) }); } catch (er: any) { toast(er.message, 'err'); }
              }} />
            </div>
            <div className="min-w-0">
              <p className="text-lg font-semibold">{f.displayName || '—'}</p>
              <p className="truncate text-sm text-slate-500">{profile.email}</p>
              {isBirthdayToday(profile) && <p className="mt-1 text-sm font-medium text-pink-600">🎂 Chúc mừng sinh nhật bạn!</p>}
              {f.photoURL && <button className="mt-1 flex items-center gap-1 text-xs text-slate-400 hover:text-rose-600" onClick={() => setF({ ...f, photoURL: null })}><Trash2 className="h-3 w-3" />Xóa ảnh</button>}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><label className="label">Họ và tên *</label><input className="input" maxLength={80} value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} /></div>
            <div><label className="label">Chức danh</label><input className="input" maxLength={80} list="acc-titles" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="VD: Kỹ sư điện" />
              <datalist id="acc-titles">{['Kỹ sư điện', 'Kỹ sư cấp thoát nước', 'Kỹ sư HVAC', 'Kỹ sư PCCC', 'Kỹ sư QS', 'Kỹ sư QC', 'Thủ kho', 'Họa viên shop drawing'].map((t) => <option key={t} value={t} />)}</datalist></div>
            <div><label className="label">Email đăng nhập</label><input className="input" disabled value={profile.email} /></div>
            <div><label className="label">Số điện thoại</label><input className="input" maxLength={20} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="09xx xxx xxx" /></div>
            <div><label className="label">Zalo</label><input className="input" maxLength={40} value={f.zalo} onChange={(e) => setF({ ...f, zalo: e.target.value })} placeholder="Số hoặc tên Zalo" /></div>
            <div><label className="label">Ngày sinh</label><input type="date" className="input" min="1940-01-01" max={new Date().toISOString().slice(0, 10)} value={f.dob} onChange={(e) => setF({ ...f, dob: e.target.value })} />
              <p className="mt-1 text-xs text-slate-400">Đồng nghiệp chỉ thấy ngày/tháng để chúc mừng sinh nhật, không thấy năm sinh.</p></div>
            <div className="sm:col-span-2"><label className="label">Chuyên môn / ghi chú</label><textarea className="input min-h-[72px]" maxLength={500} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="VD: 8 năm thi công PCCC, chứng chỉ an toàn điện bậc 4…" /></div>
          </div>
          <div className="mt-5 flex justify-end"><Button loading={busy} disabled={!dirty} onClick={save}><Save className="h-4 w-4" />Lưu thông tin</Button></div>
        </div>

        <div className="space-y-5">
          {/* ---- Vai trò: chỉ xem ---- */}
          <div className="card p-5">
            <div className="mb-3 flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-brand-600" /><p className="font-semibold">Vai trò & phân công</p></div>
            <div className="mb-3 flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
              <span className="text-slate-500">Vai trò hệ thống</span>
              <Badge className={profile.role === 'admin' ? 'bg-rose-100 text-rose-700' : profile.role === 'director' ? 'bg-brand-100 text-brand-700' : undefined}>{globalRoleLabel(profile.role)}</Badge>
            </div>
            {myProjects.length === 0 ? <p className="text-sm text-slate-400">Chưa được phân công vào dự án nào.</p> : (
              <ul className="divide-y divide-slate-100">
                {myProjects.map((p) => (
                  <li key={p.id} className="flex items-center gap-2 py-2 text-sm">
                    <Link to={`/projects/${p.id}`} className="min-w-0 flex-1 hover:text-brand-700"><b>{p.code}</b> <span className="text-slate-500">– {p.name}</span></Link>
                    <Badge className={roleDef(p.members[profile.uid])?.color}>{roleDef(p.members[profile.uid])?.label}</Badge>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 flex items-start gap-1.5 text-xs text-slate-500"><Lock className="mt-0.5 h-3 w-3 shrink-0" />Vai trò hệ thống do Quản trị cấp; vai trò trong dự án do Giám đốc dự án / Chỉ huy trưởng phân công. Bạn không tự thay đổi được.</p>
            {myProjects.some((p) => p.status !== 'done') && <p className="mt-1 text-xs text-slate-400">{myProjects.filter((p) => p.status === 'active').length} dự án {PROJECT_STATUS.active.label.toLowerCase()}</p>}
          </div>

          {/* ---- Mật khẩu ---- */}
          <div className="card p-5">
            <div className="mb-3 flex items-center gap-2"><KeyRound className="h-4 w-4 text-brand-600" /><p className="font-semibold">Đổi mật khẩu</p></div>
            {isPasswordUser ? (
              <div className="space-y-3">
                <div><label className="label">Mật khẩu hiện tại</label><input type="password" autoComplete="current-password" className="input" value={pw.cur} onChange={(e) => setPw({ ...pw, cur: e.target.value })} /></div>
                <div><label className="label">Mật khẩu mới (tối thiểu 6 ký tự)</label><input type="password" autoComplete="new-password" className="input" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></div>
                <div><label className="label">Nhập lại mật khẩu mới</label><input type="password" autoComplete="new-password" className="input" value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} /></div>
                <Button variant="secondary" loading={pwBusy} disabled={!pw.cur || !pw.next} onClick={changePw}>Đổi mật khẩu</Button>
              </div>
            ) : <p className="text-sm text-slate-500">Bạn đăng nhập bằng tài khoản Google – mật khẩu được quản lý ở Google.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

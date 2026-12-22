import { useState } from 'react';
import { createUserWithEmailAndPassword, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, updateProfile } from 'firebase/auth';
import { Droplets, Eye, EyeOff, Fan, Flame, Lock, Mail, User, Zap } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';

/** Bảng màu lấy từ logo CEME */
const CEME = { blue: '#1A66E8', navy: '#0F3A8C', red: '#D33C2A', green: '#00A05A', yellow: '#FFB400' };
const COMPANY_NAME = 'Công ty Cổ phần Cơ Điện Thủ Đô';

const ERR: Record<string, string> = {
  'auth/invalid-credential': 'Email hoặc mật khẩu không đúng',
  'auth/email-already-in-use': 'Email đã được đăng ký',
  'auth/weak-password': 'Mật khẩu tối thiểu 6 ký tự',
  'auth/invalid-email': 'Email không hợp lệ',
  'auth/too-many-requests': 'Đăng nhập sai quá nhiều lần, vui lòng thử lại sau ít phút',
  'auth/popup-closed-by-user': 'Bạn đã đóng cửa sổ đăng nhập Google',
};

const SYSTEMS = [
  { icon: Zap, label: 'Điện – ELV', color: CEME.yellow },
  { icon: Droplets, label: 'Cấp thoát nước', color: CEME.blue },
  { icon: Fan, label: 'Điều hòa thông gió', color: CEME.green },
  { icon: Flame, label: 'PCCC', color: CEME.red },
];

export default function Login() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState<{ t: 'err' | 'ok'; s: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null); setBusy(true);
    try {
      if (mode === 'login') await signInWithEmailAndPassword(auth, email, pw);
      else {
        const c = await createUserWithEmailAndPassword(auth, email, pw);
        await updateProfile(c.user, { displayName: name });
      }
    } catch (e: any) { setMsg({ t: 'err', s: ERR[e.code] ?? e.message }); } finally { setBusy(false); }
  }
  async function reset() {
    if (!email) return setMsg({ t: 'err', s: 'Nhập email trước, sau đó bấm Quên mật khẩu' });
    try { await sendPasswordResetEmail(auth, email); setMsg({ t: 'ok', s: 'Đã gửi email đặt lại mật khẩu – kiểm tra hộp thư của bạn' }); }
    catch (e: any) { setMsg({ t: 'err', s: ERR[e.code] ?? e.message }); }
  }

  const field = 'w-full rounded-xl border border-slate-200 bg-slate-50/70 py-3 pl-11 pr-3 text-[15px] outline-none transition focus:border-[#1A66E8] focus:bg-white focus:ring-4 focus:ring-[#1A66E8]/10';

  return (
    <div className="flex min-h-screen bg-white">
      {/* ===== Bên trái: thương hiệu ===== */}
      <div className="relative hidden w-[54%] overflow-hidden bg-[#F4F7FD] lg:flex lg:flex-col">
        {/* hoạ tiết vòng tròn gợi chữ C trong logo – đặt ở góc, không đè nội dung */}
        <div className="pointer-events-none absolute -bottom-40 -right-40 h-[30rem] w-[30rem] rounded-full border-[44px] opacity-[0.12]" style={{ borderColor: CEME.blue }} />
        <div className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full opacity-[0.08]" style={{ background: CEME.blue }} />
        <div className="pointer-events-none absolute right-16 top-16 h-4 w-4 rounded-full" style={{ background: `linear-gradient(135deg, ${CEME.blue} 50%, ${CEME.red} 50%)` }} />

        <div className="relative z-10 flex flex-1 flex-col justify-center px-16 py-12 xl:px-24">
          <img src="/logo-ceme.png" alt="CEME – Công ty Cổ phần Cơ Điện Thủ Đô" className="mb-10 w-[340px]" />
          <h1 className="max-w-xl text-[2.4rem] font-bold uppercase leading-[1.2] tracking-tight" style={{ color: CEME.navy }}>
            Công ty Cổ phần<br /><span style={{ color: CEME.blue }}>Cơ Điện Thủ Đô</span>
          </h1>
          <div className="mt-4 flex items-center gap-3">
            <span className="h-1 w-12 rounded-full" style={{ background: CEME.red }} />
            <p className="text-sm font-semibold uppercase tracking-[0.2em]" style={{ color: CEME.red }}>Phòng Kỹ thuật Thi công</p>
          </div>
          <div className="mt-9 grid max-w-lg grid-cols-2 gap-3">
            {SYSTEMS.map((s) => (
              <div key={s.label} className="flex items-center gap-3 rounded-xl bg-white px-4 py-3 shadow-sm ring-1 ring-slate-100">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg text-white" style={{ background: s.color }}><s.icon className="h-[18px] w-[18px]" /></span>
                <span className="text-sm font-medium text-slate-700">{s.label}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="relative z-10 px-16 pb-8 text-xs text-slate-400 xl:px-24">© {new Date().getFullYear()} {COMPANY_NAME}</div>
        <div className="flex h-1.5">{[CEME.blue, CEME.red, CEME.green, CEME.yellow].map((c) => <div key={c} className="flex-1" style={{ background: c }} />)}</div>
      </div>

      {/* ===== Bên phải: form ===== */}
      <div className="flex flex-1 flex-col">
        <div className="flex h-1.5 lg:hidden">{[CEME.blue, CEME.red, CEME.green, CEME.yellow].map((c) => <div key={c} className="flex-1" style={{ background: c }} />)}</div>
        <div className="flex flex-1 items-center justify-center px-6 py-10">
          <form onSubmit={submit} className="w-full max-w-[400px]">
            <img src="/logo-ceme.png" alt="CEME" className="mx-auto mb-6 w-52 lg:hidden" />
            <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: CEME.blue }}>{COMPANY_NAME}</p>
            <h2 className="mt-2 text-3xl font-bold text-slate-900">{mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}</h2>
            <p className="mt-1.5 text-sm text-slate-500">
              {mode === 'login' ? 'Chào mừng trở lại! Đăng nhập để tiếp tục công việc.' : 'Sau khi đăng ký, quản trị viên sẽ phân công bạn vào dự án.'}
            </p>

            <div className="mt-8 space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">Họ và tên</label>
                  <div className="relative"><User className="absolute left-4 top-3.5 h-[18px] w-[18px] text-slate-400" />
                    <input className={field} required value={name} onChange={(e) => setName(e.target.value)} placeholder="Nguyễn Văn A" /></div>
                </div>
              )}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Email</label>
                <div className="relative"><Mail className="absolute left-4 top-3.5 h-[18px] w-[18px] text-slate-400" />
                  <input className={field} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ten@ceme.vn" /></div>
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-sm font-medium text-slate-700">Mật khẩu</label>
                  {mode === 'login' && <button type="button" onClick={reset} className="text-sm font-medium hover:underline" style={{ color: CEME.blue }}>Quên mật khẩu?</button>}
                </div>
                <div className="relative"><Lock className="absolute left-4 top-3.5 h-[18px] w-[18px] text-slate-400" />
                  <input className={field + ' pr-11'} type={show ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required value={pw} onChange={(e) => setPw(e.target.value)} placeholder="••••••••" />
                  <button type="button" onClick={() => setShow(!show)} className="absolute right-3 top-3 rounded p-0.5 text-slate-400 hover:text-slate-600" title={show ? 'Ẩn' : 'Hiện'}>
                    {show ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                  </button></div>
              </div>
            </div>

            {msg && <p className={`mt-4 rounded-xl px-4 py-2.5 text-sm ${msg.t === 'err' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>{msg.s}</p>}

            <button disabled={busy} className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-[15px] font-semibold text-white shadow-lg shadow-[#1A66E8]/25 transition hover:brightness-110 disabled:opacity-60"
              style={{ background: `linear-gradient(135deg, ${CEME.blue}, ${CEME.navy})` }}>
              {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
              {mode === 'login' ? 'Đăng nhập' : 'Đăng ký'}
            </button>

            <div className="my-6 flex items-center gap-3 text-xs text-slate-400"><div className="h-px flex-1 bg-slate-200" />hoặc<div className="h-px flex-1 bg-slate-200" /></div>

            <button type="button" onClick={() => signInWithPopup(auth, googleProvider).catch((e) => setMsg({ t: 'err', s: ERR[e.code] ?? e.message }))}
              className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-white py-3 text-[15px] font-medium text-slate-700 transition hover:bg-slate-50">
              <svg className="h-[18px] w-[18px]" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
              Tiếp tục với Google
            </button>

            <p className="mt-8 text-center text-sm text-slate-500">
              {mode === 'login' ? 'Chưa có tài khoản? ' : 'Đã có tài khoản? '}
              <button type="button" className="font-semibold hover:underline" style={{ color: CEME.blue }} onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setMsg(null); }}>
                {mode === 'login' ? 'Tạo tài khoản mới' : 'Đăng nhập'}
              </button>
            </p>
          </form>
        </div>
        <p className="pb-6 text-center text-xs text-slate-400 lg:hidden">© {new Date().getFullYear()} {COMPANY_NAME}</p>
      </div>
    </div>
  );
}

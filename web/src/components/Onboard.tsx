/** Giúp người mới làm quen: thanh tab gọn theo bộ phận, hướng dẫn đầu tab, thẻ việc hằng ngày */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { deleteField, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import clsx from 'clsx';
import { ArrowDown, ArrowRight, ArrowUp, ChevronDown, CircleHelp, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { GROUPS, MODULES, getModule } from '../config/modules';
import { DAILY, HELP, MAIN_TABS, MAX_TABS, SUBS } from '../config/guide';
import { PROJECT_ROLES, roleDef } from '../config/roles';
import { plain } from '../lib/format';
import { can, isDirector, moduleEnabled } from '../lib/permissions';
import { db } from '../lib/firebase';
import type { PermMap, Project } from '../lib/types';
import { Button, Modal, toast } from './ui';

export type TabDef = { key: string; label: string; icon: any };

/** vai trò có được xem mục này không (CHT, Giám đốc: tất cả; ai cũng tự chấm công) */
const canSee = (perms: PermMap, role: string, k: string) => ['director', 'cht'].includes(role) || k === 'timesheets' || !!perms[k]?.view?.includes(role) || (k === 'qcInspections' && !!perms.records?.view?.includes(role));
/** Mục hiện sẵn của một bộ phận: Giám đốc đã chọn → mặc định → (bộ phận tự thêm) những mục được lập / sửa / duyệt */
export function mainTabs(role: string, perms: PermMap, cfg: Record<string, string[]>) {
  const list = cfg[role] ?? MAIN_TABS[role] ?? (() => {
    const own = MODULES.filter((m) => !m.hidden && !['issues', 'documents', 'timesheets'].includes(m.key) && (['create', 'edit', 'approve'] as const).some((a) => perms[m.key]?.[a]?.includes(role))).map((m) => m.key);
    return [...new Set(['timesheets', ...own, 'tasks', 'documents', 'issues'])].filter((k) => canSee(perms, role, k)).slice(0, 7);
  })();
  return list.filter((k) => getModule(k) && canSee(perms, role, k));
}
/** Tổng quan + mục của bộ phận + tab đang mở; ít tab thì hiện hết */
export function pickTabs(tabs: TabDef[], want: string[], current: string) {
  if (tabs.length <= 8) return tabs;
  const main = [tabs[0], ...want.map((k) => tabs.find((t) => t.key === k)).filter((t): t is TabDef => !!t)], cur = tabs.find((t) => t.key === current);
  return cur && !main.includes(cur) ? [...main, cur] : main;
}

export function ProjectTabs({ project, tabs, tab, role }: { project: Project; tabs: TabDef[]; tab: string; role?: string | null }) {
  const { profile, perms, tabsCfg } = useAuth(), [open, setOpen] = useState(false), [cfg, setCfg] = useState(false), bar = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null);
  const dir = isDirector(profile), mine = role ?? (dir ? 'director' : 'other'), main = pickTabs(tabs, mainTabs(mine, perms, tabsCfg), tab), more = tabs.length - main.length, to = (k: string) => `/projects/${project.id}${k === 'overview' ? '' : `/${k}`}`;
  useEffect(() => setOpen(false), [tab, project.id]);
  useEffect(() => { // màn hình hẹp: cuộn để tab đang chọn nằm giữa
    const b = bar.current, el = b?.querySelector<HTMLElement>('[data-active="1"]'); if (!b || !el) return;
    b.scrollTo({ left: Math.max(0, el.getBoundingClientRect().left - b.getBoundingClientRect().left + b.scrollLeft - (b.clientWidth - el.offsetWidth) / 2), behavior: 'smooth' });
  }, [tab]);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent | KeyboardEvent) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', off); document.addEventListener('keydown', off); return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', off); };
  }, [open]);
  const groups = [{ key: 'p', label: 'Dự án', list: tabs.filter((t) => !getModule(t.key)) }, ...GROUPS.map((g) => ({ key: g.key as string, label: g.label, list: tabs.filter((t) => getModule(t.key)?.group === g.key) }))].filter((g) => g.list.length);
  return (
    <div ref={box} className="no-print relative mb-5">
      <div className="flex items-start gap-2 rounded-xl border border-slate-300 bg-white p-1.5 shadow-card">
        <div ref={bar} className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] sm:overflow-visible [&::-webkit-scrollbar]:hidden"><div className="flex min-w-max gap-1.5 sm:min-w-0 sm:flex-wrap">
          {main.map((t) => <Link key={t.key} to={to(t.key)} data-active={tab === t.key ? '1' : undefined} className={clsx('flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-2 text-sm font-medium transition', tab === t.key ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 text-slate-700 hover:border-brand-400 hover:bg-brand-50')}><t.icon className="h-4 w-4" />{t.label}</Link>)}</div></div>
        {more > 0 && <button aria-expanded={open} onClick={() => setOpen(!open)} className={clsx('flex h-[38px] shrink-0 items-center gap-1 rounded-lg border px-3 text-sm font-medium', open ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200')}>Mục khác<ChevronDown className={clsx('h-4 w-4 transition', open && 'rotate-180')} /></button>}
      </div>
      {open && <div className="absolute inset-x-0 top-full z-30 mt-1 max-h-[70vh] overflow-y-auto rounded-xl border border-slate-300 bg-white p-4 shadow-xl">
        <div className="gap-x-6 sm:columns-2 lg:columns-3">{groups.map((g) => <div key={g.key} className="mb-4 break-inside-avoid"><p className="mb-1 text-xs font-semibold text-slate-500">{g.label}</p>
          {g.list.map((t) => <Link key={t.key} to={to(t.key)} onClick={() => setOpen(false)} className={clsx('flex items-start gap-2.5 rounded-lg px-2 py-1.5 hover:bg-slate-50', t.key === tab && 'bg-brand-50')}><t.icon className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" /><span className="text-sm"><span className="font-medium">{t.label}</span>{HELP[t.key] && <span className="block text-xs text-slate-500">{HELP[t.key].what}</span>}</span></Link>)}</div>)}</div>
        {dir && <button onClick={() => { setOpen(false); setCfg(true); }} className="mt-1 flex items-center gap-1.5 border-t border-slate-100 pt-3 text-sm font-medium text-brand-700 hover:underline"><SlidersHorizontal className="h-4 w-4" />Chọn mục hiện sẵn cho từng bộ phận</button>}</div>}
      {cfg && <TabsConfig role={mine} onClose={() => setCfg(false)} />}
    </div>
  );
}

// ---------------- ô tìm mục ----------------
/** Gõ không dấu cũng được; tìm cả mục con (kho, chấm công…). Ctrl+K để vào ô, mũi tên và Enter để mở. */
export function TabSearch({ project, tabs }: { project: Project; tabs: TabDef[] }) {
  const { profile, perms } = useAuth(), nav = useNavigate(), [q, setQ] = useState(''), [on, setOn] = useState(false), [i, setI] = useState(0), inp = useRef<HTMLInputElement>(null);
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); inp.current?.focus(); inp.current?.select(); } }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, []);
  const okSub = (n?: string) => (n === 'quota' ? can(profile, project, perms, 'quotas', 'view') : n === 'contract' ? can(profile, project, perms, 'contracts', 'view') : n === 'seeAll' ? can(profile, project, perms, 'timesheets', 'view') : n === 'manage' ? tabs.some((t) => t.key === 'settings') : true);
  const all = [...tabs.map((t) => ({ t, v: '', name: t.label, sub: HELP[t.key]?.what ?? '', words: `${t.label} ${HELP[t.key]?.what ?? ''}`, w: 0 })), ...SUBS.flatMap(([k, v, name, words, need]) => { const t = tabs.find((x) => x.key === k); return t && okSub(need) ? [{ t, v, name, sub: `Trong ${t.label}`, words: `${name} ${words} ${t.label}`, w: 1 }] : []; })];
  const ws = plain(q).split(/\s+/).filter(Boolean), p = plain(q);
  // tên trùng nguyên chữ đứng trước ("ton" ra "Tồn…" trước "Tổng…"); khi chỉ khớp từ khóa thì mục con cụ thể đứng trước tab chung
  const rank = (x: (typeof all)[0]) => { const n = plain(x.name), nw = n.split(/[^a-z0-9]+/); return ws.every((w) => nw.includes(w)) ? 1 + x.w * 0.5 : n.startsWith(p) ? 2 + x.w * 0.2 : ws.length > 1 && ` ${plain(x.words)} `.includes(` ${p} `) ? 2.4 - x.w * 0.1 : ws.every((w) => n.includes(w)) ? 2.5 + x.w * 0.2 : ` ${plain(x.words)}`.includes(` ${p}`) ? 4 - x.w * 0.5 : 5 - x.w * 0.5; };
  const list = ws.length ? all.filter((x) => { const s = plain(x.words); return ws.every((w) => s.includes(w)); }).sort((a, b) => rank(a) - rank(b)).slice(0, 8) : [];
  const go = (x?: (typeof all)[0]) => { if (!x) return; nav(`/projects/${project.id}${x.t.key === 'overview' ? '' : `/${x.t.key}`}${x.v ? `?v=${encodeURIComponent(x.v)}` : ''}`); setQ(''); setOn(false); inp.current?.blur(); };
  return (
    <div className="no-print relative w-full sm:w-80">
      <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
      <input ref={inp} role="combobox" aria-expanded={on && list.length > 0} aria-controls="tim-muc" aria-label="Tìm mục" className="input !border-slate-400 !pl-9" placeholder="Tìm mục: tồn kho, nghỉ phép…" value={q} onFocus={() => setOn(true)} onBlur={() => setTimeout(() => setOn(false), 150)} onChange={(e) => { setQ(e.target.value); setI(0); setOn(true); }}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setI(Math.min(i + 1, list.length - 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setI(Math.max(i - 1, 0)); } else if (e.key === 'Enter') go(list[i]); else if (e.key === 'Escape') { setQ(''); inp.current?.blur(); } }} />
      {on && q.trim() && <ul id="tim-muc" role="listbox" className="absolute inset-x-0 top-full z-40 mt-1 max-h-96 overflow-y-auto rounded-xl border border-slate-300 bg-white p-1 shadow-xl">{list.map((x, k) => <li key={x.t.key + x.v + x.name} role="option" aria-selected={k === i} onMouseDown={(e) => { e.preventDefault(); go(x); }} onMouseEnter={() => setI(k)} className={clsx('flex cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 text-sm', k === i && 'bg-brand-50')}><x.t.icon className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" /><span className="min-w-0"><span className="block font-medium">{x.name}</span>{x.sub && <span className="block truncate text-xs text-slate-600">{x.sub}</span>}</span></li>)}{!list.length && <li className="px-3 py-3 text-sm text-slate-600">Không có mục nào khớp, hoặc bộ phận của bạn chưa được xem mục đó.</li>}</ul>}
    </div>
  );
}

// ---------------- Giám đốc chọn mục hiện sẵn ----------------
export function TabsConfig({ role: first, onClose }: { role: string; onClose: () => void }) {
  const { profile, perms, tabsCfg } = useAuth(), roles = [{ key: 'director', label: 'Giám đốc dự án' }, ...PROJECT_ROLES.map((r) => ({ key: r.key, label: r.label }))];
  const [role, setRole] = useState(roles.some((r) => r.key === first) ? first : 'director'), [draft, setDraft] = useState<Record<string, string[]>>({}), [busy, setBusy] = useState(false);
  const list = draft[role] ?? mainTabs(role, perms, tabsCfg), set = (l: string[]) => setDraft({ ...draft, [role]: l }), n = Object.keys(draft).length;
  const toggle = (k: string) => (list.includes(k) ? set(list.filter((x) => x !== k)) : list.length >= MAX_TABS ? toast(`Chọn tối đa ${MAX_TABS} mục cho dễ nhìn`, 'err') : set([...list, k]));
  const move = (i: number, d: number) => { const a = [...list]; [a[i], a[i + d]] = [a[i + d], a[i]]; set(a); };
  async function write(map: Record<string, any>, ok: string) {
    setBusy(true);
    try { await setDoc(doc(db, 'config', 'tabs'), { map, updatedBy: profile!.uid, updatedAt: serverTimestamp() }, { merge: true }); toast(ok); return true; }
    catch (e: any) { toast(e.code === 'permission-denied' ? 'Chỉ Giám đốc / Quản trị được đổi' : e.message, 'err'); return false; } finally { setBusy(false); }
  }
  const reset = async () => { if (tabsCfg[role] && !(await write({ [role]: deleteField() }, 'Đã về mặc định'))) return; const { [role]: _, ...rest } = draft; setDraft(rest); };
  return (
    <Modal open wide onClose={onClose} title="Mục hiện sẵn cho từng bộ phận" footer={<><Button variant="secondary" onClick={onClose}>Đóng</Button><Button loading={busy} disabled={!n} onClick={async () => { if (await write(draft, 'Đã lưu, mọi người thấy ngay')) onClose(); }}>Lưu{n > 1 ? ` ${n} bộ phận` : ''}</Button></>}>
      <div className="space-y-4"><div className="flex flex-wrap items-end gap-2"><div className="min-w-[220px] flex-1"><label className="label" htmlFor="tc-r">Bộ phận</label><select id="tc-r" className="input" value={role} onChange={(e) => setRole(e.target.value)}>{roles.map((r) => <option key={r.key} value={r.key}>{r.label}{draft[r.key] ? ' (chưa lưu)' : ''}</option>)}</select></div>{(tabsCfg[role] || draft[role]) && <Button variant="secondary" disabled={busy} onClick={reset}><RotateCcw className="h-4 w-4" />Về mặc định</Button>}</div>
        <div className="grid gap-5 sm:grid-cols-[1fr_280px]">
          <div><p className="label">Tick mục bộ phận này cần dùng</p>{GROUPS.map((g) => { const ms = MODULES.filter((m) => m.group === g.key && !m.hidden && canSee(perms, role, m.key)); return ms.length > 0 && <div key={g.key} className="mb-2"><p className="text-xs font-semibold text-slate-500">{g.label}</p><div className="grid sm:grid-cols-2">{ms.map((m) => <label key={m.key} className="flex items-center gap-2 rounded-lg px-1 py-1.5 text-sm hover:bg-slate-50"><input type="checkbox" className="h-4 w-4 accent-brand-600" checked={list.includes(m.key)} onChange={() => toggle(m.key)} />{m.label}</label>)}</div></div>; })}
            <p className="mt-2 text-xs text-slate-500">Chỉ liệt kê mục bộ phận được xem. Thiếu mục nào thì tick quyền Xem ở trang Phân quyền trước. Bỏ tick không mất quyền, mục đó chuyển vào Mục khác.</p></div>
          <div><p className="label">Thứ tự trên thanh</p><ol className="space-y-1"><li className="rounded-lg bg-slate-100 px-3 py-1.5 text-sm text-slate-600">Tổng quan (luôn có)</li>{list.map((k, i) => <li key={k} className="flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1 text-sm"><span className="flex-1">{getModule(k)!.label}</span><button aria-label={`Đưa ${getModule(k)!.label} lên`} disabled={!i} className="p-1 text-slate-500 disabled:opacity-25" onClick={() => move(i, -1)}><ArrowUp className="h-4 w-4" /></button><button aria-label={`Đưa ${getModule(k)!.label} xuống`} disabled={i === list.length - 1} className="p-1 text-slate-500 disabled:opacity-25" onClick={() => move(i, 1)}><ArrowDown className="h-4 w-4" /></button></li>)}</ol></div></div>
      </div>
    </Modal>
  );
}

// ---------------- hướng dẫn đầu tab ----------------
const seenKey = (uid: string) => `ceme-huong-dan:${uid}`;
const seenOf = (uid: string): string[] => { try { return JSON.parse(localStorage.getItem(seenKey(uid)) ?? '[]'); } catch { return []; } };
/** Lần đầu mở tab thì hiện sẵn; bấm "Đã hiểu" thì thu lại, mở lại bằng nút Hướng dẫn */
export function TabHelp({ tab }: { tab: string }) {
  const { profile } = useAuth(), uid = profile?.uid ?? '', h = HELP[tab], [open, setOpen] = useState(() => !seenOf(uid).includes(tab));
  if (!h) return null;
  const close = () => { setOpen(false); try { localStorage.setItem(seenKey(uid), JSON.stringify([...new Set([...seenOf(uid), tab])])); } catch { /* không lưu được thì lần sau hiện lại */ } };
  if (!open) return <div className="no-print -mt-2 mb-3 flex justify-end"><button onClick={() => setOpen(true)} className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50"><CircleHelp className="h-4 w-4" />Hướng dẫn mục này</button></div>;
  return (
    <section aria-label="Hướng dẫn" className="no-print mb-5 rounded-xl border border-brand-200 bg-brand-50/60 p-4 text-sm">
      <div className="flex items-start gap-3"><CircleHelp className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" /><p className="flex-1 font-medium">{h.what}</p><button aria-label="Đóng hướng dẫn" onClick={close} className="rounded p-1 text-slate-500 hover:bg-white"><X className="h-4 w-4" /></button></div>
      <ol className="mt-2 grid gap-x-6 gap-y-1.5 pl-8 sm:grid-cols-2">{h.steps.map((s, i) => <li key={s} className="flex gap-2"><span className="font-semibold text-brand-700">{i + 1}.</span><span>{s}</span></li>)}</ol>
      <div className="mt-3 pl-8"><Button size="sm" onClick={close}>Đã hiểu</Button></div>
    </section>
  );
}

// ---------------- thẻ ở trang Việc của tôi ----------------
export function DailyCard({ projects }: { projects: Project[] }) {
  const { profile, perms, tabsCfg } = useAuth(), uid = profile?.uid ?? '', mine = projects.filter((p) => p.members?.[uid] && p.status !== 'done' && !p.office), [pid, setPid] = useState('');
  if (!projects.length) return (
    <section className="card mb-6 p-6"><h2 className="text-lg font-semibold">Chào mừng bạn đến với app Phòng Kỹ thuật Thi công</h2><p className="mt-1 text-sm text-slate-600">Bạn chưa được thêm vào dự án nào nên màn hình còn trống. Làm hai việc sau:</p>
      <ol className="mt-3 space-y-2 text-sm"><li>1. <Link to="/tai-khoan" className="font-medium text-brand-700 underline">Điền hồ sơ của bạn</Link>: họ tên, điện thoại, ngày sinh.</li><li>2. Báo Chỉ huy trưởng thêm bạn vào dự án, bằng email <b>{profile?.email}</b>.</li></ol></section>);
  const p = mine.find((x) => x.id === pid) ?? mine[0]; if (!p) return null;
  const role = p.members[uid], base = DAILY[role];
  // bộ phận tự thêm hoặc Giám đốc đã chọn lại mục → thẻ này đi theo đúng các mục đó
  const src: [string, string, string][] = base && !tabsCfg[role] ? base : [...(base ?? []).filter(([k]) => k === 'overview'), ...mainTabs(role, perms, tabsCfg).map((k) => (base ?? DAILY.other).find((d) => d[0] === k) ?? ([k, getModule(k)!.label, HELP[k]?.what ?? ''] as [string, string, string]))].slice(0, 8);
  const list = src.filter(([k]) => k === 'overview' || (moduleEnabled(p, k) && (k === 'timesheets' || can(profile, p, perms, k, 'view'))));
  return (
    <section className="card mb-6 p-4"><div className="mb-3 flex flex-wrap items-center gap-2"><h2 className="flex-1 font-semibold">Việc hằng ngày của {roleDef(role)?.label ?? 'bạn'}</h2>{mine.length > 1 ? <select aria-label="Dự án" className="input w-auto" value={p.id} onChange={(e) => setPid(e.target.value)}>{mine.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select> : <span className="text-sm text-slate-600">{p.name}</span>}</div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{list.map(([k, title, sub]) => { const I = getModule(k)?.icon; return <Link key={k} to={`/projects/${p.id}${k === 'overview' ? '' : `/${k}`}`} className="group flex items-start gap-3 rounded-xl border border-slate-200 p-3 transition hover:border-brand-400 hover:bg-brand-50/50">{I ? <I className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" /> : <ArrowRight className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />}<span><span className="block text-sm font-semibold group-hover:text-brand-700">{title}</span><span className="block text-xs text-slate-600">{sub}</span></span></Link>; })}</div></section>
  );
}

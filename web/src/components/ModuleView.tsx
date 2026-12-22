import { useMemo, useState } from 'react';
import { addDoc, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { BarChart3, Inbox, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import clsx from 'clsx';
import type { FieldDef, ModuleDef } from '../config/modules';
import { useAuth } from '../context/AuthContext';
import { itemsCol, useItems, useMultiItems } from '../lib/hooks';
import { can } from '../lib/permissions';
import { deleteFile } from '../lib/r2';
import { fmtDate, fmtDateTime, fmtMoney, fmtNum } from '../lib/format';
import type { FileRef, ItemRecord, Project } from '../lib/types';
import { db } from '../lib/firebase';
import { Avatar, Badge, Button, EmptyState, Modal, Spinner, toast } from './ui';
import { FieldInput, FileList } from './FieldInput';
import { ActionButtons } from './ActionButtons';

export function ModuleView({ project, module }: { project: Project; module: ModuleDef }) {
  const { profile, perms, users } = useAuth();
  const { items, error } = useItems(project.id, module.key);
  const refMods = useMemo(() => [...new Set(module.fields.filter((f) => f.type === 'ref').map((f) => f.ref!.module))], [module]);
  const refData = useMultiItems(project.id, refMods);
  const refLabel = (f: FieldDef, id: string) => { const r = refData[f.ref!.module]?.find((x) => x.id === id); return r ? f.ref!.label(r) : '(đã xóa)'; };
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [editing, setEditing] = useState<Partial<ItemRecord> | null>(null);
  const [viewing, setViewing] = useState<ItemRecord | null>(null);
  const [showAgg, setShowAgg] = useState(false);

  const p = (a: Parameters<typeof can>[4]) => can(profile, project, perms, module.key, a);
  const canCreate = p('create');
  const canEditItem = (r: ItemRecord) => p('edit') || r.createdBy === profile?.uid;
  const canApprove = p('approve');
  const approvalStatuses = module.approvalStatuses ?? [];

  const statusDef = module.fields.find((f) => f.key === module.statusField);
  const tableFields = module.fields.filter((f) => f.table);

  const filtered = useMemo(() => {
    if (!items) return [];
    const s = search.trim().toLowerCase();
    return items.filter((r) => {
      if (statusFilter && r[module.statusField!] !== statusFilter) return false;
      if (!s) return true;
      return module.fields.some((f) => {
        const v = f.type === 'user' ? users[r[f.key]]?.displayName
          : f.type === 'ref' ? [r[f.key]].flat().filter(Boolean).map((id: string) => refLabel(f, id)).join(' ') : r[f.key];
        return typeof v === 'string' && v.toLowerCase().includes(s);
      });
    });
  }, [items, search, statusFilter, users, module, refData]);

  const display = (f: FieldDef, r: ItemRecord) => {
    const v = r[f.key];
    if (v === undefined || v === null || v === '') return <span className="text-slate-300">—</span>;
    switch (f.type) {
      case 'date': return fmtDate(v);
      case 'currency': return fmtMoney(v);
      case 'number': return fmtNum(v);
      case 'user': {
        const u = users[v];
        return u ? <span className="inline-flex items-center gap-1.5"><Avatar name={u.displayName} src={u.photoURL} size={22} />{u.displayName}</span> : v;
      }
      case 'files': return <span className="text-xs text-slate-500">{(v as FileRef[]).length} file</span>;
      case 'ref': {
        const ids = [v].flat().filter(Boolean) as string[];
        if (!ids.length) return <span className="text-slate-300">—</span>;
        return <span className="line-clamp-2">{ids.map((id) => refLabel(f, id)).join('; ')}</span>;
      }
      case 'select':
        if (f.key === module.statusField) return <Badge className={module.statusColors?.[v]}>{v}</Badge>;
        return v;
      default: return <span className="line-clamp-2">{v}</span>;
    }
  };

  async function save(data: Partial<ItemRecord>) {
    const clean: Record<string, any> = {};
    for (const f of module.fields) clean[f.key] = data[f.key] ?? null;
    for (const f of module.fields) {
      if (f.required && (clean[f.key] === null || clean[f.key] === '' || (Array.isArray(clean[f.key]) && !clean[f.key].length))) {
        toast(`Vui lòng nhập "${f.label}"`, 'err');
        return false;
      }
    }
    const st = module.statusField ? clean[module.statusField] : null;
    const prevSt = data.id ? items?.find((i) => i.id === data.id)?.[module.statusField!] : null;
    if (st && st !== prevSt && approvalStatuses.includes(st)) {
      if (!canApprove) { toast(`Bạn không có quyền chuyển sang "${st}"`, 'err'); return false; }
      clean.approvedBy = profile!.uid;
      clean.approvedAt = serverTimestamp();
    }
    try {
      if (data.id) {
        await updateDoc(doc(itemsCol(project.id, module.key), data.id), { ...clean, updatedAt: serverTimestamp(), updatedBy: profile!.uid });
      } else {
        if (module.autoNo && !clean[module.autoNo.field]) {
          const { field, prefix, digits = 3 } = module.autoNo;
          const n = (items ?? []).reduce((m, i) => Math.max(m, String(i[field] ?? '').startsWith(prefix) ? parseInt(String(i[field]).slice(prefix.length)) || 0 : 0), 0);
          clean[field] = prefix + String(n + 1).padStart(digits, '0');
        }
        await addDoc(itemsCol(project.id, module.key), {
          ...clean, projectId: project.id, module: module.key,
          createdBy: profile!.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
        });
      }
      toast('Đã lưu');
      return true;
    } catch (e: any) {
      toast(e.code === 'permission-denied' ? 'Bạn không có quyền thực hiện thao tác này' : e.message, 'err');
      return false;
    }
  }

  async function remove(r: ItemRecord) {
    if (!confirm('Xóa bản ghi này? Thao tác không thể hoàn tác.')) return;
    try {
      await deleteDoc(doc(db, 'projects', project.id, 'modules', module.key, 'items', r.id));
      for (const f of module.fields.filter((x) => x.type === 'files')) {
        for (const file of (r[f.key] as FileRef[]) ?? []) deleteFile(file.key).catch(() => {});
      }
      setViewing(null);
      toast('Đã xóa');
    } catch (e: any) {
      toast(e.code === 'permission-denied' ? 'Bạn không có quyền xóa' : e.message, 'err');
    }
  }

  if (error) return <div className="card p-6 text-sm text-rose-600">Không tải được dữ liệu: {error.includes('permission') ? 'bạn không có quyền xem phân hệ này.' : error}</div>;

  return (
    <div className="card">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <input className="input pl-8" placeholder={`Tìm trong ${module.label.toLowerCase()}…`} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {statusDef && (
          <select className="input w-auto" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">Tất cả {statusDef.label.toLowerCase()}</option>
            {statusDef.options?.map((o) => <option key={o}>{o}</option>)}
          </select>
        )}
        {module.aggregate && (
          <Button variant={showAgg ? 'primary' : 'secondary'} onClick={() => setShowAgg(!showAgg)}><BarChart3 className="h-4 w-4" />{module.aggregate.label}</Button>
        )}
        {canCreate && <Button onClick={() => setEditing(Object.fromEntries(module.fields.filter((f) => f.default !== undefined).map((f) => [f.key, f.default])))}><Plus className="h-4 w-4" />Thêm mới</Button>}
      </div>

      {items === null ? <Spinner /> : showAgg && module.aggregate ? (
        <AggregateTable module={module} items={items} />
      ) : filtered.length === 0 ? (
        <EmptyState icon={Inbox} title="Chưa có dữ liệu" desc={search || statusFilter ? 'Không có kết quả phù hợp bộ lọc.' : module.description} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-slate-50">
              <tr>
                {tableFields.map((f) => <th key={f.key} className="th">{f.label}</th>)}
                {module.computed?.map((c) => <th key={c.key} className="th">{c.label}</th>)}
                <th className="th" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((r) => (
                <tr key={r.id} className="cursor-pointer hover:bg-brand-50/40" onClick={() => setViewing(r)}>
                  {tableFields.map((f) => <td key={f.key} className="td">{display(f, r)}</td>)}
                  {module.computed?.map((c) => <td key={c.key} className="td font-medium">{c.type === 'currency' ? fmtMoney(c.fn(r)) : fmtNum(c.fn(r))}</td>)}
                  <td className="td" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-end gap-1">
                      <ActionButtons size="sm" project={project} module={module} record={r} />
                      {canEditItem(r) && <button className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-brand-600" onClick={() => setEditing(r)}><Pencil className="h-4 w-4" /></button>}
                      {p('delete') && <button className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" onClick={() => remove(r)}><Trash2 className="h-4 w-4" /></button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {module.computed?.some((c) => c.type === 'currency') && (
            <div className="flex justify-end gap-6 border-t border-slate-100 px-4 py-3 text-sm">
              {module.computed.filter((c) => c.type === 'currency').map((c) => (
                <span key={c.key}>Tổng {c.label.toLowerCase()}: <b>{fmtMoney(filtered.reduce((s, r) => s + c.fn(r), 0))}</b></span>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="border-t border-slate-100 px-4 py-2 text-xs text-slate-400">{filtered.length} bản ghi</div>

      {editing && (
        <RecordForm module={module} project={project} initial={editing} canApprove={canApprove}
          onClose={() => setEditing(null)} onSave={async (d) => (await save(d)) && setEditing(null)} />
      )}
      {viewing && (
        <Modal open onClose={() => setViewing(null)} wide title={String(viewing[module.titleField] ? (module.fields.find((f) => f.key === module.titleField)?.type === 'date' ? fmtDate(viewing[module.titleField]) : viewing[module.titleField]) : module.label)}
          footer={<>
            <ActionButtons project={project} module={module} record={viewing} onDone={() => setViewing(null)} />
            {p('delete') && <Button variant="danger" onClick={() => remove(viewing)}><Trash2 className="h-4 w-4" />Xóa</Button>}
            {canEditItem(viewing) && <Button onClick={() => { setEditing(viewing); setViewing(null); }}><Pencil className="h-4 w-4" />Chỉnh sửa</Button>}
          </>}>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {module.fields.filter((f) => !(f.type === 'textarea' && !viewing[f.key])).map((f) => (
              <div key={f.key} className={clsx(f.full && 'sm:col-span-2')}>
                <dt className="label">{f.label}</dt>
                <dd className="whitespace-pre-wrap text-sm">{f.type === 'files' ? <FileList files={viewing[f.key]} /> : display(f, viewing)}</dd>
              </div>
            ))}
            {module.computed?.map((c) => (
              <div key={c.key}><dt className="label">{c.label}</dt><dd className="text-sm font-semibold">{c.type === 'currency' ? fmtMoney(c.fn(viewing)) : fmtNum(c.fn(viewing))}</dd></div>
            ))}
          </dl>
          {Array.isArray(viewing.history) && viewing.history.length > 0 && (
            <div className="mt-5 border-t border-slate-100 pt-3">
              <p className="label">Lịch sử xử lý</p>
              <ol className="space-y-2 border-l-2 border-slate-200 pl-4">
                {viewing.history.map((h: any, i: number) => (
                  <li key={i} className="relative text-sm">
                    <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-brand-500" />
                    <b>{h.action}</b> · {users[h.by]?.displayName ?? '—'} · <span className="text-slate-400">{new Date(h.at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}</span>
                    {h.note && <p className="whitespace-pre-wrap text-slate-600">{h.note}</p>}
                  </li>
                ))}
              </ol>
            </div>
          )}
          <div className="mt-5 border-t border-slate-100 pt-3 text-xs text-slate-400">
            Tạo bởi {users[viewing.createdBy]?.displayName ?? '—'} · {fmtDateTime(viewing.createdAt)}
            {viewing.updatedBy && <> · Sửa lần cuối bởi {users[viewing.updatedBy]?.displayName} · {fmtDateTime(viewing.updatedAt)}</>}
            {viewing.approvedBy && <> · <span className="text-emerald-600">Duyệt bởi {users[viewing.approvedBy]?.displayName} · {fmtDateTime(viewing.approvedAt)}</span></>}
          </div>
        </Modal>
      )}
    </div>
  );
}

function RecordForm({ module, project, initial, canApprove, onClose, onSave }: {
  module: ModuleDef; project: Project; initial: Partial<ItemRecord>; canApprove: boolean;
  onClose: () => void; onSave: (d: Partial<ItemRecord>) => Promise<unknown>;
}) {
  const [data, setData] = useState<Partial<ItemRecord>>(initial);
  const [saving, setSaving] = useState(false);
  const set = (k: string, v: any) => setData((d) => ({ ...d, [k]: v }));
  return (
    <Modal open wide onClose={onClose} title={`${initial.id ? 'Sửa' : 'Thêm'} – ${module.label}`}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Hủy</Button>
        <Button loading={saving} onClick={async () => { setSaving(true); await onSave(data); setSaving(false); }}>Lưu</Button>
      </>}>
      <div className="grid gap-4 sm:grid-cols-2">
        {module.fields.map((f) => {
          const isStatus = f.key === module.statusField;
          const field = isStatus && !canApprove
            ? { ...f, options: f.options?.filter((o) => !module.approvalStatuses?.includes(o) || o === initial[f.key]) }
            : f;
          return (
            <div key={f.key} className={clsx(f.full && 'sm:col-span-2')}>
              <label className="label">{f.label}{f.required && <span className="text-rose-500"> *</span>}</label>
              <FieldInput field={field} value={data[f.key]} onChange={(v) => set(f.key, v)} project={project} moduleKey={module.key} />
            </div>
          );
        })}
      </div>
    </Modal>
  );
}

function AggregateTable({ module, items }: { module: ModuleDef; items: ItemRecord[] }) {
  const ag = module.aggregate!;
  const rows = useMemo(() => {
    const m = new Map<string, { keys: string[]; unit: string; plus: number; minus: number }>();
    for (const r of items) {
      const keys = ag.groupBy.map((k) => String(r[k] ?? '').trim());
      const id = keys.join('||').toLowerCase();
      const row = m.get(id) ?? { keys, unit: ag.unitField ? r[ag.unitField] ?? '' : '', plus: 0, minus: 0 };
      const q = Number(r[ag.valueField]) || 0;
      if (ag.negativeWhen && ag.negativeWhen.values.includes(r[ag.negativeWhen.field])) row.minus += q; else row.plus += q;
      m.set(id, row);
    }
    return [...m.values()].sort((a, b) => a.keys[0].localeCompare(b.keys[0], 'vi'));
  }, [items, ag]);
  const label = (k: string) => module.fields.find((f) => f.key === k)?.label ?? k;
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead className="bg-slate-50"><tr>
          {ag.groupBy.map((k) => <th key={k} className="th">{label(k)}</th>)}
          <th className="th">ĐVT</th><th className="th text-right">Tổng nhập</th><th className="th text-right">Tổng xuất/trả</th><th className="th text-right">{ag.label}</th>
        </tr></thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r, i) => (
            <tr key={i}>
              {r.keys.map((k, j) => <td key={j} className="td">{k || '—'}</td>)}
              <td className="td">{r.unit}</td>
              <td className="td text-right">{fmtNum(r.plus)}</td>
              <td className="td text-right">{fmtNum(r.minus)}</td>
              <td className={clsx('td text-right font-semibold', r.plus - r.minus < 0 ? 'text-rose-600' : 'text-slate-900')}>{fmtNum(r.plus - r.minus)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

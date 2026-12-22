import { useRef, useState } from 'react';
import { FileText, Paperclip, Trash2, Upload } from 'lucide-react';
import type { FieldDef } from '../config/modules';
import { useAuth } from '../context/AuthContext';
import { fmtSize, isImage, uploadFile } from '../lib/r2';
import type { FileRef, Project } from '../lib/types';
import { roleDef } from '../config/roles';
import { useItems } from '../lib/hooks';
import { toast } from './ui';
import { viewFile } from './FileViewer';

export function FieldInput({
  field, value, onChange, project, moduleKey,
}: { field: FieldDef; value: any; onChange: (v: any) => void; project: Project; moduleKey: string }) {
  const { users } = useAuth();
  switch (field.type) {
    case 'textarea':
      return <textarea className="input min-h-[90px]" value={value ?? ''} onChange={(e) => onChange(e.target.value)} placeholder={field.placeholder} />;
    case 'number':
    case 'currency':
      return (
        <input type="number" step="any" className="input" value={value ?? ''} placeholder={field.placeholder}
          onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} />
      );
    case 'date':
      return <input type="date" className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />;
    case 'select':
      return (
        <select className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
          <option value="">— Chọn —</option>
          {field.options?.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      );
    case 'user': {
      const memberIds = Object.keys(project.members || {});
      return (
        <select className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
          <option value="">— Chọn thành viên —</option>
          {memberIds.map((uid) => (
            <option key={uid} value={uid}>
              {users[uid]?.displayName ?? uid} ({roleDef(project.members[uid])?.short})
            </option>
          ))}
        </select>
      );
    }
    case 'ref':
      return <RefInput field={field} value={value} onChange={onChange} projectId={project.id} />;
    case 'files':
      return <FilesInput value={value ?? []} onChange={onChange} projectId={project.id} moduleKey={moduleKey} />;
    default:
      return <input className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value)} placeholder={field.placeholder} />;
  }
}

function FilesInput({ value, onChange, projectId, moduleKey }: { value: FileRef[]; onChange: (v: FileRef[]) => void; projectId: string; moduleKey: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [drag, setDrag] = useState(false);

  async function handle(files: FileList | null) {
    if (!files?.length) return;
    const out = [...value];
    try {
      for (const f of Array.from(files)) {
        setProgress(0);
        out.push(await uploadFile(projectId, moduleKey, f, setProgress));
        onChange([...out]);
      }
    } catch (e: any) {
      toast(e.message || 'Upload thất bại', 'err');
    } finally {
      setProgress(null);
      if (ref.current) ref.current.value = '';
    }
  }

  return (
    <div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); handle(e.dataTransfer.files); }}
        onClick={() => ref.current?.click()}
        className={`flex cursor-pointer flex-col items-center rounded-lg border-2 border-dashed px-4 py-4 text-sm transition ${drag ? 'border-brand-500 bg-brand-50' : 'border-slate-300 hover:border-brand-400 hover:bg-slate-50'}`}
      >
        <Upload className="mb-1 h-5 w-5 text-slate-400" />
        {progress !== null ? <span className="text-brand-600">Đang tải lên… {progress}%</span> : <span className="text-slate-500">Kéo thả hoặc bấm để chọn file (ảnh, PDF, DWG, Excel…)</span>}
        <input ref={ref} type="file" multiple hidden onChange={(e) => handle(e.target.files)} />
      </div>
      {value.length > 0 && (
        <ul className="mt-2 space-y-1">
          {value.map((f) => (
            <li key={f.key} className="flex items-center gap-2 rounded-md bg-slate-50 px-2 py-1.5 text-sm">
              {isImage(f) ? <Paperclip className="h-4 w-4 text-emerald-500" /> : <FileText className="h-4 w-4 text-brand-500" />}
              <button type="button" className="flex-1 truncate text-left hover:underline" onClick={() => viewFile(f, value)}>{f.name}</button>
              <span className="text-xs text-slate-400">{fmtSize(f.size)}</span>
              <button type="button" onClick={() => onChange(value.filter((x) => x.key !== f.key))} className="text-slate-400 hover:text-rose-600"><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function FileList({ files }: { files?: FileRef[] }) {
  if (!files?.length) return <span className="text-slate-400">—</span>;
  return (
    <ul className="space-y-1">
      {files.map((f) => (
        <li key={f.key}>
          <button type="button" title="Xem file" className="inline-flex items-start gap-1.5 text-left text-sm text-brand-700 hover:underline" onClick={() => viewFile(f, files)}>
            <FileText className="mt-0.5 h-4 w-4 shrink-0" /><span className="break-words">{f.name} <span className="whitespace-nowrap text-xs text-slate-400">({fmtSize(f.size)})</span></span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Chọn bản ghi của phân hệ khác (VD: công việc tiến độ, bản vẽ, phiếu nhập) */
function RefInput({ field, value, onChange, projectId }: { field: FieldDef; value: any; onChange: (v: any) => void; projectId: string }) {
  const { items } = useItems(projectId, field.ref!.module);
  const opts = (items ?? []).filter((r) => !field.ref!.filter || field.ref!.filter(r) || (field.ref!.multi ? (value ?? []).includes(r.id) : value === r.id));
  if (!items) return <p className="text-sm text-slate-400">Đang tải…</p>;
  if (!field.ref!.multi) {
    return (
      <select className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">— Không chọn —</option>
        {opts.map((r) => <option key={r.id} value={r.id}>{field.ref!.label(r)}</option>)}
      </select>
    );
  }
  const sel: string[] = value ?? [];
  return (
    <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-slate-300 p-2">
      {opts.length === 0 && <p className="text-xs text-slate-400">Chưa có dữ liệu phù hợp.</p>}
      {opts.map((r) => (
        <label key={r.id} className="flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" className="accent-brand-600" checked={sel.includes(r.id)} onChange={(e) => onChange(e.target.checked ? [...sel, r.id] : sel.filter((x) => x !== r.id))} />
          {field.ref!.label(r)}
        </label>
      ))}
    </div>
  );
}

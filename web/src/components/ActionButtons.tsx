import { useState } from 'react';
import type { ActionDef, ModuleDef } from '../config/modules';
import { useAuth } from '../context/AuthContext';
import { availableActions, runAction } from '../lib/actions';
import type { ItemRecord, Project } from '../lib/types';
import { Button, Modal, toast } from './ui';

/** Các nút quy trình (Nhận việc, Báo xong, Duyệt...) cho 1 bản ghi */
export function ActionButtons({ project, module, record, size = 'md', onDone }: {
  project: Project; module: ModuleDef; record: ItemRecord; size?: 'sm' | 'md'; onDone?: () => void;
}) {
  const { profile, perms } = useAuth();
  const [pending, setPending] = useState<ActionDef | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const actions = availableActions(profile, project, perms, module, record);
  if (!actions.length) return null;

  async function exec(a: ActionDef, n?: string) {
    if (a.note?.required && !n?.trim()) return toast(`Vui lòng nhập "${a.note.label}"`, 'err');
    setBusy(true);
    try {
      await runAction(project, module, record, a, profile!.uid, n);
      toast(`Đã ${a.label.toLowerCase()}`);
      setPending(null); setNote('');
      onDone?.();
    } catch (e: any) {
      toast(e.code === 'permission-denied' ? 'Bạn không có quyền thực hiện thao tác này' : e.message, 'err');
    } finally { setBusy(false); }
  }

  return (
    <>
      {actions.map((a) => (
        <Button key={a.key} size={size} variant={a.tone === 'danger' ? 'secondary' : a.tone ?? 'primary'}
          className={a.tone === 'danger' ? 'text-rose-600' : undefined} loading={busy && !pending}
          onClick={(e) => { e.stopPropagation(); a.note ? setPending(a) : exec(a); }}>
          {a.label}
        </Button>
      ))}
      {pending && (
        <Modal open onClose={() => setPending(null)} title={pending.label}
          footer={<><Button variant="secondary" onClick={() => setPending(null)}>Hủy</Button><Button loading={busy} variant={pending.tone === 'danger' ? 'danger' : 'primary'} onClick={() => exec(pending, note)}>{pending.label}</Button></>}>
          <label className="label">{pending.note!.label}{pending.note!.required && <span className="text-rose-500"> *</span>}</label>
          <textarea autoFocus className="input min-h-[100px]" value={note} onChange={(e) => setNote(e.target.value)} />
        </Modal>
      )}
    </>
  );
}

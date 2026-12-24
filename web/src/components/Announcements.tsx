/** Hiện thông báo chung: tin thường ở chuông, tin quan trọng bật cửa sổ đến khi bấm Đã đọc */
import { useState } from 'react';
import { Megaphone } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { Announce } from '../lib/admin';
import { Button, Modal, toast } from './ui';

export type AnnState = { list: Announce[]; read: (id: string) => Promise<void> };
const when = (a: Announce) => (a.createdAt?.seconds ? new Date(a.createdAt.seconds * 1000).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : 'vừa xong');
const go = (s: AnnState, id: string) => s.read(id).catch(() => toast('Chưa ghi được, thử lại khi có mạng', 'err'));

export function AnnounceRow({ a, s }: { a: Announce; s: AnnState }) {
  const { users } = useAuth();
  return <div className="flex items-start gap-3 px-4 py-3"><span className="rounded-lg bg-brand-100 p-1.5 text-brand-700"><Megaphone className="h-5 w-5" /></span><div className="min-w-0 flex-1 text-sm"><p className="font-semibold">{a.title}</p><p className="whitespace-pre-wrap break-words">{a.body}</p><p className="mt-0.5 text-xs text-slate-500">{users[a.createdBy]?.displayName}, {when(a)}</p></div><Button size="sm" variant="secondary" onClick={() => go(s, a.id)}>Đã đọc</Button></div>;
}
export function AnnouncePopup({ s }: { s: AnnState }) {
  const { users } = useAuth(), a = s.list.find((x) => x.level === 'important'), [later, setLater] = useState<string[]>([]);
  if (!a || later.includes(a.id)) return null;
  return <Modal open onClose={() => setLater([...later, a.id])} title={<span className="flex items-center gap-2"><Megaphone className="h-5 w-5 text-rose-600" />Thông báo quan trọng</span>} footer={<Button onClick={() => { setLater([...later, a.id]); go(s, a.id); }}>Đã đọc</Button>}><p className="text-lg font-semibold">{a.title}</p><p className="mt-2 whitespace-pre-wrap break-words">{a.body}</p><p className="mt-3 text-xs text-slate-500">{users[a.createdBy]?.displayName}, {when(a)}</p></Modal>;
}

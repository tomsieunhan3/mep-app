import { auth } from './firebase';
import type { FileRef } from './types';

const API = (import.meta.env.VITE_R2_WORKER_URL || '').replace(/\/$/, '');

async function token() {
  const u = auth.currentUser;
  if (!u) throw new Error('Chưa đăng nhập');
  return u.getIdToken();
}

/** Upload file lên R2 thông qua Cloudflare Worker (Worker kiểm tra quyền) */
export async function uploadFile(projectId: string, moduleKey: string, file: File, onProgress?: (pct: number) => void): Promise<FileRef> {
  const t = await token();
  const url = `${API}/upload?projectId=${encodeURIComponent(projectId)}&module=${encodeURIComponent(moduleKey)}&name=${encodeURIComponent(file.name)}`;
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.setRequestHeader('Authorization', `Bearer ${t}`);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(JSON.parse(xhr.responseText));
      else reject(new Error(xhr.responseText || `Upload lỗi (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error('Không kết nối được máy chủ lưu trữ'));
    xhr.send(file);
  });
}

async function fetchBlob(key: string) {
  const t = await token();
  const res = await fetch(`${API}/file?key=${encodeURIComponent(key)}`, { headers: { Authorization: `Bearer ${t}` } });
  if (!res.ok) throw new Error(res.status === 403 ? 'Bạn không có quyền xem file này' : 'Không tải được file');
  return res.blob();
}

export async function openFile(f: FileRef) {
  const w = window.open('', '_blank');
  try {
    const url = URL.createObjectURL(await fetchBlob(f.key));
    if (w) w.location.href = url; else window.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    w?.close();
    throw e;
  }
}

export async function downloadFile(f: FileRef) {
  const url = URL.createObjectURL(await fetchBlob(f.key));
  const a = document.createElement('a');
  a.href = url; a.download = f.name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function deleteFile(key: string) {
  const t = await token();
  await fetch(`${API}/file?key=${encodeURIComponent(key)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${t}` } });
}

export const isImage = (f: FileRef) => f.type?.startsWith('image/');
export const fmtSize = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

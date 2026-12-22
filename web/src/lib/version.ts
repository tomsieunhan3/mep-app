import { useEffect, useState } from 'react';

export const APP_VERSION = __APP_VERSION__;
export const FIREBASE_PROJECT = import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined;
/** nhãn phiên bản dễ đọc: "Bản 19/12 22:40" (giờ máy) hoặc "Bản dev" */
export function versionLabel() {
  if (APP_VERSION === 'dev') return 'Bản dev (máy này)';
  const d = new Date(APP_VERSION);
  const p = (n: number) => String(n).padStart(2, '0');
  return `Bản ${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Bản web đã deploy: hỏi /version.json lúc mở, mỗi 5 phút và khi quay lại tab – có bản mới thì báo để tải lại */
export function useNewVersion() {
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (APP_VERSION === 'dev') return;
    let stop = false;
    const check = async () => {
      try {
        const r = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!r.ok) return;
        const { version } = await r.json();
        if (!stop && version && version !== APP_VERSION) setFresh(true);
      } catch { /* mất mạng – thử lại lần sau */ }
    };
    check();
    const t = setInterval(check, 5 * 60 * 1000);
    const vis = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', vis);
    return () => { stop = true; clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, []);
  return fresh;
}

/** trạng thái mạng: Firestore tự đồng bộ khi online; offline thì dùng dữ liệu lưu tạm trên máy và gửi lên khi có mạng lại */
export function useOnline() {
  const [on, setOn] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const a = () => setOn(true), b = () => setOn(false);
    window.addEventListener('online', a); window.addEventListener('offline', b);
    return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b); };
  }, []);
  return on;
}

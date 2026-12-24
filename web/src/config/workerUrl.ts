/** Địa chỉ Worker lưu file (Cloudflare R2). TRIEN-KHAI-WORKER.bat tự ghi vào đây; không phải khóa bí mật nên lưu cùng mã nguồn. */
const DEPLOYED = 'https://mep-files.codienthudo.workers.dev';
/** ưu tiên giá trị trong .env (nếu có) */
export const WORKER_URL = String(import.meta.env.VITE_R2_WORKER_URL || DEPLOYED).replace(/\/$/, '');

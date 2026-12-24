export const fmtDate = (s?: string | null) => {
  if (!s) return '';
  const [y, m, d] = s.split('-');
  return d ? `${d}/${m}/${y}` : s;
};
export const fmtMoney = (n: number) => new Intl.NumberFormat('vi-VN').format(Math.round(n || 0)) + ' ₫';
export const fmtNum = (n: number) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(n || 0);
export const today = () => new Date().toISOString().slice(0, 10);
export const initials = (name?: string) =>
  (name || '?').split(' ').filter(Boolean).slice(-2).map((w) => w[0]).join('').toUpperCase();
export const tsToDate = (ts: any) => (ts?.toDate ? ts.toDate() : null) as Date | null;
export const fmtDateTime = (ts: any) => {
  const d = tsToDate(ts);
  return d ? d.toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '';
};


/** bỏ dấu, chữ thường: để tìm "cham cong" ra "Chấm công" */
export const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().trim();

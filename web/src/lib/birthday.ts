import type { UserProfile } from './types';

const pad = (n: number) => String(n).padStart(2, '0');
const localToday = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };

/** Ngày sinh nhật kế tiếp (tính từ hôm nay). 29/02 năm không nhuận → 28/02 */
function nextOccurrence(dob: string, from = localToday()) {
  const [, m, d] = dob.split('-').map(Number);
  const make = (y: number) => { const last = new Date(y, m, 0).getDate(); return new Date(y, m - 1, Math.min(d, last)); };
  let x = make(from.getFullYear());
  if (x < from) x = make(from.getFullYear() + 1);
  return x;
}

export type Birthday = { u: UserProfile; date: Date; daysLeft: number; dm: string; age?: number };

/** Sinh nhật trong `days` ngày tới (gồm hôm nay), sắp xếp gần nhất trước */
export function upcomingBirthdays(users: UserProfile[], days = 14): Birthday[] {
  const t = localToday();
  return users
    .filter((u) => u.active !== false && u.dob && /^\d{4}-\d{2}-\d{2}$/.test(u.dob))
    .map((u) => {
      const date = nextOccurrence(u.dob!, t);
      const daysLeft = Math.round((date.getTime() - t.getTime()) / 864e5);
      return { u, date, daysLeft, dm: `${pad(date.getDate())}/${pad(date.getMonth() + 1)}`, age: date.getFullYear() - +u.dob!.slice(0, 4) };
    })
    .filter((b) => b.daysLeft <= days)
    .sort((a, b) => a.daysLeft - b.daysLeft || a.u.displayName.localeCompare(b.u.displayName, 'vi'));
}

/** Mọi sinh nhật trong một tháng ("2026-12"), theo thứ tự ngày; daysLeft âm = đã qua */
export function monthBirthdays(users: UserProfile[], month: string): Birthday[] {
  const [y, m] = month.split('-').map(Number), t = localToday(), last = new Date(y, m, 0).getDate();
  return users.filter((u) => u.active !== false && /^\d{4}-\d{2}-\d{2}$/.test(u.dob ?? '') && +u.dob!.slice(5, 7) === m).map((u) => {
    const date = new Date(y, m - 1, Math.min(+u.dob!.slice(8), last));
    return { u, date, daysLeft: Math.round((date.getTime() - t.getTime()) / 864e5), dm: `${pad(date.getDate())}/${pad(m)}` };
  }).sort((a, b) => a.date.getTime() - b.date.getTime() || a.u.displayName.localeCompare(b.u.displayName, 'vi'));
}

export const isBirthdayToday = (u?: UserProfile | null) => !!u?.dob && upcomingBirthdays([u], 0).length > 0;
export const dobDM = (dob?: string) => (dob ? `${dob.slice(8, 10)}/${dob.slice(5, 7)}` : '');

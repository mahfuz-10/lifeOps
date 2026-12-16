// Numbers, dates and times in the reader's language.
// Bangla: Bangla digits and Bangla month/day names. English: plain digits.

import { isBn, tr } from './i18n';

const DIGITS = '০১২৩৪৫৬৭৮৯';

/** Localised digits: 18 → "১৮" in Bangla, "18" in English. */
export const bn = (v: number | string): string => (isBn() ? String(v).replace(/[0-9]/g, (d) => DIGITS[Number(d)]) : String(v));

/** 1000 → "১,০০০" / "1,000" (South Asian grouping) */
export const bnNum = (n: number): string => bn(n.toLocaleString('en-IN'));

/** 1.2 → "১.২" */
export const bnKm = (km: number): string => bn(km.toFixed(1));

const MONTHS_BN = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_SHORT_BN = ['জানু.', 'ফেব্রু.', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টে.', 'অক্টো.', 'নভে.', 'ডিসে.'];
const MONTHS_SHORT_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS_BN = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];
const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAYS_SHORT_BN = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহ.', 'শুক্র', 'শনি'];
const DAYS_SHORT_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const months = () => (isBn() ? MONTHS_BN : MONTHS_EN);
const monthsShort = () => (isBn() ? MONTHS_SHORT_BN : MONTHS_SHORT_EN);
export const daysShortList = () => (isBn() ? DAYS_SHORT_BN : DAYS_SHORT_EN);

const DAY = 86_400_000;

export const startOfDay = (t: number | Date): Date => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d;
};
export const addDays = (t: number | Date, n: number): Date => {
  const d = new Date(t);
  d.setDate(d.getDate() + n);
  return d;
};
/** whole calendar days from b to a (a − b) */
export const dayDiff = (a: number | Date, b: number | Date): number =>
  Math.round((startOfDay(a).getTime() - startOfDay(b).getTime()) / DAY);

/** Saturday that starts the week containing t (the Bangladeshi week runs Sat → Fri) */
export const weekStart = (t: number | Date): Date => {
  const d = startOfDay(t);
  return addDays(d, -((d.getDay() + 1) % 7));
};

/** "১৮ ডিসেম্বর" / "18 December" */
export const dayMonth = (t: number): string => {
  const d = new Date(t);
  return `${bn(d.getDate())} ${months()[d.getMonth()]}`;
};
/** "১৮ ডিসে." / "18 Dec" */
export const dayMonthShort = (t: number): string => {
  const d = new Date(t);
  return `${bn(d.getDate())} ${monthsShort()[d.getMonth()]}`;
};
/** "শুক্রবার, ১৮ ডিসেম্বর" / "Friday, 18 December" */
export const fullDate = (t: number): string => `${(isBn() ? DAYS_BN : DAYS_EN)[new Date(t).getDay()]}, ${dayMonth(t)}`;
export const monthName = (t: number): string => months()[new Date(t).getMonth()];
export const dayShort = (t: number): string => daysShortList()[new Date(t).getDay()];
/** "০৬", "১৮" — two-digit day for timeline rows */
export const day2 = (t: number): string => bn(String(new Date(t).getDate()).padStart(2, '0'));

/** "সকাল ৯টা" / "9 AM", "রাত ১১:৫৯" / "11:59 PM" */
export const clock = (t: number): string => {
  const d = new Date(t);
  const h = d.getHours();
  const m = d.getMinutes();
  const h12 = h % 12 === 0 ? 12 : h % 12;
  if (!isBn()) return `${h12}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'AM' : 'PM'}`;
  const part = h < 4 ? 'রাত' : h < 6 ? 'ভোর' : h < 12 ? 'সকাল' : h < 15 ? 'দুপুর' : h < 18 ? 'বিকেল' : h < 20 ? 'সন্ধ্যা' : 'রাত';
  return `${part} ${bn(h12)}${m ? ':' + bn(String(m).padStart(2, '0')) : 'টা'}`;
};

/** "৩ দিন বাকি" / "3 days left" … */
export const daysLeft = (deadline: number, now: number): string => {
  const n = dayDiff(deadline, now);
  if (deadline < now) return tr('সময় শেষ', 'Closed');
  if (n <= 0) return tr('আজ শেষ দিন', 'Last day today');
  if (n === 1) return tr('কাল শেষ দিন', 'Last day tomorrow');
  return tr(`${bn(n)} দিন বাকি`, `${n} days left`);
};
/** "১৩ দিন পরে" / "in 13 days" */
export const daysAhead = (t: number, now: number): string => {
  const n = dayDiff(t, now);
  if (n <= 0) return tr('আজ', 'Today');
  if (n === 1) return tr('কাল', 'Tomorrow');
  return tr(`${bn(n)} দিন পরে`, `In ${n} days`);
};
/** "৫ মাস আগে" / "5 months ago" */
export const monthsAgo = (t: number, now: number): string => {
  const m = Math.max(1, Math.round(dayDiff(now, t) / 30.44));
  return tr(`${bn(m)} মাস আগে`, m === 1 ? '1 month ago' : `${m} months ago`);
};

export const greeting = (now: number): string => {
  const h = new Date(now).getHours();
  if (h >= 4 && h < 12) return tr('শুভ সকাল', 'Good morning');
  if (h >= 12 && h < 15) return tr('শুভ দুপুর', 'Good afternoon');
  if (h >= 15 && h < 18) return tr('শুভ বিকেল', 'Good afternoon');
  if (h >= 18 && h < 21) return tr('শুভ সন্ধ্যা', 'Good evening');
  return tr('শুভ রাত্রি', 'Good evening');
};

/** "৩টা" / "3" */
export const count = (n: number): string => tr(`${bn(n)}টা`, String(n));

/** English plural helper: plural(3, 'step') → "3 steps" */
export const plural = (n: number, one: string, many = one + 's'): string => `${n} ${n === 1 ? one : many}`;

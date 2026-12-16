// Expiry dates for papers (passport, licence, NID…): how soon, and how to say it.

import { tr } from './i18n';
import { bn, dayMonth } from './bn';
import type { VaultDoc } from '../state/types';

const DAY = 86_400_000;
/** papers expiring within this many days are flagged on the vault and home */
export const EXPIRY_WARN_DAYS = 90;
/** reminders go out this many days before (0 = on the day) */
export const EXPIRY_ALERT_DAYS = [90, 30, 7, 0];

const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** whole days from today to the expiry day; negative once expired */
export const daysLeft = (at: number, now: number) => Math.round((startOfDay(at) - startOfDay(now)) / DAY);

export interface ExpiryInfo {
  days: number;
  tone: 'ok' | 'soon' | 'urgent' | 'expired';
  /** short chip text: "Expires in 12 days" */
  label: string;
  /** longer line: "Valid until 3 Mar 2027" */
  line: string;
}

export function expiryOf(doc: VaultDoc, now: number): ExpiryInfo | null {
  if (!doc.expiresAt || !doc.addedAt) return null;
  const days = daysLeft(doc.expiresAt, now);
  const year = new Date(doc.expiresAt).getFullYear();
  const until = `${dayMonth(doc.expiresAt)} ${bn(year)}`;
  if (days < 0)
    return { days, tone: 'expired', label: tr('মেয়াদ শেষ', 'Expired'), line: tr(`মেয়াদ শেষ হয়েছে ${until}`, `Expired on ${until}`) };
  const label =
    days === 0
      ? tr('আজ মেয়াদ শেষ', 'Expires today')
      : days === 1
        ? tr('কাল মেয়াদ শেষ', 'Expires tomorrow')
        : tr(`${bn(days)} দিন বাকি`, `Expires in ${days} days`);
  const tone = days <= 30 ? 'urgent' : days <= EXPIRY_WARN_DAYS ? 'soon' : 'ok';
  return { days, tone, label, line: tr(`মেয়াদ আছে ${until} পর্যন্ত`, `Valid until ${until}`) };
}

/** papers that need attention soon, most urgent first */
export function expiringDocs(docs: VaultDoc[], now: number): { doc: VaultDoc; info: ExpiryInfo }[] {
  const out: { doc: VaultDoc; info: ExpiryInfo }[] = [];
  for (const doc of docs) {
    const info = expiryOf(doc, now);
    if (info && info.tone !== 'ok') out.push({ doc, info });
  }
  return out.sort((a, b) => a.info.days - b.info.days);
}

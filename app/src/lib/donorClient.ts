// The donor network, phone side.
// - Being on the donor list: blood group, last donation date and a location
//   rounded to about 1 km. Written to the account when donor mode is on,
//   removed when it is off.
// - Asking for blood, and answering a request, go through the server
//   (/api/blood), which finds the donors and sends the notifications.
import type { State } from '../state/types';
import { apiPost, cloud, currentUser, toCloudError } from './cloud';
import { locate } from './device';
import { tr } from './i18n';
import { geocodeArea } from './places';
import { hashText } from './sync';
import { inBangladesh, isGroup, roughCoord } from './bloodRules';

const KEY = 'lifeops.donor';
interface Local {
  /** rough location of the donor (2 decimals) */
  lat?: number;
  lng?: number;
  /** what was last written to the list */
  hash?: string;
  /** number the donor last shared when saying yes */
  phone?: string;
}
const read = (): Local => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' ? (v as Local) : {};
  } catch {
    return {};
  }
};
const write = (p: Partial<Local>) => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...read(), ...p }));
  } catch {
    /* storage full or blocked */
  }
};

export const savedPhone = () => read().phone ?? '';
export const rememberPhone = (phone: string) => write({ phone });

/** Somewhere in Bangladesh, rounded to about 1 km; the phone's location first, then the area. */
export async function roughPlace(...areas: string[]): Promise<{ lat: number; lng: number } | null> {
  try {
    const p = await locate();
    if (inBangladesh(p.lat, p.lng)) return { lat: roughCoord(p.lat), lng: roughCoord(p.lng) };
  } catch {
    /* no permission or no fix: try the area */
  }
  for (const area of areas.map((a) => a.trim()).filter(Boolean)) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    try {
      const p = await geocodeArea(area, ctl.signal);
      if (p && inBangladesh(p.lat, p.lng)) return { lat: roughCoord(p.lat), lng: roughCoord(p.lng) };
    } catch {
      /* offline or not found */
    } finally {
      clearTimeout(t);
    }
  }
  return null;
}

/** Finds and keeps the donor's rough location (call it when donor mode is turned on). */
export async function placeDonor(area: string): Promise<boolean> {
  const p = await roughPlace(area);
  if (p) write({ lat: p.lat, lng: p.lng, hash: undefined });
  return !!p;
}

export type DonorSync = 'signed_out' | 'listed' | 'removed' | 'no_place' | 'same';

/** Brings the account's donor-list entry in line with donor mode. */
export async function syncDonor(s: State, force = false): Promise<DonorSync> {
  const user = await currentUser().catch(() => null);
  if (!user) return 'signed_out';
  const local = read();
  const want = s.donor.active && isGroup(s.profile.blood);
  const placed = local.lat !== undefined && local.lng !== undefined;
  const row =
    want && placed
      ? {
          user_id: user.id,
          blood_group: s.profile.blood,
          lat: local.lat!,
          lng: local.lng!,
          last_donated: s.donor.lastDonated ? new Date(s.donor.lastDonated).toISOString().slice(0, 10) : null,
          active: true,
          updated_at: new Date().toISOString(),
        }
      : null;
  const hash = hashText(JSON.stringify(row && { ...row, updated_at: '' }) + user.id);
  if (!force && hash === local.hash) return 'same';
  const db = await cloud();
  const { error } = row ? await db.from('donors').upsert(row) : await db.from('donors').delete().eq('user_id', user.id);
  if (error) throw toCloudError(error);
  write({ hash });
  return row ? 'listed' : want ? 'no_place' : 'removed';
}

/** Forget this phone's donor details (after erase or sign-out). */
export const forgetDonor = () => localStorage.removeItem(KEY);

/* ---------- asking and answering ---------- */

export interface MyRequest {
  id: string;
  group: string;
  place: string;
  note: string | null;
  matched: number;
  at: number;
  until: number;
}
export interface Offer {
  group: string | null;
  km: number | null;
  phone: string;
  at: number;
}
export interface InboxItem {
  id: string;
  group: string;
  place: string;
  note: string | null;
  km: number | null;
  at: number;
  until: number;
  offered: boolean;
}

const MESSAGES: Record<string, () => string> = {
  bad_group: () => tr('রক্তের গ্রুপ বেছে নিন।', 'Pick a blood group.'),
  bad_place: () =>
    tr(
      'জায়গা বোঝা গেল না। লোকেশনের অনুমতি দিন, বা হাসপাতাল ও এলাকার নাম লিখুন।',
      'We could not tell where. Allow location, or write the hospital and area.',
    ),
  too_many: () => tr('আজ অনেকগুলো অনুরোধ পাঠানো হয়েছে। জরুরি হলে ১৬২৬৩-এ কল করুন।', 'You have sent several requests today. In an emergency, call 16263.'),
  bad_phone: () => tr('বাংলাদেশের মোবাইল নম্বর দিন (01XXXXXXXXX)।', 'Use a Bangladesh mobile number (01XXXXXXXXX).'),
  gone: () => tr('এই অনুরোধটা বন্ধ হয়ে গেছে।', 'This request has closed.'),
  not_configured: () => tr('donor network এই সার্ভারে এখনো চালু হয়নি।', 'The donor network is not set up on this server yet.'),
};

const blood = <T extends object>(body: object) => apiPost<T>('/api/blood', body, MESSAGES);

export const askDonors = (b: { group: string; lat: number; lng: number; place: string; note: string }) =>
  blood<{ id: string | null; matched: number }>({ action: 'request', ...b });
export const myRequest = () => blood<{ request: MyRequest | null; offers: Offer[] }>({ action: 'mine' });
export const closeRequest = (id: string) => blood({ action: 'close', id });
export const donorInbox = () => blood<{ requests: InboxItem[] }>({ action: 'inbox' });
export const offerBlood = (id: string, phone: string) => blood({ action: 'offer', id, phone });

/** Leaves the donor list (before signing out on this phone). */
export async function leaveNetwork(): Promise<void> {
  const user = await currentUser().catch(() => null);
  if (user) await (await cloud()).from('donors').delete().eq('user_id', user.id);
  forgetDonor();
}

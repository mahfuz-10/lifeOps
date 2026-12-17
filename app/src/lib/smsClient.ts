// SMS reminders before each last date. The phone number is verified by the
// server (it sends a code); the reminders themselves are written to the cloud
// and sent once a day by the server.
import type { Plan, State } from '../state/types';
import { planView } from '../state/derive';
import { dayMonth } from './bn';
import { accessToken, cloud, cloudError, toCloudError } from './cloud';
import { tr } from './i18n';
import { hashText, patchMeta, readMeta } from './sync';

export interface SmsReminder {
  key: string;
  send_at: string;
  body: string;
}

/** days before the last date that get a message */
export const SMS_DAYS = [3, 1] as const;
const MAX_WAITING = 40;
const SEND_HOUR = 9;

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** The message for a plan, short enough for one SMS (Bangla SMS fit 70 characters). */
export function smsText(plan: Plan, days: number): string {
  const name = clip(plan.short || plan.title, 28);
  const date = dayMonth(plan.deadline);
  return days === 1
    ? tr(`LifeOps: ${name} - কাল শেষ দিন (${date})।`, `LifeOps: ${name} - last date is tomorrow (${date}).`)
    : tr(`LifeOps: ${name} - শেষ তারিখ ${date}, আর ${days} দিন।`, `LifeOps: ${name} - last date ${date}, ${days} days left.`);
}

/** Every reminder the plans need from now on, soonest first. */
export function plannedSms(s: State, now: number): SmsReminder[] {
  const out: (SmsReminder & { at: number })[] = [];
  for (const plan of s.plans) {
    if (!plan.reminders) continue;
    if (planView(plan, s.docs, now).applied) continue;
    for (const days of SMS_DAYS) {
      const d = new Date(plan.deadline);
      d.setDate(d.getDate() - days);
      d.setHours(SEND_HOUR, 0, 0, 0);
      const at = d.getTime();
      if (at < now + 10 * 60_000 || at >= plan.deadline) continue;
      out.push({ key: `${plan.id}:d${days}`, send_at: d.toISOString(), body: smsText(plan, days), at });
    }
  }
  return out
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_WAITING)
    .map(({ key, send_at, body }) => ({ key, send_at, body }));
}

/* ---------- the verified number ---------- */

export interface SmsSettings {
  phone: string;
  verified: boolean;
}

export async function smsSettings(): Promise<SmsSettings | null> {
  const meta = readMeta();
  if (!meta) return null;
  const { data, error } = await (await cloud()).from('sms_settings').select('phone, verified').eq('user_id', meta.user).maybeSingle();
  if (error) throw toCloudError(error);
  return data ?? null;
}

const SMS_MESSAGES: Record<string, () => string> = {
  bad_phone: () => tr('বাংলাদেশের মোবাইল নম্বর দিন (01XXXXXXXXX)।', 'Use a Bangladesh mobile number (01XXXXXXXXX).'),
  too_many: () => tr('আজ অনেকবার কোড পাঠানো হয়েছে। কাল আবার চেষ্টা করুন।', 'Too many codes today. Try again tomorrow.'),
  bad_code: () => tr('কোডটা মেলেনি। আবার দেখে দিন।', 'That code is wrong. Check it and try again.'),
  expired: () => tr('কোডের মেয়াদ শেষ। নতুন কোড নিন।', 'The code has expired. Ask for a new one.'),
  not_configured: () => tr('এই সার্ভারে SMS চালু করা হয়নি।', 'SMS is not set up on this server.'),
  sms_failed: () => tr('SMS পাঠানো গেল না। একটু পরে আবার চেষ্টা করুন।', 'The SMS could not be sent. Try again a little later.'),
};

async function call(path: string, body: unknown): Promise<void> {
  if (!navigator.onLine) throw cloudError('offline');
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await accessToken()}` },
    body: JSON.stringify(body),
  }).catch(() => {
    throw cloudError('offline');
  });
  const out = (await res.json().catch(() => null)) as { ok: boolean; error?: string } | null;
  if (out?.ok) return;
  const code = out?.error ?? (res.status === 404 ? 'not_configured' : 'failed');
  throw Object.assign(cloudError(code), { message: (SMS_MESSAGES[code] ?? (() => cloudError(code).message))() });
}

/** Sends a code to the number. */
export const startSms = (phone: string) => call('/api/sms/start', { phone });
/** Checks the code; the number is then verified. */
export const verifySms = (code: string) => call('/api/sms/verify', { code });

/** Writes the reminders the plans need, replacing the unsent ones. Skips when nothing changed. */
export async function pushSmsReminders(s: State, now: number, force = false): Promise<void> {
  const meta = readMeta();
  if (!meta?.sms) return;
  const list = plannedSms(s, now);
  const hash = hashText(JSON.stringify(list));
  if (!force && hash === meta.smsHash) return;
  const db = await cloud();
  const del = await db.from('sms_reminders').delete().eq('user_id', meta.user).is('sent_at', null);
  if (del.error) throw toCloudError(del.error);
  if (list.length) {
    const ins = await db.from('sms_reminders').upsert(
      list.map((r) => ({ ...r, user_id: meta.user })),
      { onConflict: 'user_id,key', ignoreDuplicates: true },
    );
    if (ins.error) throw toCloudError(ins.error);
  }
  patchMeta({ smsHash: hash });
}

/** Turns SMS on or off for this account (off removes the number and waiting reminders). */
export async function setSmsOn(on: boolean, s?: State) {
  const meta = readMeta();
  if (!meta) return;
  patchMeta({ sms: on, smsHash: undefined });
  if (on && s) return pushSmsReminders(s, Date.now(), true);
  if (!on) {
    const db = await cloud();
    await db.from('sms_reminders').delete().eq('user_id', meta.user).is('sent_at', null);
    await db.from('sms_settings').delete().eq('user_id', meta.user);
  }
}

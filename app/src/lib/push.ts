// Notifications while LifeOps is closed (web push). The phone's browser gives
// LifeOps a private push address; it is saved to the account so the server can
// send last-date reminders and, for donors, blood requests nearby.
//
// iPhone: works only after "Add to Home Screen" (iOS 16.4 or later).
import type { State } from '../state/types';
import { cloud, cloudError, toCloudError } from './cloud';
import { isBn } from './i18n';
import { alertsFor } from './remind';
import { hashText, patchMeta, readMeta } from './sync';

export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** iPhone or iPad in Safari, not installed: push needs the Home Screen app there. */
export function needsInstallForPush(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return ios && !installed;
}

/** The push key in the form the browser wants. */
export function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function serverKey(): Promise<string> {
  const res = await fetch('/api/push').catch(() => {
    throw cloudError('offline');
  });
  const out = (await res.json().catch(() => null)) as { ok?: boolean; key?: string } | null;
  if (!out?.ok || !out.key) throw cloudError('not_configured');
  return out.key;
}

async function registration() {
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 8000))]);
  if (!reg) throw cloudError('failed');
  return reg;
}

/** Is this device subscribed right now? */
export async function pushIsOn(): Promise<boolean> {
  if (!pushSupported() || !readMeta()?.push) return false;
  if (Notification.permission !== 'granted') return false;
  const reg = await navigator.serviceWorker.getRegistration();
  return !!(await reg?.pushManager.getSubscription());
}

export class PushDenied extends Error {}

/** Asks for permission, subscribes this device and saves it to the account. */
export async function enablePush(s: State): Promise<void> {
  const meta = readMeta();
  if (!meta) throw cloudError('signed_out');
  if (!pushSupported()) throw cloudError('not_configured');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new PushDenied('denied');
  const key = await serverKey();
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  const j = sub.toJSON();
  if (!j.endpoint || !j.keys?.p256dh || !j.keys.auth) throw cloudError('failed');
  const db = await cloud();
  const { error } = await db
    .from('push_subs')
    .upsert({ user_id: meta.user, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, lang: isBn() ? 'bn' : 'en' }, { onConflict: 'endpoint' });
  if (error) throw toCloudError(error);
  patchMeta({ push: true, pushHash: undefined });
  await pushReminders(s, Date.now(), true);
}

/** Unsubscribes this device; with no device left, waiting reminders are removed. */
export async function disablePush(): Promise<void> {
  const meta = readMeta();
  patchMeta({ push: false, pushHash: undefined });
  const reg = pushSupported() ? await navigator.serviceWorker.getRegistration() : undefined;
  const sub = await reg?.pushManager.getSubscription();
  const endpoint = sub?.endpoint;
  await sub?.unsubscribe().catch(() => undefined);
  if (!meta) return;
  const db = await cloud();
  if (endpoint) await db.from('push_subs').delete().eq('endpoint', endpoint);
  const { count } = await db.from('push_subs').select('id', { count: 'exact', head: true }).eq('user_id', meta.user);
  if (!count) await db.from('push_reminders').delete().eq('user_id', meta.user).is('sent_at', null);
}

/** most reminders waiting in the cloud at once (the database allows 120) */
const MAX_WAITING = 100;

/**
 * Writes every reminder LifeOps would show (the night before and 2 hours
 * before each date, paper expiry), replacing the unsent ones, so they arrive
 * even when the app is closed. Skips when nothing changed.
 */
export async function pushReminders(s: State, now: number, force = false): Promise<void> {
  const meta = readMeta();
  if (!meta?.push) return;
  const list = alertsFor(s, now)
    .filter((a) => a.at > now + 60_000 && a.at < a.until)
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_WAITING)
    .map((a) => ({
      key: a.key,
      send_at: new Date(a.at).toISOString(),
      stale_at: new Date(a.until).toISOString(),
      title: a.title.slice(0, 120),
      body: a.body.slice(0, 300),
      url: a.url.startsWith('/') ? a.url.slice(0, 200) : '/timeline',
    }));
  const hash = hashText(JSON.stringify(list));
  if (!force && hash === meta.pushHash) return;
  const db = await cloud();
  const del = await db.from('push_reminders').delete().eq('user_id', meta.user).is('sent_at', null);
  if (del.error) throw toCloudError(del.error);
  if (list.length) {
    const ins = await db.from('push_reminders').upsert(
      list.map((r) => ({ ...r, user_id: meta.user })),
      { onConflict: 'user_id,key', ignoreDuplicates: true },
    );
    if (ins.error) throw toCloudError(ins.error);
  }
  patchMeta({ pushHash: hash });
}

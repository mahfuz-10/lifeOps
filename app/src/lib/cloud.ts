// Optional cloud: sign-in by e-mail code (Supabase). Off unless the server's
// build has VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY; the library itself
// loads only when someone uses it.
import { useEffect, useState } from 'react';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { tr } from './i18n';

const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const cloudConfigured = !!(URL_ && KEY);

export class CloudError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const MESSAGES: Record<string, () => string> = {
  off: () => tr('এই সার্ভারে sync চালু করা হয়নি।', 'Sync is not set up on this server.'),
  offline: () => tr('ইন্টারনেট নেই। নেট চালু করে আবার চেষ্টা করুন।', 'No internet. Connect and try again.'),
  rate: () => tr('অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।', 'Too many tries. Wait a little and try again.'),
  bad_code: () => tr('কোডটা মেলেনি বা মেয়াদ শেষ। আবার দেখে দিন।', 'That code is wrong or has expired. Check it and try again.'),
  bad_email: () => tr('ইমেইল ঠিকানাটা ঠিক নেই।', 'That e-mail address does not look right.'),
  signed_out: () => tr('আবার sign in করুন।', 'Please sign in again.'),
  wrong_password: () => tr('sync password মেলেনি। প্রথম ফোনে যেটা দিয়েছিলেন সেটা দিন।', 'That sync password does not match. Use the one you set on your first device.'),
  locked: () => tr('এই ডিভাইসে sync password দিন।', 'Enter your sync password on this device.'),
  insecure: () => tr('নিরাপত্তার জন্য sync শুধু https ঠিকানায় চলে।', 'For safety, sync works only on an https address.'),
  failed: () => tr('কিছু একটা সমস্যা হলো। আবার চেষ্টা করুন।', 'Something went wrong. Try again.'),
  not_configured: () => tr('এই সার্ভারে এটা এখনো চালু করা হয়নি।', 'This is not set up on this server yet.'),
  too_many: () => tr('আজকের সীমা শেষ। কাল আবার চেষ্টা করুন।', 'That is the limit for today. Try again tomorrow.'),
};
export const cloudMessage = (code: string) => (MESSAGES[code] ?? MESSAGES.failed)();
export const cloudError = (code: string) => new CloudError(code, cloudMessage(code));

/** Maps a Supabase or network error to one of ours. */
export function toCloudError(e: unknown): CloudError {
  if (e instanceof CloudError) return e;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return cloudError('offline');
  const err = e as { status?: number; code?: string; message?: string } | null;
  const text = `${err?.code ?? ''} ${err?.message ?? ''}`.toLowerCase();
  if (err?.status === 429 || text.includes('rate limit') || text.includes('over_email_send_rate')) return cloudError('rate');
  if (text.includes('otp') || text.includes('token has expired') || text.includes('invalid token')) return cloudError('bad_code');
  if (text.includes('email') && text.includes('invalid')) return cloudError('bad_email');
  if (text.includes('jwt') || text.includes('not authenticated')) return cloudError('signed_out');
  if (text.includes('failed to fetch') || text.includes('network')) return cloudError('offline');
  return cloudError('failed');
}

let client: Promise<SupabaseClient> | null = null;
export function cloud(): Promise<SupabaseClient> {
  if (!cloudConfigured) return Promise.reject(cloudError('off'));
  return (client ??= import('@supabase/supabase-js').then((m) =>
    m.createClient(URL_!, KEY!, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }),
  ));
}

// The e-mail's sign-in link comes back here with the session in the address
// (#access_token=…): start the client at once so it is read and cleared.
if (cloudConfigured && typeof location !== 'undefined' && /[#&](access_token|error_description)=/.test(location.hash)) void cloud();

/**
 * E-mails a sign-in code and link to the address (an account is made on first
 * use). Either one signs in: the code needs {{ .Token }} in Supabase's e-mail
 * template, which custom SMTP unlocks; the link works with the default one.
 */
export async function sendCode(email: string): Promise<void> {
  const emailRedirectTo = typeof location !== 'undefined' ? `${location.origin}/` : undefined;
  const { error } = await (await cloud()).auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true, emailRedirectTo } });
  if (error) throw toCloudError(error);
}

export async function verifyCode(email: string, code: string): Promise<User> {
  const { data, error } = await (await cloud()).auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
  if (error || !data.user) throw toCloudError(error ?? cloudError('bad_code'));
  return data.user;
}

export async function currentUser(): Promise<User | null> {
  if (!cloudConfigured) return null;
  const { data } = await (await cloud()).auth.getSession();
  return data.session?.user ?? null;
}

export async function accessToken(): Promise<string> {
  const { data } = await (await cloud()).auth.getSession();
  if (!data.session) throw cloudError('signed_out');
  return data.session.access_token;
}

export async function signOutCloud(): Promise<void> {
  if (!cloudConfigured) return;
  await (await cloud()).auth.signOut();
}

/** The signed-in user, kept up to date. `undefined` while it is being checked. */
export function useCloudUser(): User | null | undefined {
  const [user, setUser] = useState<User | null | undefined>(cloudConfigured ? undefined : null);
  useEffect(() => {
    if (!cloudConfigured) return;
    let live = true;
    let stop: (() => void) | undefined;
    void cloud().then((c) => {
      if (!live) return;
      void c.auth.getSession().then(({ data }) => live && setUser(data.session?.user ?? null));
      const { data } = c.auth.onAuthStateChange((_e, session) => setUser(session?.user ?? null));
      stop = () => data.subscription.unsubscribe();
    });
    return () => {
      live = false;
      stop?.();
    };
  }, []);
  return user;
}

/**
 * POST to one of LifeOps' own signed-in routes (/api/...). Resolves with the
 * server's JSON when it says ok; otherwise throws a CloudError with the
 * server's error code and a message (from `messages` first).
 */
export async function apiPost<T extends object = object>(path: string, body: unknown, messages: Record<string, () => string> = {}): Promise<T> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) throw cloudError('offline');
  const token = await accessToken();
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  }).catch(() => {
    throw cloudError('offline');
  });
  const out = (await res.json().catch(() => null)) as ({ ok?: boolean; error?: string } & T) | null;
  if (out?.ok) return out;
  const code = out?.error ?? (res.status === 404 ? 'not_configured' : 'failed');
  throw new CloudError(code, (messages[code] ?? (() => cloudMessage(code)))());
}

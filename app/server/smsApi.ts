// /api/sms/start   POST {phone}  (signed in)  → sends a 6-digit code to the number
// /api/sms/verify  POST {code}   (signed in)  → marks the number verified
// /api/sms-cron    GET           (cron secret) → sends the SMS and push reminders that are due
//
// Server environment: SUPABASE_URL (or VITE_SUPABASE_URL), SUPABASE_SERVICE_ROLE_KEY,
// CRON_SECRET, the SMS_* settings in sms.ts, and optionally SMS_MONTHLY_CAP
// (messages per person per month, default 20) and SMS_CODES_PER_DAY (default 3).
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { send } from './http';
import { db, fail, jsonBody, num, userOf } from './supa';
import { normalizeBdPhone, sendSms, smsReady } from './sms';
import { pushReady, pushTo } from './push';

const hashCode = (user: string, code: string) => createHash('sha256').update(`${user}:${code}`).digest('hex');
const today = () => new Date().toISOString().slice(0, 10);

/** POST {phone}: a code to the number, at most a few a day. */
export async function handleSmsStart(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') return fail(res, 405, 'failed');
  const d = db();
  if (!d || !smsReady()) return fail(res, 503, 'not_configured');
  const user = await userOf(req, d);
  if (!user) return fail(res, 401, 'signed_out');
  const body = await jsonBody<{ phone?: string }>(req);
  const phone = normalizeBdPhone(String(body?.phone ?? ''));
  if (!phone) return fail(res, 400, 'bad_phone');

  const { data: row } = await d.from('sms_settings').select('codes_day, codes_sent').eq('user_id', user).maybeSingle();
  const sentToday = row?.codes_day === today() ? row.codes_sent : 0;
  if (sentToday >= num(process.env.SMS_CODES_PER_DAY, 3)) return fail(res, 429, 'too_many');

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const { error } = await d.from('sms_settings').upsert({
    user_id: user,
    phone,
    verified: false,
    code_hash: hashCode(user, code),
    code_expires: new Date(Date.now() + 10 * 60_000).toISOString(),
    code_tries: 0,
    codes_day: today(),
    codes_sent: sentToday + 1,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    console.error('[sms] save code:', error.message);
    return fail(res, 502, 'failed');
  }
  try {
    await sendSms(phone, `LifeOps code: ${code}. It expires in 10 minutes. Do not share it.`);
  } catch (e) {
    console.error('[sms] send code:', e instanceof Error ? e.message : e);
    return fail(res, 502, 'sms_failed');
  }
  send(res, 200, { ok: true });
}

/** POST {code}: five tries, ten minutes. */
export async function handleSmsVerify(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') return fail(res, 405, 'failed');
  const d = db();
  if (!d) return fail(res, 503, 'not_configured');
  const user = await userOf(req, d);
  if (!user) return fail(res, 401, 'signed_out');
  const body = await jsonBody<{ code?: string }>(req);
  const code = String(body?.code ?? '').replace(/\D/g, '');
  const { data: row } = await d.from('sms_settings').select('code_hash, code_expires, code_tries').eq('user_id', user).maybeSingle();
  if (!row?.code_hash || !row.code_expires) return fail(res, 400, 'expired');
  if (new Date(row.code_expires).getTime() < Date.now() || row.code_tries >= 5) return fail(res, 400, 'expired');
  const want = Buffer.from(row.code_hash, 'hex');
  const got = Buffer.from(hashCode(user, code), 'hex');
  if (code.length !== 6 || !timingSafeEqual(want, got)) {
    await d.from('sms_settings').update({ code_tries: row.code_tries + 1 }).eq('user_id', user);
    return fail(res, 400, 'bad_code');
  }
  await d.from('sms_settings').update({ verified: true, code_hash: null, code_expires: null, updated_at: new Date().toISOString() }).eq('user_id', user);
  send(res, 200, { ok: true });
}

/* ---------- the daily send ---------- */

export interface Due {
  id: number;
  user_id: string;
  body: string;
}
export type Plan = { send: { id: number; user: string; phone: string; body: string }[]; skip: { id: number; reason: string }[] };

/** Who gets what: only verified numbers, and no one past the monthly cap. */
export function planSends(due: Due[], phones: Map<string, string>, sentThisMonth: Map<string, number>, cap: number): Plan {
  const plan: Plan = { send: [], skip: [] };
  const count = new Map(sentThisMonth);
  for (const r of due) {
    const phone = phones.get(r.user_id);
    if (!phone) {
      plan.skip.push({ id: r.id, reason: 'not_verified' });
      continue;
    }
    const n = count.get(r.user_id) ?? 0;
    if (n >= cap) {
      plan.skip.push({ id: r.id, reason: 'monthly_cap' });
      continue;
    }
    count.set(r.user_id, n + 1);
    plan.send.push({ id: r.id, user: r.user_id, phone, body: r.body });
  }
  return plan;
}

/** GET with "Authorization: Bearer CRON_SECRET" (Vercel Cron sends it). */
export async function handleSmsCron(req: IncomingMessage, res: ServerResponse) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.authorization ?? '';
  if (!secret || auth.length !== secret.length + 7 || !timingSafeEqual(Buffer.from(auth), Buffer.from(`Bearer ${secret}`))) return fail(res, 401, 'unauthorized');
  const d = db();
  if (!d || (!smsReady() && !pushReady())) return fail(res, 503, 'not_configured');
  const pushed = pushReady() ? await sendDuePush(d) : null;
  if (!smsReady()) return send(res, 200, { ok: true, push: pushed });

  const now = new Date();
  // reminders up to 36 hours late still go; older ones are too late to help
  const { data: due, error } = await d
    .from('sms_reminders')
    .select('id, user_id, body')
    .is('sent_at', null)
    .is('error', null)
    .lte('send_at', now.toISOString())
    .gte('send_at', new Date(now.getTime() - 36 * 3_600_000).toISOString())
    .order('send_at')
    .limit(500);
  if (error) return fail(res, 502, 'failed');
  const users = [...new Set((due ?? []).map((r) => r.user_id as string))];
  const phones = new Map<string, string>();
  const sent = new Map<string, number>();
  if (users.length) {
    const { data: settings } = await d.from('sms_settings').select('user_id, phone, verified').in('user_id', users);
    for (const s of settings ?? []) if (s.verified) phones.set(s.user_id, s.phone);
    const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
    const { data: already } = await d.from('sms_reminders').select('user_id').in('user_id', users).gte('sent_at', month);
    for (const r of already ?? []) sent.set(r.user_id, (sent.get(r.user_id) ?? 0) + 1);
  }
  const plan = planSends((due ?? []) as Due[], phones, sent, num(process.env.SMS_MONTHLY_CAP, 20));
  let ok = 0;
  for (const s of plan.send) {
    try {
      await sendSms(s.phone, s.body);
      await d.from('sms_reminders').update({ sent_at: new Date().toISOString() }).eq('id', s.id);
      ok++;
    } catch (e) {
      await d.from('sms_reminders').update({ error: (e instanceof Error ? e.message : 'failed').slice(0, 200) }).eq('id', s.id);
    }
  }
  for (const s of plan.skip) await d.from('sms_reminders').update({ error: s.reason }).eq('id', s.id);
  send(res, 200, { ok: true, due: due?.length ?? 0, sent: ok, skipped: plan.skip.length, push: pushed });
}

/** Push reminders that are due (not after their date), to every device of the user. */
async function sendDuePush(d: NonNullable<ReturnType<typeof db>>) {
  const now = Date.now();
  const { data: due } = await d
    .from('push_reminders')
    .select('id, user_id, key, title, body, url, stale_at')
    .is('sent_at', null)
    .is('error', null)
    .lte('send_at', new Date(now).toISOString())
    .gte('send_at', new Date(now - 36 * 3_600_000).toISOString())
    .order('send_at')
    .limit(1000);
  let sent = 0;
  for (const r of due ?? []) {
    // e.g. "2 hours before" when the sender ran late and the time has come
    if (r.stale_at && Date.parse(r.stale_at) <= now) {
      await d.from('push_reminders').update({ error: 'late' }).eq('id', r.id);
      continue;
    }
    // same tag as the app's own alert, so the phone shows it once
    const reached = await pushTo(d, [r.user_id], () => ({ title: r.title, body: r.body, url: r.url, tag: r.key }));
    if (reached.size) {
      sent++;
      await d.from('push_reminders').update({ sent_at: new Date().toISOString() }).eq('id', r.id);
    } else await d.from('push_reminders').update({ error: 'no_device' }).eq('id', r.id);
  }
  return { due: due?.length ?? 0, sent };
}

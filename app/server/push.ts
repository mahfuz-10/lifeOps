// Web push: notifications that arrive while LifeOps is closed.
//
// Server environment: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT
// (a mailto: or https: address the push services can contact). Make a key pair
// once with:  node -e "import('web-push').then(w => console.log(w.generateVAPIDKeys()))"
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { SupabaseClient } from '@supabase/supabase-js';
import { send } from './http';
import { fail } from './supa';

export interface PushMessage {
  title: string;
  body: string;
  /** page to open when tapped */
  url: string;
  /** a newer message with the same tag replaces the older one */
  tag?: string;
}

export const pushReady = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);

let lib: Promise<typeof import('web-push')> | null = null;
function webPush() {
  return (lib ??= import('web-push').then((w) => {
    w.setVapidDetails(process.env.VAPID_SUBJECT!, process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
    return w;
  }));
}

/** GET /api/push → the public key the app subscribes with. */
export function handlePushKey(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'GET') return fail(res, 405, 'failed');
  if (!pushReady()) return fail(res, 503, 'not_configured');
  send(res, 200, { ok: true, key: process.env.VAPID_PUBLIC_KEY });
}

/**
 * Sends to every device of each user. The message can depend on the language
 * the device was set to when it subscribed. Subscriptions the push service
 * says are gone are removed. Returns the users reached on at least one device.
 */
export async function pushTo(d: SupabaseClient, users: string[], message: (lang: 'bn' | 'en') => PushMessage, urgent = false): Promise<Set<string>> {
  const reached = new Set<string>();
  if (!pushReady() || users.length === 0) return reached;
  const { data: subs } = await d.from('push_subs').select('id, user_id, endpoint, p256dh, auth, lang').in('user_id', users);
  if (!subs?.length) return reached;
  const w = await webPush();
  const gone: number[] = [];
  await Promise.all(
    subs.map(async (s) => {
      const m = message(s.lang === 'bn' ? 'bn' : 'en');
      try {
        await w.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(m), {
          TTL: urgent ? 6 * 3600 : 24 * 3600,
          urgency: urgent ? 'high' : 'normal',
        });
        reached.add(s.user_id);
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) gone.push(s.id);
        else console.error('[push]', status ?? '', e instanceof Error ? e.message : e);
      }
    }),
  );
  if (gone.length) await d.from('push_subs').delete().in('id', gone);
  return reached;
}

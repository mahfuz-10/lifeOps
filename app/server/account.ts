// /api/account/delete  POST (signed in) → removes the person's cloud files, data,
// SMS settings and finally the sign-in account itself. Needs the service role
// key: a user cannot delete their own login with the public key.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { send } from './http';
import { db, fail, userOf } from './supa';

export async function handleAccountDelete(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') return fail(res, 405, 'failed');
  const d = db();
  if (!d) return fail(res, 503, 'not_configured');
  const user = await userOf(req, d);
  if (!user) return fail(res, 401, 'signed_out');

  // files are not removed by the database cascade: list and delete them first
  for (;;) {
    const { data: list, error } = await d.storage.from('vault').list(user, { limit: 1000 });
    if (error || !list?.length) break;
    const { error: rmError } = await d.storage.from('vault').remove(list.map((f) => `${user}/${f.name}`));
    if (rmError) return fail(res, 502, 'failed');
    if (list.length < 1000) break;
  }
  // vaults, sms_settings and sms_reminders go with the user (on delete cascade)
  const { error } = await d.auth.admin.deleteUser(user);
  if (error) {
    console.error('[account] delete:', error.message);
    return fail(res, 502, 'failed');
  }
  send(res, 200, { ok: true });
}

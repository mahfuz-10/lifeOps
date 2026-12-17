// Shared by the server routes that use Supabase: the admin client (service role,
// server only), who is calling, and small JSON helpers.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { readBody, send } from './http';

export const num = (v: string | undefined, d: number) => (Number.isFinite(Number(v)) && v !== undefined && v !== '' ? Number(v) : d);

let admin: SupabaseClient | null = null;
export function db(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return (admin ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }));
}

export const fail = (res: ServerResponse, status: number, error: string) => send(res, status, { ok: false, error });

/** The signed-in user behind the request's bearer token. */
export async function userOf(req: IncomingMessage, d: SupabaseClient): Promise<string | null> {
  const auth = req.headers.authorization ?? '';
  const token = /^Bearer (.+)$/.exec(auth)?.[1];
  if (!token) return null;
  const { data, error } = await d.auth.getUser(token);
  return error || !data.user ? null : data.user.id;
}

export async function jsonBody<T>(req: IncomingMessage): Promise<T | null> {
  try {
    return JSON.parse(await readBody(req)) as T;
  } catch {
    return null;
  }
}


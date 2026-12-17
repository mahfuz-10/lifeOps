// Encrypted sync of the whole app (plans, vault list, timeline, profile) and of
// the files behind it (vault papers, notices). Everything is encrypted on the
// phone first; the cloud holds one ciphertext row and encrypted files per user.
//
// Rules: the cloud copy has a version (updated_at). A phone writes only if the
// cloud is still at the version it last saw; otherwise it reads first. If both
// the phone and the cloud changed, the user chooses which one to keep.
import type { State } from '../state/types';
import { cloud, cloudError, currentUser, toCloudError } from './cloud';
import { cryptoReady, decryptBlob, decryptText, deriveKey, encryptBlob, encryptText, fromB64, keyMatches, makeCheck, newSalt, toB64 } from './crypto';
import { deleteFile, getFile, getValue, saveFile, saveValue } from './files';
import { tr } from './i18n';

const META = 'lifeops.sync';
const EVENT = 'lifeops-sync';
const BUCKET = 'vault';

export interface SyncMeta {
  user: string;
  email?: string;
  /** the cloud version this phone last wrote or read */
  remoteAt: string | null;
  /** fingerprint of the state at that moment: tells whether the phone changed since */
  localHash: string | null;
  salt: string | null;
  /** files already in the cloud: id → size */
  files: Record<string, number>;
  /** SMS reminders on for this account */
  sms?: boolean;
  smsHash?: string;
  /** push notifications on for this device */
  push?: boolean;
  pushHash?: string;
  /** what was last written to the donor list */
  donorHash?: string;
}

export type SyncPhase = 'off' | 'locked' | 'idle' | 'syncing' | 'error' | 'conflict';
export interface SyncStatus {
  phase: SyncPhase;
  at?: number;
  error?: string;
}

/* ---------- small helpers ---------- */

export function hashText(s: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36);
}

export function readMeta(): SyncMeta | null {
  try {
    const m = JSON.parse(localStorage.getItem(META) ?? 'null') as SyncMeta | null;
    return m && typeof m.user === 'string' ? m : null;
  } catch {
    return null;
  }
}
function writeMeta(m: SyncMeta | null) {
  if (m) localStorage.setItem(META, JSON.stringify(m));
  else localStorage.removeItem(META);
  emit();
}
export const patchMeta = (p: Partial<SyncMeta>) => {
  const m = readMeta();
  if (m) writeMeta({ ...m, ...p });
};

let status: SyncStatus = { phase: 'off' };
export const syncStatus = () => status;
function setStatus(s: SyncStatus) {
  status = s;
  emit();
}
function emit() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT));
}
export function onSyncChange(fn: () => void) {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}

const keyId = (user: string) => `sync-key:${user}`;
const getKey = (user: string) => getValue<CryptoKey>(keyId(user));

/** the files a state refers to: id → content type (if known) */
export function referencedFiles(s: State): string[] {
  const ids = new Set<string>();
  for (const d of s.docs) if (d.hasFile) ids.add(d.id);
  for (const p of s.plans) for (const f of p.read?.files ?? []) ids.add(f.id);
  return [...ids];
}

interface Payload {
  v: 1;
  state: State;
  /** content type of each file, to restore it as it was */
  types: Record<string, string>;
}

/* ---------- turning sync on ---------- */

/** Is sync on for the signed-in user, and is the key on this phone? */
export async function syncState(): Promise<'off' | 'locked' | 'on'> {
  const user = await currentUser();
  const meta = readMeta();
  if (!user || !meta || meta.user !== user.id) return 'off';
  return (await getKey(user.id)) ? 'on' : 'locked';
}

/**
 * Sets up or unlocks sync with the sync password. Returns 'new' for a first
 * phone (the cloud copy is made from this phone), 'existing' when a cloud copy
 * was found (it will be read in).
 */
export async function unlockSync(password: string): Promise<'new' | 'existing'> {
  if (!cryptoReady()) throw cloudError('insecure');
  const user = await currentUser();
  if (!user) throw cloudError('signed_out');
  const db = await cloud();
  const { data: row, error } = await db.from('vaults').select('salt, check, updated_at').eq('user_id', user.id).maybeSingle();
  if (error) throw toCloudError(error);
  const old = readMeta();
  const keep = old?.user === user.id ? old : null;
  if (row) {
    const key = await deriveKey(password, fromB64(row.salt));
    if (!(await keyMatches(key, row.check))) throw cloudError('wrong_password');
    await saveValue(keyId(user.id), key);
    // remoteAt stays at what this phone last saw, so the next pull reads the cloud copy
    writeMeta({ user: user.id, email: user.email, remoteAt: keep?.remoteAt ?? null, localHash: keep?.localHash ?? null, salt: row.salt, files: keep?.files ?? {}, sms: keep?.sms });
    return 'existing';
  }
  const salt = newSalt();
  await saveValue(keyId(user.id), await deriveKey(password, salt));
  writeMeta({ user: user.id, email: user.email, remoteAt: null, localHash: null, salt: toB64(salt), files: {}, sms: keep?.sms });
  return 'new';
}

/** Stops sync on this phone. The data on the phone and in the cloud stay. */
export async function lockSync() {
  const meta = readMeta();
  if (meta) await deleteFile(keyId(meta.user));
  writeMeta(null);
  setStatus({ phase: 'off' });
}

/* ---------- writing ---------- */

async function uploadFiles(user: string, key: CryptoKey, s: State, meta: SyncMeta): Promise<{ files: Record<string, number>; types: Record<string, string> }> {
  const db = await cloud();
  const files = { ...meta.files };
  const types: Record<string, string> = {};
  const wanted = referencedFiles(s);
  for (const id of wanted) {
    const blob = await getFile(id);
    if (!blob) continue;
    types[id] = blob.type || 'application/octet-stream';
    if (files[id] === blob.size) continue;
    const { error } = await db.storage.from(BUCKET).upload(`${user}/${id}`, await encryptBlob(key, blob), { upsert: true, contentType: 'application/octet-stream' });
    if (error) throw toCloudError(error);
    files[id] = blob.size;
  }
  // papers removed on the phone go from the cloud too
  const gone = Object.keys(files).filter((id) => !wanted.includes(id));
  if (gone.length) {
    const { error } = await db.storage.from(BUCKET).remove(gone.map((id) => `${user}/${id}`));
    if (!error) for (const id of gone) delete files[id];
  }
  return { files, types };
}

/**
 * Writes this phone's state to the cloud. 'conflict' when the cloud changed
 * since this phone last saw it (read first). `force` overwrites the cloud.
 */
export async function pushState(s: State, force = false): Promise<'done' | 'same' | 'conflict'> {
  const meta = readMeta();
  if (!meta) return 'same';
  const key = await getKey(meta.user);
  if (!key) throw cloudError('locked');
  const json = JSON.stringify(s);
  const hash = hashText(json);
  if (!force && meta.remoteAt && hash === meta.localHash) return 'same';
  const db = await cloud();
  const { files, types } = await uploadFiles(meta.user, key, s, meta);
  const payload: Payload = { v: 1, state: s, types };
  const row = {
    data: await encryptText(key, JSON.stringify(payload)),
    iv: 'packed',
    device: navigator.userAgent.slice(0, 120),
    updated_at: new Date().toISOString(),
  };
  let at: string | null = null;
  if (!meta.remoteAt || force) {
    const { data, error } = await db
      .from('vaults')
      .upsert({ user_id: meta.user, salt: meta.salt!, check: await makeCheck(key), ...row }, { onConflict: 'user_id', ignoreDuplicates: !force })
      .select('updated_at');
    if (error) throw toCloudError(error);
    at = data?.[0]?.updated_at ?? null;
  } else {
    const { data, error } = await db.from('vaults').update(row).eq('user_id', meta.user).eq('updated_at', meta.remoteAt).select('updated_at');
    if (error) throw toCloudError(error);
    at = data?.[0]?.updated_at ?? null;
  }
  // nothing written: another phone wrote first
  if (!at) {
    writeMeta({ ...meta, files });
    return 'conflict';
  }
  writeMeta({ ...meta, files, remoteAt: at, localHash: hash });
  return 'done';
}

/* ---------- reading ---------- */

export type PullResult = { kind: 'same' } | { kind: 'empty' } | { kind: 'apply'; state: State } | { kind: 'conflict'; state: State };

/** Reads the cloud copy. 'apply' when only the cloud changed; 'conflict' when both did. */
export async function pullState(local: State): Promise<PullResult> {
  const meta = readMeta();
  if (!meta) return { kind: 'same' };
  const key = await getKey(meta.user);
  if (!key) throw cloudError('locked');
  const db = await cloud();
  const { data: row, error } = await db.from('vaults').select('data, updated_at').eq('user_id', meta.user).maybeSingle();
  if (error) throw toCloudError(error);
  if (!row) return { kind: 'empty' };
  if (row.updated_at === meta.remoteAt) return { kind: 'same' };
  let payload: Payload;
  try {
    payload = JSON.parse(await decryptText(key, row.data)) as Payload;
  } catch {
    throw cloudError('wrong_password');
  }
  const localChanged = meta.localHash !== null && hashText(JSON.stringify(local)) !== meta.localHash;
  // a phone that never synced but has its own plans: ask, don't overwrite
  const freshWithData = meta.localHash === null && (local.plans.length > 0 || local.docs.some((d) => d.addedAt));
  await downloadFiles(meta.user, key, payload);
  const m = readMeta()!;
  if (localChanged || freshWithData) {
    // remember the cloud version: choosing "keep this phone" then writes over it
    writeMeta({ ...m, remoteAt: row.updated_at });
    return { kind: 'conflict', state: payload.state };
  }
  writeMeta({ ...m, remoteAt: row.updated_at, localHash: hashText(JSON.stringify(payload.state)) });
  return { kind: 'apply', state: payload.state };
}

/** After choosing the cloud copy in a conflict: it becomes the phone's state. */
export function acceptCloud(s: State) {
  patchMeta({ localHash: hashText(JSON.stringify(s)) });
}

async function downloadFiles(user: string, key: CryptoKey, payload: Payload) {
  const db = await cloud();
  const meta = readMeta()!;
  const files = { ...meta.files };
  for (const id of referencedFiles(payload.state)) {
    if (await getFile(id)) continue;
    const { data, error } = await db.storage.from(BUCKET).download(`${user}/${id}`);
    if (error || !data) continue;
    try {
      const blob = await decryptBlob(key, data, payload.types[id] ?? 'application/octet-stream');
      if (await saveFile(id, blob)) files[id] = blob.size;
    } catch {
      /* a damaged file: skip it, keep the rest */
    }
  }
  writeMeta({ ...meta, files });
}

/** Removes the cloud copy (state and files). The phone keeps everything. */
export async function deleteCloudCopy() {
  const meta = readMeta();
  const user = meta?.user ?? (await currentUser())?.id;
  if (!user) return;
  const db = await cloud();
  const { data: list } = await db.storage.from(BUCKET).list(user, { limit: 1000 });
  if (list?.length) await db.storage.from(BUCKET).remove(list.map((f) => `${user}/${f.name}`));
  const { error } = await db.from('vaults').delete().eq('user_id', user);
  if (error) throw toCloudError(error);
  await db.from('sms_reminders').delete().eq('user_id', user);
  await db.from('sms_settings').delete().eq('user_id', user);
  await lockSync();
}

/* ---------- status for the screens ---------- */

export function markSyncing() {
  setStatus({ ...status, phase: 'syncing' });
}
export function markSynced() {
  setStatus({ phase: 'idle', at: Date.now() });
}
export function markConflict() {
  setStatus({ ...status, phase: 'conflict' });
}
export function markError(e: unknown) {
  const err = toCloudError(e);
  setStatus({ ...status, phase: err.code === 'locked' ? 'locked' : 'error', error: err.message });
}
export function markOff(locked = false) {
  setStatus({ phase: locked ? 'locked' : 'off' });
}

export const syncLabel = (s: SyncStatus) =>
  s.phase === 'syncing'
    ? tr('sync হচ্ছে…', 'Syncing…')
    : s.phase === 'error'
      ? (s.error ?? tr('sync হয়নি', 'Not synced'))
      : s.phase === 'conflict'
        ? tr('কোনটা রাখবেন বেছে নিন', 'Choose which copy to keep')
        : s.phase === 'locked'
          ? tr('sync password দিন', 'Enter your sync password')
          : s.at
            ? tr('সব sync হয়েছে', 'Everything is synced')
            : tr('sync চালু', 'Sync is on');

/** Is there already a cloud copy for the signed-in user (made on another device)? */
export async function hasCloudCopy(): Promise<boolean> {
  const user = await currentUser();
  if (!user) return false;
  const { data, error } = await (await cloud()).from('vaults').select('user_id').eq('user_id', user.id).maybeSingle();
  if (error) throw toCloudError(error);
  return !!data;
}

/**
 * Deletes the account: cloud files, data, SMS settings and the sign-in itself.
 * 'partial' when this server can't remove the sign-in (no service key): the
 * cloud data is still deleted.
 */
export async function deleteAccount(): Promise<'done' | 'partial'> {
  const { accessToken, signOutCloud } = await import('./cloud');
  const token = await accessToken();
  let res: Response | null = null;
  try {
    res = await fetch('/api/account/delete', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  } catch {
    throw cloudError('offline');
  }
  if (res.ok) {
    await lockSync();
    await signOutCloud();
    return 'done';
  }
  if (res.status === 401) throw cloudError('signed_out');
  // the server can't do it: delete what the user may delete themselves
  await deleteCloudCopy();
  await signOutCloud();
  return 'partial';
}

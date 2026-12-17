// End-to-end encryption for sync: a key made on the phone from the user's sync
// password. The server only ever sees ciphertext, so it can't read anything.
// Needs a secure page (HTTPS or localhost), as every browser's WebCrypto does.

const ITERATIONS = 310_000;
const CHECK_TEXT = 'lifeops-sync-check-v1';

const enc = new TextEncoder();
const dec = new TextDecoder();

export const cryptoReady = (): boolean => typeof crypto !== 'undefined' && !!crypto.subtle;

export function toB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export const newSalt = (): Uint8Array<ArrayBuffer> => crypto.getRandomValues(new Uint8Array(16));

/** password + salt → AES-GCM key that can't be read back out of the browser */
export async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
}

/** bytes → iv (12 bytes) + ciphertext */
export async function encryptBytes(key: CryptoKey, data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return out;
}
/** Throws when the key is wrong or the data was changed. */
export async function decryptBytes(key: CryptoKey, packed: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const iv = packed.subarray(0, 12);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, packed.subarray(12)));
}

export async function encryptText(key: CryptoKey, text: string): Promise<string> {
  return toB64(await encryptBytes(key, enc.encode(text)));
}
export async function decryptText(key: CryptoKey, b64: string): Promise<string> {
  return dec.decode(await decryptBytes(key, fromB64(b64)));
}

export async function encryptBlob(key: CryptoKey, blob: Blob): Promise<Blob> {
  return new Blob([await encryptBytes(key, new Uint8Array(await blob.arrayBuffer()))], { type: 'application/octet-stream' });
}
export async function decryptBlob(key: CryptoKey, blob: Blob, type: string): Promise<Blob> {
  return new Blob([await decryptBytes(key, new Uint8Array(await blob.arrayBuffer()))], { type });
}

/** A known text encrypted with the key: lets another device tell a wrong password apart. */
export const makeCheck = (key: CryptoKey) => encryptText(key, CHECK_TEXT);
export async function keyMatches(key: CryptoKey, check: string): Promise<boolean> {
  try {
    return (await decryptText(key, check)) === CHECK_TEXT;
  } catch {
    return false;
  }
}

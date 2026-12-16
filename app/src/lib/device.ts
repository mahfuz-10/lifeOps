// Small wrappers over browser capabilities. Nothing here uploads anything:
// files stay on the device.

import { isBn, tr } from './i18n';

export interface Picked {
  name: string;
  format: string;
  file: File;
}

/** Opens the system file picker (or the camera with `capture`). Resolves [] on cancel. */
export function pickFiles(opts: { accept?: string; capture?: 'environment' | 'user'; multiple?: boolean } = {}): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = opts.accept ?? 'application/pdf,image/*';
    if (opts.capture) input.setAttribute('capture', opts.capture);
    if (opts.multiple) input.multiple = true;
    input.style.position = 'fixed';
    input.style.opacity = '0';
    input.style.pointerEvents = 'none';
    document.body.appendChild(input);
    let settled = false;
    const done = (files: File[]) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => done(Array.from(input.files ?? [])), { once: true });
    input.addEventListener('cancel', () => done([]), { once: true });
    input.click();
  });
}

/** One file. Resolves null on cancel. */
export async function pickFile(opts: { accept?: string; capture?: 'environment' | 'user' } = {}): Promise<Picked | null> {
  const [file] = await pickFiles(opts);
  return file ? { name: file.name, format: formatOf(file), file } : null;
}

/** A notice: from the camera one page, from the gallery several pages or a PDF. */
export const pickNotice = (camera: boolean) =>
  pickFiles(camera ? { accept: 'image/*', capture: 'environment' } : { accept: 'application/pdf,image/*', multiple: true });

export function formatOf(file: { name: string; type?: string }): string {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'pdf' || file.type === 'application/pdf') return 'PDF';
  if (ext === 'jpg' || ext === 'jpeg') return 'JPG';
  if (ext === 'png') return 'PNG';
  if (file.type?.startsWith('image/')) return tr('ছবি', 'Photo');
  return ext ? ext.toUpperCase() : tr('ফাইল', 'File');
}

/* ---------- voice (Web Speech API) ---------- */

interface SpeechAlt {
  transcript: string;
}
interface SpeechResultEvent {
  results: ArrayLike<ArrayLike<SpeechAlt> & { isFinal: boolean }>;
}
interface Recognizer {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: SpeechResultEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognizerCtor = new () => Recognizer;

const Ctor = (): RecognizerCtor | null => {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecognizerCtor; webkitSpeechRecognition?: RecognizerCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
export const canListen = (): boolean => Ctor() !== null;

/** Starts speech recognition in the app language. Returns a stop function, or null when unsupported. */
export function listen(handlers: {
  onText: (text: string, final: boolean) => void;
  onEnd: (error?: string) => void;
}): (() => void) | null {
  const C = Ctor();
  if (!C) return null;
  const rec = new C();
  rec.lang = isBn() ? 'bn-BD' : 'en-IN';
  rec.interimResults = true;
  rec.continuous = false;
  let error: string | undefined;
  rec.onresult = (e) => {
    let text = '';
    let final = false;
    for (let i = 0; i < e.results.length; i++) {
      text += e.results[i][0].transcript;
      final = e.results[i].isFinal;
    }
    handlers.onText(text.trim(), final);
  };
  rec.onerror = (e) => {
    error = e.error;
  };
  rec.onend = () => handlers.onEnd(error);
  try {
    rec.start();
  } catch {
    return null;
  }
  return () => rec.stop();
}

/* ---------- share / clipboard ---------- */

/** Native share sheet when available, otherwise copies to the clipboard. */
export async function shareOrCopy(data: { title: string; text: string; url?: string }): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
  if (nav.share) {
    try {
      await nav.share(data);
      return 'shared';
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await navigator.clipboard.writeText([data.text, data.url].filter(Boolean).join('\n'));
    return 'copied';
  } catch {
    return 'failed';
  }
}

/** Current position (high accuracy, 10s budget). */
export function locate(): Promise<{ lat: number; lng: number; accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error('unsupported'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) => reject(e),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
  });
}

export const vibrate = (pattern: number | number[]) => {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* not supported */
  }
};

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

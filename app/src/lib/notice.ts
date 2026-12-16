// Reading the user's own notice: hand the files to the server, get a plan back,
// keep the notice on the device, and ask questions about it later.
import type { AskRequest, AskResponse, MediaType, NoticeAnswer, NoticeFile, NoticeRead, NoticeRequest, NoticeResponse } from '../../server/schema';
import { bn } from './bn';
import { isBn, tr } from './i18n';
import { deleteFile, getFile, listFileIds, openFile, saveFile } from './files';
import { uid } from '../state/store';
import type { LifeEvent, Plan, PlanStep, VaultDoc } from '../state/types';
import type { IconName } from '../components/Icon';

export type { NoticeAnswer, NoticeRead };

/* ---------- the files picked on Home or Plans, waiting for the scan screen ---------- */

let pending: File[] | null = null;
export const setPendingNotice = (f: File[] | null) => {
  pending = f && f.length ? f : null;
};
export const peekPendingNotice = (): File[] | null => pending;

export const isPdf = (f: { type: string; name?: string }) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name ?? '');

/* ---------- what the user gives: photos of pages, a PDF, or pasted text ---------- */

export type Rotation = 0 | 90 | 180 | 270;
/** a crop as fractions of the (rotated) photo */
export interface Crop {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Page {
  id: string;
  file: File;
  rotate: Rotation;
  crop?: Crop;
}
export type Source =
  | { kind: 'pages'; pages: Page[]; clearer: boolean }
  | { kind: 'pdf'; file: File }
  | { kind: 'text'; text: string }
  /** a notice saved while offline, already prepared */
  | { kind: 'saved'; files: Prepared[]; name: string; hash: string; queueId: string };

export const newPage = (file: File): Page => ({ id: uid(), file, rotate: 0 });

/** Picked files → what to read: one PDF, or the photos as pages. */
export function toSource(files: File[]): Source | null {
  const pdf = files.find(isPdf);
  if (pdf) return { kind: 'pdf', file: pdf };
  const pages = files.filter((f) => !isPdf(f)).slice(0, MAX_PAGES).map(newPage);
  return pages.length ? { kind: 'pages', pages, clearer: false } : null;
}
export const MAX_PAGES = 10;

export function sourceName(src: Source): string {
  switch (src.kind) {
    case 'pdf':
      return src.file.name;
    case 'text':
      return tr('কপি করা লেখা', 'Pasted text');
    case 'saved':
      return src.name;
    case 'pages':
      return src.pages.length === 1 ? src.pages[0].file.name : tr(`${bn(src.pages.length)}টা ছবি`, `${src.pages.length} photos`);
  }
}

/* ---------- preparing the files ---------- */

const MAX_SIDE = 2200;
/** bytes of files per request, before base64 */
const SEND_BUDGET = 3_000_000;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

const toBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/** Grey, with the darkest 1% made black and the lightest 2% white: faint or dim print becomes crisp. */
function clarify(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) {
    const y = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
    d[i] = y;
    hist[y]++;
  }
  const n = d.length / 4;
  let lo = 0;
  let hi = 255;
  for (let acc = 0; lo < 255 && (acc += hist[lo]) < n * 0.01; lo++);
  for (let acc = 0; hi > 0 && (acc += hist[hi]) < n * 0.02; hi--);
  if (hi - lo < 40) {
    lo = Math.max(0, lo - 20);
    hi = Math.min(255, hi + 20);
  }
  const k = 255 / Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.max(0, Math.min(255, (d[i] - lo) * k));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
}

/** A photo turned, cropped, sized and (if asked) made clearer, as JPEG. Null when the browser can't open it (e.g. HEIC). */
export async function renderPage(page: Page, clearer: boolean, maxSide = MAX_SIDE, quality = 0.88): Promise<Blob | null> {
  try {
    const bmp = await createImageBitmap(page.file);
    const turned = page.rotate === 90 || page.rotate === 270;
    const rw = turned ? bmp.height : bmp.width;
    const rh = turned ? bmp.width : bmp.height;
    const c = page.crop ?? { x: 0, y: 0, w: 1, h: 1 };
    const sx = c.x * rw;
    const sy = c.y * rh;
    const sw = Math.max(1, c.w * rw);
    const sh = Math.max(1, c.h * rh);
    const scale = Math.min(1, maxSide / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * scale));
    const h = Math.max(1, Math.round(sh * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: clearer });
    if (!ctx) return null;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.scale(scale, scale);
    ctx.translate(-sx, -sy);
    if (page.rotate === 90) {
      ctx.translate(bmp.height, 0);
      ctx.rotate(Math.PI / 2);
    } else if (page.rotate === 180) {
      ctx.translate(bmp.width, bmp.height);
      ctx.rotate(Math.PI);
    } else if (page.rotate === 270) {
      ctx.translate(0, bmp.width);
      ctx.rotate(-Math.PI / 2);
    }
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    if (clearer) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      clarify(ctx, w, h);
    }
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  } catch {
    return null;
  }
}

/** a file ready to send, and to keep on the device */
export interface Prepared {
  blob: Blob;
  mediaType: MediaType;
}

const badFile = () => new NoticeError('bad_file', tr('এই ফাইলটা খোলা গেল না। PDF বা পরিষ্কার একটা ছবি দিন।', 'This file could not be opened. Use a PDF or a clear photo.'));

export async function prepareSource(src: Source): Promise<Prepared[]> {
  switch (src.kind) {
    case 'saved':
      return src.files;
    case 'pdf':
      return [{ blob: src.file, mediaType: 'application/pdf' }];
    case 'text':
      return [{ blob: new Blob([src.text], { type: 'text/plain;charset=utf-8' }), mediaType: 'text/plain' }];
    case 'pages': {
      // hosts cap a request at a few MB (Vercel: 4.5 MB), and base64 adds a third:
      // step the photos down until they all fit, sharp enough to read at every step
      let out: Prepared[] = [];
      for (const [side, q] of [[MAX_SIDE, 0.88], [1800, 0.82], [1500, 0.78], [1200, 0.74]] as const) {
        out = await Promise.all(
          src.pages.map(async (p): Promise<Prepared> => {
            const blob = await renderPage(p, src.clearer, side, q);
            if (blob) return { blob, mediaType: 'image/jpeg' };
            if (IMAGE_TYPES.has(p.file.type)) return { blob: p.file, mediaType: p.file.type as MediaType };
            throw badFile();
          }),
        );
        if (out.reduce((n, f) => n + f.blob.size, 0) <= SEND_BUDGET) break;
      }
      return out;
    }
  }
}

/** A fingerprint of the notice itself (not of turns or crops), to spot the same notice read twice. */
export async function hashSource(src: Source): Promise<string> {
  if (src.kind === 'saved') return src.hash;
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  const eat = (bytes: Uint8Array) => {
    for (let i = 0; i < bytes.length; i++) {
      h1 = Math.imul(h1 ^ bytes[i], 2654435761);
      h2 = Math.imul(h2 ^ bytes[i], 1597334677);
    }
  };
  if (src.kind === 'text') eat(new TextEncoder().encode(src.text.replace(/\s+/g, ' ').trim().toLowerCase()));
  else for (const f of src.kind === 'pdf' ? [src.file] : src.pages.map((p) => p.file)) eat(new Uint8Array(await f.arrayBuffer()));
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36);
}

const toWire = async (p: Prepared[]): Promise<NoticeFile[]> => Promise.all(p.map(async (f) => ({ data: await toBase64(f.blob), mediaType: f.mediaType })));

/* ---------- talking to the server ---------- */

export class NoticeError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const MESSAGES: Record<string, () => string> = {
  not_configured: () => tr('নোটিশ পড়ার AI এখনো এই সার্ভারে চালু করা হয়নি।', 'The AI notice reader is not switched on for this server yet.'),
  too_large: () => tr('ফাইলটা অনেক বড়। ছোট PDF বা কম ছবি দিন।', 'The file is too large. Try a smaller PDF or fewer photos.'),
  bad_file: () => tr('ফাইলটা পড়া গেল না। পরিষ্কার ছবি বা PDF দিন।', 'The file could not be read. Try a clear photo or a PDF.'),
  refused: () => tr('এটা পড়া বা উত্তর দেওয়া সম্ভব হলো না।', 'This could not be read or answered.'),
  busy: () => tr('এখন অনেক চাপ। এক মিনিট পরে আবার চেষ্টা করুন।', 'The reader is busy. Try again in a minute.'),
  failed: () => tr('কিছু একটা সমস্যা হলো। আবার চেষ্টা করুন।', 'Something went wrong. Try again.'),
  limit: () => tr('আজকের মতো সীমা শেষ। কাল আবার চেষ্টা করুন, অথবা ততক্ষণ নিজেই প্ল্যান বানান।', "Today's limit is used up. Try again tomorrow, or make the plan yourself meanwhile."),
  offline: () => tr('ইন্টারনেট নেই। নেট চালু করে আবার চেষ্টা করুন।', 'No internet. Connect and try again.'),
  missing: () => tr('নোটিশটা এই ফোনে নেই, তাই প্রশ্ন করা যাচ্ছে না।', 'The notice is not on this phone, so questions are not possible.'),
};

async function post<T extends { ok: true } | { ok: false; error: string }>(url: string, body: unknown, signal?: AbortSignal): Promise<Extract<T, { ok: true }>> {
  if (!navigator.onLine) throw new NoticeError('offline', MESSAGES.offline());
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new NoticeError('offline', MESSAGES.offline());
  }
  let out: T | null = null;
  try {
    out = (await res.json()) as T;
  } catch {
    /* not JSON: e.g. a static host with no /api */
  }
  if (!out) {
    // not our JSON: a static host with no /api (404), or the host refusing a large body (413)
    const code = res.status === 404 ? 'not_configured' : res.status === 413 ? 'too_large' : 'failed';
    throw new NoticeError(code, MESSAGES[code]());
  }
  if (!out.ok) throw new NoticeError(out.error, (MESSAGES[out.error] ?? MESSAGES.failed)());
  return out as Extract<T, { ok: true }>;
}

export async function readNotice(files: Prepared[], signal?: AbortSignal): Promise<NoticeRead> {
  const body: NoticeRequest = { files: await toWire(files), lang: isBn() ? 'bn' : 'en', today: today() };
  return (await post<NoticeResponse>('/api/notice', body, signal)).notice;
}

/* ---------- the notice on this device ---------- */

/** Keeps the notice next to its plan, so it can be opened and asked about later. */
export async function keepNotice(planId: string, files: Prepared[]): Promise<{ id: string; type: string }[]> {
  const kept: { id: string; type: string }[] = [];
  for (let i = 0; i < files.length; i++) {
    const id = `notice-${planId}-${i + 1}`;
    if (await saveFile(id, files[i].blob)) kept.push({ id, type: files[i].mediaType });
  }
  return kept;
}

export async function askNotice(plan: Plan, question: string): Promise<NoticeAnswer> {
  const stored = plan.read?.files ?? [];
  const blobs = await Promise.all(stored.map((f) => getFile(f.id)));
  if (!stored.length || blobs.some((b) => !b)) throw new NoticeError('missing', MESSAGES.missing());
  const files = await toWire(blobs.map((b, i) => ({ blob: b!, mediaType: stored[i].type as MediaType })));
  const body: AskRequest = {
    files,
    question,
    history: (plan.read?.chat ?? []).slice(-6).map((c) => ({ q: c.q, a: c.a })),
    lang: isBn() ? 'bn' : 'en',
  };
  return (await post<AskResponse>('/api/ask', body)).answer;
}

/* ---------- notice → plan ---------- */

const KIND: Record<NoticeRead['kind'], { icon: IconName; label: () => string }> = {
  admission: { icon: 'cap', label: () => tr('ভর্তি', 'Admission') },
  passport: { icon: 'passport', label: () => tr('পাসপোর্ট', 'Passport') },
  licence: { icon: 'idcard', label: () => tr('লাইসেন্স', 'Licence') },
  job: { icon: 'briefcase', label: () => tr('চাকরি', 'Job') },
  exam: { icon: 'file', label: () => tr('পরীক্ষা', 'Exam') },
  other: { icon: 'checklist', label: () => tr('নোটিশ', 'Notice') },
};

/** "2026-12-20" + "23:59" → local time; a date alone means the end of that day */
export function noticeTime(date: string, time?: string | null, endOfDay = true): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return null;
  const t = time && /^(\d{1,2}):(\d{2})$/.exec(time);
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), t ? Number(t[1]) : endOfDay ? 23 : 9, t ? Number(t[2]) : endOfDay ? 59 : 0);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

export const kindLabel = (k: NoticeRead['kind']) => KIND[k].label();

/** Vault slots that match the notice's papers; papers with no slot stay as text on the step. */
export function toPlan(n: NoticeRead, docs: VaultDoc[], fileName: string): { plan: Plan; events: LifeEvent[] } {
  const id = uid();
  const slot = (key: string) => docs.find((d) => d.id === key || (d.kind === key && key !== 'other'));
  const steps: PlanStep[] = n.steps.map((s, i) => {
    const needs = s.documents.map((k) => n.documents[k]).filter(Boolean);
    const inVault = needs.map((d) => slot(d.key)).filter((d): d is VaultDoc => !!d);
    const bring = needs.filter((d) => !slot(d.key)).map((d) => d.title);
    const opens = s.opens_on ? noticeTime(s.opens_on, null, false) : null;
    return {
      id: `s${i + 1}`,
      title: s.title,
      doIt: s.title,
      detail: s.detail ?? undefined,
      docs: inVault.length ? [...new Set(inVault.map((d) => d.id))] : undefined,
      bring: bring.length ? bring : undefined,
      availableFrom: opens ?? undefined,
    };
  });
  const deadline = (n.deadline && noticeTime(n.deadline.date, n.deadline.time)) || Date.now() + 30 * 86_400_000;
  const warnings = [...n.warnings];
  if (!n.deadline) warnings.unshift(tr('নোটিশে শেষ তারিখ পাওয়া যায়নি, তাই ৩০ দিন ধরা হলো। প্ল্যান বদলে ঠিক তারিখ দিন।', 'No last date was found, so 30 days was set. Edit the plan to set the right date.'));
  const plan: Plan = {
    id,
    title: n.title,
    titleAccent: '',
    short: n.short || n.title,
    label: KIND[n.kind].label(),
    icon: KIND[n.kind].icon,
    source: n.website ? { site: n.website.replace(/^https?:\/\//, '').replace(/\/$/, ''), checkedAt: Date.now() } : undefined,
    deadline,
    fee: n.fee?.amount ?? 0,
    feePaid: false,
    reminders: true,
    steps: steps.length ? steps : [{ id: 's1', title: tr('নোটিশ দেখে আবেদন করুন', 'Apply as the notice says') }],
    eligibility: [],
    read: {
      fileName,
      pages: n.pages,
      at: Date.now(),
      authority: n.authority ?? undefined,
      requirements: n.eligibility.map((e) => ({ label: e.label, page: e.page ?? undefined })),
      warnings,
    },
  };
  const events: LifeEvent[] = n.dates
    .map((d, i): LifeEvent | null => {
      const at = noticeTime(d.date, d.time, false);
      if (!at) return null;
      return { id: `${id}-d${i}`, title: `${plan.short} · ${d.label}`, at, type: 'appointment', allDay: !d.time, planId: id, link: `/plan/${id}`, custom: true };
    })
    .filter((e): e is LifeEvent => !!e);
  return { plan, events };
}

/** Opens a page of the kept notice: the photo of that page, or the PDF. False when it is not on this phone. */
export async function openNoticePage(plan: Plan, page = 1): Promise<boolean> {
  const files = plan.read?.files ?? [];
  const f = files.length === 1 ? files[0] : files[Math.min(files.length, Math.max(1, page)) - 1];
  return !!f && openFile(f.id);
}

/* ---------- notices waiting for the internet ---------- */

export interface Queued {
  id: string;
  name: string;
  hash: string;
  types: MediaType[];
  at: number;
}
const QKEY = 'lifeops.queue';
const QEVENT = 'lifeops-queue';

export function queuedNotices(): Queued[] {
  try {
    const q = JSON.parse(localStorage.getItem(QKEY) ?? '[]');
    return Array.isArray(q) ? q : [];
  } catch {
    return [];
  }
}
function writeQueue(q: Queued[]) {
  localStorage.setItem(QKEY, JSON.stringify(q));
  window.dispatchEvent(new Event(QEVENT));
}
export function onQueueChange(fn: () => void) {
  window.addEventListener(QEVENT, fn);
  window.addEventListener('storage', fn);
  return () => {
    window.removeEventListener(QEVENT, fn);
    window.removeEventListener('storage', fn);
  };
}

/** Keeps a notice on the phone to read when the internet is back. Returns its queue id, or null. */
export async function enqueueNotice(files: Prepared[], name: string, hash: string): Promise<string | null> {
  const same = queuedNotices().find((q) => q.hash === hash);
  if (same) return same.id;
  const id = uid();
  for (let i = 0; i < files.length; i++) if (!(await saveFile(`queue-${id}-${i + 1}`, files[i].blob))) return null;
  writeQueue([...queuedNotices(), { id, name, hash, types: files.map((f) => f.mediaType), at: Date.now() }]);
  return id;
}

export async function loadQueued(id: string): Promise<Source | null> {
  const q = queuedNotices().find((x) => x.id === id);
  if (!q) return null;
  const blobs = await Promise.all(q.types.map((_, i) => getFile(`queue-${id}-${i + 1}`)));
  if (blobs.some((b) => !b)) return null;
  return { kind: 'saved', files: blobs.map((b, i) => ({ blob: b!, mediaType: q.types[i] })), name: q.name, hash: q.hash, queueId: id };
}

export async function dropQueued(id: string) {
  const q = queuedNotices().find((x) => x.id === id);
  writeQueue(queuedNotices().filter((x) => x.id !== id));
  if (q) await Promise.all(q.types.map((_, i) => deleteFile(`queue-${id}-${i + 1}`)));
}

/** Removes notice copies whose plan was deleted, and queue files nobody is waiting for. */
export async function pruneNoticeFiles() {
  let planIds: Set<string>;
  try {
    const s = JSON.parse(localStorage.getItem('lifeops.v2') ?? 'null') as { plans?: { id: string }[] } | null;
    if (!s?.plans) return;
    planIds = new Set(s.plans.map((p) => p.id));
  } catch {
    return;
  }
  const waiting = new Set(queuedNotices().map((q) => q.id));
  for (const id of await listFileIds()) {
    const plan = /^notice-(.+)-\d+$/.exec(id)?.[1];
    const queue = /^queue-(.+)-\d+$/.exec(id)?.[1];
    if ((plan && !planIds.has(plan)) || (queue && !waiting.has(queue))) await deleteFile(id);
  }
}

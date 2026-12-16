// Reading the user's own notice: hand the files to the server, get a plan back,
// keep the notice on the device, and ask questions about it later.
import type { AskRequest, AskResponse, MediaType, NoticeAnswer, NoticeFile, NoticeRead, NoticeRequest, NoticeResponse } from '../../server/schema';
import { isBn, tr } from './i18n';
import { getFile, openFile, saveFile } from './files';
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

/** One PDF, or up to 10 photos of the pages in order. */
export function noticeFiles(files: File[]): File[] {
  const pdf = files.find(isPdf);
  return pdf ? [pdf] : files.filter((f) => !isPdf(f)).slice(0, 10);
}
export const isPdf = (f: { type: string; name?: string }) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name ?? '');

/* ---------- preparing the files ---------- */

const MAX_SIDE = 2200;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

const toBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/** Phone photos are large and sometimes HEIC: redraw them as a sharp JPEG of a sensible size. */
async function shrinkImage(file: Blob): Promise<Blob | null> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale);
    const h = Math.round(bmp.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
  } catch {
    return null;
  }
}

/** a file ready to send, and to keep on the device */
export interface Prepared {
  blob: Blob;
  mediaType: MediaType;
}

async function prepareOne(file: File): Promise<Prepared> {
  if (isPdf(file)) return { blob: file, mediaType: 'application/pdf' };
  const small = await shrinkImage(file);
  if (small) return { blob: small, mediaType: 'image/jpeg' };
  if (IMAGE_TYPES.has(file.type)) return { blob: file, mediaType: file.type as MediaType };
  throw new NoticeError('bad_file', tr('এই ফাইলটা খোলা গেল না। PDF বা পরিষ্কার একটা ছবি দিন।', 'This file could not be opened. Use a PDF or a clear photo.'));
}

export const prepareFiles = (files: File[]): Promise<Prepared[]> => Promise.all(noticeFiles(files).map(prepareOne));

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
  if (!out) throw new NoticeError(res.status === 404 ? 'not_configured' : 'failed', (res.status === 404 ? MESSAGES.not_configured : MESSAGES.failed)());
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

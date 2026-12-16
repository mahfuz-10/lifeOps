// Reading the user's own notice: hand the file to the server, get a plan back.
import type { NoticeRead, NoticeRequest, NoticeResponse } from '../../server/schema';
import { isBn, tr } from './i18n';
import { uid } from '../state/store';
import type { LifeEvent, Plan, PlanStep, VaultDoc } from '../state/types';
import type { IconName } from '../components/Icon';

export type { NoticeRead };

/* ---------- the file picked on Home or Plans, waiting for the scan screen ---------- */

let pending: File | null = null;
export const setPendingNotice = (f: File | null) => {
  pending = f;
};
export const peekPendingNotice = (): File | null => pending;

/* ---------- preparing the file ---------- */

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
async function shrinkImage(file: File): Promise<Blob | null> {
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

async function prepare(file: File): Promise<Pick<NoticeRequest, 'data' | 'mediaType'>> {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (isPdf) return { data: await toBase64(file), mediaType: 'application/pdf' };
  const small = await shrinkImage(file);
  if (small) return { data: await toBase64(small), mediaType: 'image/jpeg' };
  if (IMAGE_TYPES.has(file.type)) return { data: await toBase64(file), mediaType: file.type as NoticeRequest['mediaType'] };
  throw new NoticeError('bad_file', tr('এই ফাইলটা খোলা গেল না। PDF বা পরিষ্কার একটা ছবি দিন।', 'This file could not be opened. Use a PDF or a clear photo.'));
}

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
  too_large: () => tr('ফাইলটা অনেক বড়। ছোট PDF বা একটা ছবি দিন।', 'The file is too large. Try a smaller PDF or one photo.'),
  bad_file: () => tr('ফাইলটা পড়া গেল না। পরিষ্কার ছবি বা PDF দিন।', 'The file could not be read. Try a clear photo or a PDF.'),
  refused: () => tr('এই ফাইলটা পড়া সম্ভব হলো না।', 'This file could not be read.'),
  busy: () => tr('এখন অনেক চাপ। এক মিনিট পরে আবার চেষ্টা করুন।', 'The reader is busy. Try again in a minute.'),
  failed: () => tr('পড়তে গিয়ে সমস্যা হলো। আবার চেষ্টা করুন।', 'Something went wrong while reading. Try again.'),
  offline: () => tr('ইন্টারনেট নেই। নেট চালু করে আবার চেষ্টা করুন।', 'No internet. Connect and try again.'),
};

export async function readNoticeFile(file: File, signal?: AbortSignal): Promise<NoticeRead> {
  if (!navigator.onLine) throw new NoticeError('offline', MESSAGES.offline());
  const body: NoticeRequest = { ...(await prepare(file)), lang: isBn() ? 'bn' : 'en', today: today() };
  let res: Response;
  try {
    res = await fetch('/api/notice', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new NoticeError('offline', MESSAGES.offline());
  }
  let out: NoticeResponse | null = null;
  try {
    out = (await res.json()) as NoticeResponse;
  } catch {
    /* not JSON: e.g. the static host has no /api */
  }
  if (!out) throw new NoticeError(res.status === 404 ? 'not_configured' : 'failed', (res.status === 404 ? MESSAGES.not_configured : MESSAGES.failed)());
  if (!out.ok) throw new NoticeError(out.error, (MESSAGES[out.error] ?? MESSAGES.failed)());
  return out.notice;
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

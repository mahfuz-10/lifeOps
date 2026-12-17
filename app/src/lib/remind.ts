// Reminders.
// 1) In-app notifications: while LifeOps is open (or installed and resumed), due
//    reminders appear as system notifications. A web page cannot wake itself up
//    when closed, so…
// 2) …every date can also go into the phone's own calendar (.ics) with alarms,
//    which rings even when LifeOps is closed.

import { useEffect } from 'react';
import { usePrefs, tr } from './i18n';
import { bn, clock, dayMonth } from './bn';
import { eventSettled } from '../state/derive';
import { useStore } from '../state/store';
import type { LifeEvent, State } from '../state/types';
import { EXPIRY_ALERT_DAYS } from './expiry';
import { cloudConfigured } from './cloud';

const FIRED = 'lifeops.fired';
const HOUR = 3_600_000;
/** never show a reminder that is more than this late (e.g. phone was off) */
const STALE = 6 * HOUR;

export interface Alert {
  key: string;
  at: number;
  /** too late to be useful after this (the event itself has started) */
  until: number;
  title: string;
  body: string;
  url: string;
}

/** the evening before a date: 9 pm */
export const NIGHT_HOUR = 21;
/** how long before a timed item the second alert comes */
export const SOON_MS = 2 * HOUR;

/**
 * When the two alerts for a date go off: the night before (9 pm), and 2 hours
 * before (or 9 am on the day, for an all-day item).
 */
export function reminderTimes(e: Pick<LifeEvent, 'at' | 'allDay'>): [night: number, soon: number] {
  const n = new Date(e.at);
  n.setDate(n.getDate() - 1);
  n.setHours(NIGHT_HOUR, 0, 0, 0);
  return [n.getTime(), e.allDay ? at9(e.at) : e.at - SOON_MS];
}

const at9 = (t: number, dayOffset = 0) => {
  const d = new Date(t);
  d.setDate(d.getDate() + dayOffset);
  d.setHours(9, 0, 0, 0);
  return d.getTime();
};

/** Every alert LifeOps would show for the current data. */
export function alertsFor(s: State, now: number): Alert[] {
  const out: Alert[] = [];
  for (const e of s.events) {
    if (e.at + STALE < now) continue;
    if (eventSettled(e, s, now)) continue;
    const plan = e.deadlineOf ? s.plans.find((p) => p.id === e.deadlineOf) : undefined;
    if (plan && !plan.reminders) continue;
    const url = e.link ?? (e.planId ? `/plan/${e.planId}` : '/timeline');
    const when = `${dayMonth(e.at)}${e.allDay ? '' : ', ' + clock(e.at)}`;
    const [night, soon] = reminderTimes(e);
    const due = e.type === 'deadline';
    out.push({
      key: `${e.id}:n`,
      at: night,
      until: e.at,
      title: due ? tr(`কাল শেষ দিন: ${e.title}`, `Due tomorrow: ${e.title}`) : tr(`কাল: ${e.title}`, `Tomorrow: ${e.title}`),
      body: when,
      url,
    });
    out.push({
      key: `${e.id}:s`,
      at: soon,
      until: e.at,
      title: e.allDay
        ? due
          ? tr(`আজ শেষ দিন: ${e.title}`, `Due today: ${e.title}`)
          : tr(`আজ: ${e.title}`, `Today: ${e.title}`)
        : due
          ? tr(`আর ২ ঘণ্টা বাকি: ${e.title}`, `2 hours left: ${e.title}`)
          : tr(`২ ঘণ্টা পরে: ${e.title}`, `In 2 hours: ${e.title}`),
      body: when,
      url,
    });
    // a plain reminder also rings at its own time
    if (e.type === 'reminder' && !e.allDay) out.push({ key: `${e.id}:at`, at: e.at, until: e.at + STALE, title: e.title, body: e.note ?? when, url });
  }
  for (const d of s.docs) {
    if (!d.expiresAt || !d.addedAt) continue;
    for (const before of EXPIRY_ALERT_DAYS) {
      const at = at9(d.expiresAt, -before);
      if (at < now - STALE) continue;
      const title =
        before === 0
          ? tr(`আজ মেয়াদ শেষ: ${d.title}`, `${d.title} expires today`)
          : tr(`${d.title}: মেয়াদ শেষ হতে ${bn(before)} দিন বাকি`, `${d.title} expires in ${before} days`);
      out.push({ key: `doc-${d.id}:${d.expiresAt}:${before}`, at, until: d.expiresAt + 24 * HOUR, title, body: tr('নবায়নের প্রস্তুতি নিন', 'Time to plan the renewal'), url: '/vault' });
    }
  }
  return out;
}

const readFired = (): Record<string, number> => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(FIRED) ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, number>) : {};
  } catch {
    return {};
  }
};

export const notifySupported = () => typeof window !== 'undefined' && 'Notification' in window;
export const notifyPermission = (): NotificationPermission | 'unsupported' => (notifySupported() ? Notification.permission : 'unsupported');

export async function askNotify(): Promise<boolean> {
  if (!notifySupported()) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  return (await Notification.requestPermission()) === 'granted';
}

export async function showNotification(title: string, body: string, url = '/', tag?: string): Promise<boolean> {
  if (notifyPermission() !== 'granted') return false;
  const opts: NotificationOptions & { data?: unknown } = { body, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag, data: { url } };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.showNotification(title, opts);
      return true;
    }
  } catch {
    /* fall through to the page notification */
  }
  try {
    const n = new Notification(title, opts);
    n.onclick = () => {
      window.focus();
      window.location.assign(url);
    };
    return true;
  } catch {
    return false;
  }
}

/** Checks for due reminders every 30 s while the app is open. */
export function useReminders() {
  const { state } = useStore();
  const { notify } = usePrefs();
  useEffect(() => {
    if (!notify || notifyPermission() !== 'granted') return;
    const check = () => {
      const now = Date.now();
      const fired = readFired();
      let changed = false;
      for (const a of alertsFor(state, now)) {
        if (fired[a.key] || a.at > now || now - a.at > STALE || now > a.until) continue;
        fired[a.key] = now;
        changed = true;
        void showNotification(a.title, a.body, a.url, a.key);
      }
      // forget alerts older than 60 days
      for (const k of Object.keys(fired)) if (now - fired[k] > 60 * 24 * HOUR) delete fired[k], (changed = true);
      if (changed) localStorage.setItem(FIRED, JSON.stringify(fired));
    };
    check();
    const t = setInterval(check, 30_000);
    const vis = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [state, notify]);
}

/** How to get alerts while LifeOps is closed, in one sentence. */
export function closedHint(): string {
  return cloudConfigured
    ? tr(
        'app বন্ধ থাকলেও পেতে Account → Sign in ও sync-এ নোটিফিকেশন চালু করুন, বা ফোনের ক্যালেন্ডারে যোগ করুন।',
        'To get them with LifeOps closed, turn on notifications in Account → Sign in and sync, or add the date to your phone calendar.',
      )
    : tr('app বন্ধ থাকলেও পেতে তারিখটা ফোনের ক্যালেন্ডারে যোগ করুন।', 'To get them with LifeOps closed, add the date to your phone calendar.');
}

/* ---------------- calendar (.ics) ---------------- */

const icsDate = (t: number) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsDay = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
};
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (m) => '\\' + m);

/** Calendar alarms, the same as LifeOps' own: the night before and 2 hours before (9 am for all-day). */
function alarms(e: LifeEvent): string[] {
  const [night, soon] = reminderTimes(e);
  // all-day items start at midnight in the calendar
  const start = e.allDay ? new Date(new Date(e.at).setHours(0, 0, 0, 0)).getTime() : e.at;
  const rel = (t: number) => {
    const m = Math.round((t - start) / 60_000);
    return m < 0 ? `-PT${-m}M` : `PT${m}M`;
  };
  const out = [rel(night), rel(soon)];
  if (e.type === 'reminder' && !e.allDay) out.push('PT0M');
  return out;
}

export function toIcs(events: LifeEvent[]): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LifeOps//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  const stamp = icsDate(Date.now());
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.id}@lifeops.app`, `DTSTAMP:${stamp}`);
    if (e.allDay) {
      const next = new Date(e.at);
      next.setDate(next.getDate() + 1);
      lines.push(`DTSTART;VALUE=DATE:${icsDay(e.at)}`, `DTEND;VALUE=DATE:${icsDay(next.getTime())}`);
    } else {
      lines.push(`DTSTART:${icsDate(e.at)}`, `DTEND:${icsDate(e.at + (e.type === 'appointment' ? HOUR : 15 * 60_000))}`);
    }
    lines.push(`SUMMARY:${esc(e.title)}`);
    if (e.note) lines.push(`DESCRIPTION:${esc(e.note)}`);
    for (const trigger of alarms(e)) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, `TRIGGER:${trigger}`, 'END:VALARM');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

/** Hands the dates to the phone/computer calendar app. */
export function addToCalendar(events: LifeEvent[], name = 'lifeops'): void {
  const blob = new Blob([toIcs(events)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

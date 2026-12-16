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

const FIRED = 'lifeops.fired';
const HOUR = 3_600_000;
/** never show a reminder that is more than this late (e.g. phone was off) */
const STALE = 6 * HOUR;

export interface Alert {
  key: string;
  at: number;
  title: string;
  body: string;
  url: string;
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
    if (e.at < now - STALE) continue;
    if (eventSettled(e, s, now)) continue;
    const plan = e.deadlineOf ? s.plans.find((p) => p.id === e.deadlineOf) : undefined;
    if (plan && !plan.reminders) continue;
    const url = e.link ?? (e.planId ? `/plan/${e.planId}` : '/timeline');
    const when = `${dayMonth(e.at)}${e.allDay ? '' : ', ' + clock(e.at)}`;
    if (e.type === 'deadline') {
      out.push({ key: `${e.id}:d-1`, at: at9(e.at, -1), title: tr(`কাল শেষ দিন: ${e.title}`, `Due tomorrow: ${e.title}`), body: when, url });
      out.push({ key: `${e.id}:d0`, at: Math.min(at9(e.at), e.at - HOUR), title: tr(`আজ শেষ দিন: ${e.title}`, `Due today: ${e.title}`), body: when, url });
    } else if (e.type === 'appointment') {
      out.push({ key: `${e.id}:d-1`, at: at9(e.at, -1) + 11 * HOUR, title: tr(`কাল: ${e.title}`, `Tomorrow: ${e.title}`), body: when, url });
      if (!e.allDay) out.push({ key: `${e.id}:h-2`, at: e.at - 2 * HOUR, title: tr(`২ ঘণ্টা পরে: ${e.title}`, `In 2 hours: ${e.title}`), body: when, url });
    } else {
      out.push({ key: `${e.id}:at`, at: e.allDay ? at9(e.at) : e.at, title: e.title, body: e.note ?? when, url });
    }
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
      out.push({ key: `doc-${d.id}:${d.expiresAt}:${before}`, at, title, body: tr('নবায়নের প্রস্তুতি নিন', 'Time to plan the renewal'), url: '/vault' });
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
        if (fired[a.key] || a.at > now || now - a.at > STALE) continue;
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

/* ---------------- calendar (.ics) ---------------- */

const icsDate = (t: number) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsDay = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
};
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (m) => '\\' + m);

/** Alarms per type: deadlines a day before and on the morning; appointments 2 h before. */
const ALARMS: Record<LifeEvent['type'], string[]> = {
  deadline: ['-P1D', '-PT12H'],
  appointment: ['-P1D', '-PT2H'],
  reminder: ['PT0M'],
  good: ['PT0M'],
};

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
    for (const trigger of ALARMS[e.type]) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, `TRIGGER:${trigger}`, 'END:VALARM');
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

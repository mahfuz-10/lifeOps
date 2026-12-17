import { describe, expect, it } from 'vitest';
import { alertsFor, reminderTimes, toIcs } from '../lib/remind';
import type { LifeEvent, State } from '../state/types';

const HOUR = 3_600_000;
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
const now = at(17, 12);
const state = (events: LifeEvent[]) => ({ events, plans: [], docs: [] }) as unknown as State;
const exam: LifeEvent = { id: 'exam', type: 'appointment', title: 'Exam', at: at(29, 10), custom: true };

describe('reminder times', () => {
  it('rings the night before at 9 pm and 2 hours before', () => {
    expect(reminderTimes(exam)).toEqual([at(28, 21), at(29, 8)]);
  });
  it('uses 9 am on the day for all-day items', () => {
    expect(reminderTimes({ at: at(29, 0), allDay: true })).toEqual([at(28, 21), at(29, 9)]);
  });
  it('keeps the night alert before the 2-hour one even just after midnight', () => {
    const [night, soon] = reminderTimes({ at: at(29, 0, 30) });
    expect(night).toBe(at(28, 21));
    expect(soon).toBe(at(28, 22, 30));
  });
});

describe('alertsFor', () => {
  it('gives every kind of date the same two alerts', () => {
    for (const type of ['deadline', 'appointment', 'reminder'] as const) {
      const list = alertsFor(state([{ ...exam, type }]), now);
      expect(list.filter((a) => a.key.endsWith(':n') || a.key.endsWith(':s')).map((a) => a.at)).toEqual([at(28, 21), at(29, 8)]);
      expect(list.every((a) => a.until >= at(29, 10))).toBe(true);
    }
  });
  it('also rings a plain reminder at its own time', () => {
    const keys = alertsFor(state([{ ...exam, type: 'reminder' }]), now).map((a) => a.key);
    expect(keys).toContain('exam:at');
  });
  it('says what is coming', () => {
    const [night, soon] = alertsFor(state([{ ...exam, type: 'deadline' }]), now);
    expect(night.title).toBe('Due tomorrow: Exam');
    expect(soon.title).toBe('2 hours left: Exam');
  });
  it('forgets dates that have passed', () => {
    expect(alertsFor(state([{ ...exam, at: now - 7 * HOUR }]), now)).toEqual([]);
  });
});

describe('calendar alarms', () => {
  it('match the app: night before and 2 hours before', () => {
    const ics = toIcs([exam]);
    // 10:00 on the 29th: 9 pm the day before is 13 hours earlier
    expect(ics).toContain('TRIGGER:-PT780M');
    expect(ics).toContain('TRIGGER:-PT120M');
  });
  it('for all-day items: 3 hours before midnight and 9 am', () => {
    const ics = toIcs([{ ...exam, at: at(29, 0), allDay: true }]);
    expect(ics).toContain('TRIGGER:-PT180M');
    expect(ics).toContain('TRIGGER:PT540M');
  });
});

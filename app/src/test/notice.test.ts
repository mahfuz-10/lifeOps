import { describe, expect, it } from 'vitest';
import { mockNotice } from '../../server/mock';
import { hashSource, noticeTime, toPlan, toSource } from '../lib/notice';
import type { VaultDoc } from '../state/types';

const docs: VaultDoc[] = [
  { id: 'ssc', kind: 'ssc', title: 'SSC certificate', addedAt: 1 },
  { id: 'hsc', kind: 'hsc', title: 'HSC certificate' },
  { id: 'photo', kind: 'photo', title: 'Photo', addedAt: 1 },
] as VaultDoc[];

describe('noticeTime', () => {
  it('a date alone means the end of that day', () => {
    const t = new Date(noticeTime('2026-12-28')!);
    expect([t.getFullYear(), t.getMonth(), t.getDate(), t.getHours(), t.getMinutes()]).toEqual([2026, 11, 28, 23, 59]);
  });
  it('uses the time when there is one', () => {
    const t = new Date(noticeTime('2026-12-28', '10:30')!);
    expect([t.getHours(), t.getMinutes()]).toEqual([10, 30]);
  });
  it('a date for an event (not a deadline) starts in the morning', () => {
    expect(new Date(noticeTime('2026-12-28', null, false)!).getHours()).toBe(9);
  });
  it('rejects what is not a date', () => {
    expect(noticeTime('28/12/2026')).toBeNull();
    expect(noticeTime('')).toBeNull();
  });
});

describe('toPlan', () => {
  const n = mockNotice('2026-12-17');
  const { plan, events } = toPlan(n, docs, 'notice.pdf');

  it('takes the last date and fee from the notice', () => {
    expect(plan.deadline).toBe(noticeTime(n.deadline!.date, n.deadline!.time));
    expect(plan.fee).toBe(1100);
    expect(plan.title).toBe(n.title);
  });
  it('links papers to vault slots and lists the rest as things to bring', () => {
    expect(plan.steps[0].docs).toEqual(['ssc', 'hsc']);
    expect(plan.steps[2].docs).toEqual(['photo']);
    expect(plan.steps[2].bring).toEqual(['Birth registration certificate']);
    expect(plan.steps[1].docs).toBeUndefined();
  });
  it('keeps later steps closed until the notice says they open', () => {
    expect(plan.steps[3].availableFrom).toBe(noticeTime(n.steps[3].opens_on!, null, false));
    expect(plan.steps[0].availableFrom).toBeUndefined();
  });
  it('turns the notice dates into timeline events', () => {
    expect(events.map((e) => e.title)).toEqual(['SSU admission · Admit card download', 'SSU admission · Admission test']);
    expect(events[1].allDay).toBe(false);
    expect(events.every((e) => e.planId === plan.id)).toBe(true);
  });
  it('keeps what the reader found for the user to check', () => {
    expect(plan.read?.requirements).toHaveLength(2);
    expect(plan.read?.warnings).toEqual(n.warnings);
    expect(plan.source?.site).toBe('admission.ssu.example');
  });
  it('with no last date: 30 days, and says so', () => {
    const before = Date.now();
    const { plan: p } = toPlan({ ...n, deadline: null }, docs, 'x');
    expect(p.deadline).toBeGreaterThanOrEqual(before + 29 * 86_400_000);
    expect(p.read?.warnings[0]).toMatch(/30/);
  });
  it('a notice with no steps still gets one', () => {
    expect(toPlan({ ...n, steps: [] }, docs, 'x').plan.steps).toHaveLength(1);
  });
});

describe('toSource', () => {
  const img = (name: string) => new File(['x'], name, { type: 'image/jpeg' });
  it('a PDF wins over photos', () => {
    const s = toSource([img('a.jpg'), new File(['%PDF'], 'n.pdf', { type: 'application/pdf' })]);
    expect(s?.kind).toBe('pdf');
  });
  it('photos become pages, at most 10', () => {
    const s = toSource(Array.from({ length: 12 }, (_, i) => img(`${i}.jpg`)));
    expect(s?.kind === 'pages' && s.pages.length).toBe(10);
  });
  it('nothing usable gives nothing', () => {
    expect(toSource([])).toBeNull();
  });
});

describe('hashSource', () => {
  it('the same text pasted twice is the same notice', async () => {
    const a = await hashSource({ kind: 'text', text: 'Admission  notice\nLast date 28 Dec' });
    const b = await hashSource({ kind: 'text', text: 'admission notice last date 28 dec ' });
    expect(a).toBe(b);
  });
  it('different notices differ', async () => {
    const a = await hashSource({ kind: 'text', text: 'Admission notice A' });
    const b = await hashSource({ kind: 'text', text: 'Admission notice B' });
    expect(a).not.toBe(b);
  });
  it('turning a photo does not make it a new notice', async () => {
    const f = new File([new Uint8Array([1, 2, 3, 4])], 'p.jpg', { type: 'image/jpeg' });
    const a = await hashSource({ kind: 'pages', pages: [{ id: '1', file: f, rotate: 0 }], clearer: false });
    const b = await hashSource({ kind: 'pages', pages: [{ id: '2', file: f, rotate: 90 }], clearer: true });
    expect(a).toBe(b);
  });
});

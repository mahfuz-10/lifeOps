import { describe, expect, it } from 'vitest';
import { expiringDocs, expiryOf } from '../lib/expiry';
import { planView } from '../state/derive';
import type { Plan, VaultDoc } from '../state/types';

const DAY = 86_400_000;
const now = new Date(2026, 11, 17, 12).getTime();

describe('expiryOf', () => {
  const doc = (days: number, added = true) => ({ id: 'p', kind: 'passport', title: 'Passport', addedAt: added ? 1 : undefined, expiresAt: now + days * DAY }) as unknown as VaultDoc;
  it('has nothing to say about papers without a date or file', () => {
    expect(expiryOf({ ...doc(10), expiresAt: undefined }, now)).toBeNull();
    expect(expiryOf(doc(10, false), now)).toBeNull();
  });
  it('grades how soon', () => {
    expect(expiryOf(doc(200), now)?.tone).toBe('ok');
    expect(expiryOf(doc(60), now)?.tone).toBe('soon');
    expect(expiryOf(doc(10), now)?.tone).toBe('urgent');
    expect(expiryOf(doc(0), now)?.label).toBe('Expires today');
    expect(expiryOf(doc(-3), now)?.tone).toBe('expired');
  });
  it('lists the most urgent first and leaves out the far-off ones', () => {
    const list = expiringDocs([{ ...doc(60), id: 'a' }, { ...doc(5), id: 'b' }, { ...doc(400), id: 'c' }], now);
    expect(list.map((x) => x.doc.id)).toEqual(['b', 'a']);
  });
});

describe('planView', () => {
  const docs = [
    { id: 'ssc', kind: 'ssc', title: 'SSC', addedAt: 1 },
    { id: 'hsc', kind: 'hsc', title: 'HSC' },
  ] as VaultDoc[];
  const plan = {
    id: 'p1',
    title: 'T',
    short: 'T',
    deadline: now + 2 * DAY,
    fee: 0,
    steps: [
      { id: 's1', title: 'Pay', doneAt: now - DAY },
      { id: 's2', title: 'Upload', docs: ['ssc', 'hsc'] },
      { id: 's3', title: 'Admit card', availableFrom: now + 20 * DAY },
    ],
  } as unknown as Plan;

  it('finds the current step and the papers it still needs', () => {
    const v = planView(plan, docs, now);
    expect(v.done).toBe(1);
    expect(v.total).toBe(3);
    expect(v.current?.id).toBe('s2');
    expect(v.missing.map((d) => d.id)).toEqual(['hsc']);
  });
  it('is urgent close to the deadline until everything before it is done', () => {
    expect(planView(plan, docs, now).urgent).toBe(true);
    const done = { ...plan, steps: plan.steps.map((s) => (s.id === 's2' ? { ...s, doneAt: now } : s)) };
    const v = planView(done, docs, now);
    expect(v.applied).toBe(true);
    expect(v.urgent).toBe(false);
    expect(v.waiting).toBe(true);
  });
});

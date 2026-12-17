import { describe, expect, it } from 'vitest';
import { decryptBlob, decryptText, deriveKey, encryptBlob, encryptText, fromB64, keyMatches, makeCheck, newSalt, toB64 } from '../lib/crypto';
import { plannedSms, smsText } from '../lib/smsClient';
import { hashText, referencedFiles } from '../lib/sync';
import type { Plan, State } from '../state/types';
import { fillTemplate, normalizeBdPhone } from '../../server/sms';
import { planSends } from '../../server/smsApi';

describe('encryption', () => {
  it('locks and opens text with the same password and salt', async () => {
    const salt = newSalt();
    const key = await deriveKey('correct horse', salt);
    const box = await encryptText(key, 'রিমার প্ল্যান · deadline 28 Dec');
    expect(box).not.toContain('deadline');
    const again = await deriveKey('correct horse', fromB64(toB64(salt)));
    expect(await decryptText(again, box)).toBe('রিমার প্ল্যান · deadline 28 Dec');
  });
  it('a wrong password is told apart, and cannot open the data', async () => {
    const salt = newSalt();
    const key = await deriveKey('right one', salt);
    const check = await makeCheck(key);
    const wrong = await deriveKey('wrong one', salt);
    expect(await keyMatches(key, check)).toBe(true);
    expect(await keyMatches(wrong, check)).toBe(false);
    await expect(decryptText(wrong, await encryptText(key, 'secret'))).rejects.toThrow();
  });
  it('files keep their bytes and type', async () => {
    const key = await deriveKey('pw-for-files', newSalt());
    const blob = new Blob([new Uint8Array([1, 2, 3, 250])], { type: 'image/jpeg' });
    const back = await decryptBlob(key, await encryptBlob(key, blob), 'image/jpeg');
    expect(back.type).toBe('image/jpeg');
    expect([...new Uint8Array(await back.arrayBuffer())]).toEqual([1, 2, 3, 250]);
  });
  it('the same text twice gives different ciphertext (fresh IV)', async () => {
    const key = await deriveKey('pw', newSalt());
    expect(await encryptText(key, 'same')).not.toBe(await encryptText(key, 'same'));
  });
});

describe('sync helpers', () => {
  it('fingerprints change with the data', () => {
    expect(hashText('{"a":1}')).toBe(hashText('{"a":1}'));
    expect(hashText('{"a":1}')).not.toBe(hashText('{"a":2}'));
  });
  it('finds every file the app refers to', () => {
    const s = {
      docs: [{ id: 'ssc', hasFile: true }, { id: 'nid' }],
      plans: [{ read: { files: [{ id: 'notice-p1-1' }, { id: 'notice-p1-2' }] } }, {}],
    } as unknown as State;
    expect(referencedFiles(s)).toEqual(['ssc', 'notice-p1-1', 'notice-p1-2']);
  });
});

const DAY = 86_400_000;
describe('SMS reminders', () => {
  const now = new Date(2026, 11, 17, 12).getTime();
  const plan = (id: string, days: number, extra: Partial<Plan> = {}) =>
    ({ id, title: `Plan ${id}`, short: `Plan ${id}`, deadline: new Date(2026, 11, 17 + days, 23, 59).getTime(), fee: 0, reminders: true, steps: [{ id: 's1', title: 'Apply' }], ...extra }) as unknown as Plan;
  const state = (plans: Plan[]) => ({ plans, docs: [] }) as unknown as State;

  it('3 days and 1 day before, at 9 in the morning', () => {
    const list = plannedSms(state([plan('a', 10)]), now);
    expect(list.map((r) => r.key)).toEqual(['a:d3', 'a:d1']);
    const at = new Date(list[0].send_at);
    expect([at.getDate(), at.getHours()]).toEqual([24, 9]);
  });
  it('nothing already past, nothing for plans with reminders off or done', () => {
    const done = plan('c', 10, { steps: [{ id: 's1', title: 'Apply', doneAt: now }] } as Partial<Plan>);
    const list = plannedSms(state([plan('a', 2), plan('b', 10, { reminders: false }), done]), now);
    expect(list.map((r) => r.key)).toEqual(['a:d1']);
  });
  it('messages stay short', () => {
    const long = plan('x', 10, { short: 'A very long plan name that goes on and on and on' });
    expect(smsText(long, 3).length).toBeLessThanOrEqual(90);
  });
  it('never more than 40 waiting', () => {
    const many = Array.from({ length: 30 }, (_, i) => plan(`p${i}`, 10 + i));
    expect(plannedSms(state(many), now)).toHaveLength(40);
  });
  void DAY;
});

describe('SMS server', () => {
  it('reads Bangladesh numbers in their usual forms', () => {
    for (const n of ['01712345678', '+8801712345678', '8801712345678', '017-1234 5678']) expect(normalizeBdPhone(n)).toBe('8801712345678');
    for (const n of ['0171234567', '01212345678', '+441234567890', 'abc']) expect(normalizeBdPhone(n)).toBeNull();
  });
  it('fills the gateway template safely', () => {
    const vars = { to: '8801712345678', to_local: '01712345678', text: 'Last date: 28 Dec & fee' };
    expect(fillTemplate('https://g.example/send?to={to}&msg={text}', vars, 'url')).toBe('https://g.example/send?to=8801712345678&msg=Last%20date%3A%2028%20Dec%20%26%20fee');
    expect(fillTemplate('{"to":"{to_local}","message":"{text}"}', { ...vars, text: 'say "hi"' }, 'json')).toBe('{"to":"01712345678","message":"say \\"hi\\""}');
  });
  it('sends only to verified numbers and stops at the monthly cap', () => {
    const due = [
      { id: 1, user_id: 'a', body: 'x' },
      { id: 2, user_id: 'a', body: 'y' },
      { id: 3, user_id: 'b', body: 'z' },
      { id: 4, user_id: 'c', body: 'w' },
    ];
    const plan = planSends(due, new Map([['a', '8801700000001'], ['c', '8801700000003']]), new Map([['c', 20]]), 20);
    expect(plan.send.map((s) => s.id)).toEqual([1, 2]);
    expect(plan.skip).toEqual([
      { id: 3, reason: 'not_verified' },
      { id: 4, reason: 'monthly_cap' },
    ]);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
});

describe('daily limits', () => {
  it('stops one person after their reads, but not others', async () => {
    vi.stubEnv('LIFEOPS_LIMIT_NOTICE', '2');
    const { take } = await import('../../server/limit');
    expect(take('a', 'notice')).toBeNull();
    expect(take('a', 'notice')).toBeNull();
    expect(take('a', 'notice')).toBe('person');
    expect(take('b', 'notice')).toBeNull();
    // questions are counted apart
    expect(take('a', 'ask')).toBeNull();
  });
  it('a failed call is given back', async () => {
    vi.stubEnv('LIFEOPS_LIMIT_NOTICE', '1');
    const { giveBack, take } = await import('../../server/limit');
    expect(take('a', 'notice')).toBeNull();
    giveBack('a', 'notice');
    expect(take('a', 'notice')).toBeNull();
  });
  it('the whole server has a ceiling too', async () => {
    vi.stubEnv('LIFEOPS_LIMIT_TOTAL', '3');
    const { take } = await import('../../server/limit');
    expect(['a', 'b', 'c'].map((ip) => take(ip, 'notice'))).toEqual([null, null, null]);
    expect(take('d', 'notice')).toBe('server');
  });
});

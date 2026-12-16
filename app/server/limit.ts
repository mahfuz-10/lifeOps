// Daily limits, so nobody can run up the API bill by calling /api/notice in a loop.
// Counts live in memory: on one server that is exact; on serverless hosts each
// instance counts on its own, so the real ceiling there is the spend limit set in
// the Anthropic Console (set one before going public).
import type { IncomingMessage } from 'node:http';

export type Kind = 'notice' | 'ask';

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : d;
};
/** per person (IP) per day, and for the whole server per day */
const limits = () => ({
  notice: num(process.env.LIFEOPS_LIMIT_NOTICE, 15),
  ask: num(process.env.LIFEOPS_LIMIT_ASK, 60),
  total: num(process.env.LIFEOPS_LIMIT_TOTAL, 500),
});

let day = '';
let total = 0;
const people = new Map<string, Record<Kind, number>>();

const today = () => new Date().toISOString().slice(0, 10);

export function clientIp(req: IncomingMessage): string {
  const fwd = req.headers['x-forwarded-for'];
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim();
  return first || req.socket.remoteAddress || 'unknown';
}

/** Counts one call. Returns null when allowed, or what was used up. */
export function take(ip: string, kind: Kind): 'person' | 'server' | null {
  const d = today();
  if (d !== day) {
    day = d;
    total = 0;
    people.clear();
  }
  const l = limits();
  const p = people.get(ip) ?? { notice: 0, ask: 0 };
  if (p[kind] >= l[kind]) return 'person';
  if (total >= l.total) return 'server';
  p[kind]++;
  total++;
  people.set(ip, p);
  return null;
}

/** A failed call (our side or Anthropic's) gives the count back. */
export function giveBack(ip: string, kind: Kind) {
  const p = people.get(ip);
  if (p && p[kind] > 0) p[kind]--;
  if (total > 0) total--;
}

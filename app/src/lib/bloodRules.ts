// Blood donation rules shared by the app and the server: who can give to whom,
// how long a donor waits, distances, and which donors a request reaches.
// Pure functions only (no browser or server APIs), so both sides use the same code.

export const GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
export type Group = (typeof GROUPS)[number];
export const isGroup = (g: unknown): g is Group => typeof g === 'string' && (GROUPS as readonly string[]).includes(g);

/** Who a patient can receive red cells from. */
export const CAN_RECEIVE: Record<Group, Group[]> = {
  'O-': ['O-'],
  'O+': ['O+', 'O-'],
  'A-': ['A-', 'O-'],
  'A+': ['A+', 'A-', 'O+', 'O-'],
  'B-': ['B-', 'O-'],
  'B+': ['B+', 'B-', 'O+', 'O-'],
  'AB-': ['AB-', 'A-', 'B-', 'O-'],
  'AB+': [...GROUPS],
};

/** months a donor waits between whole-blood donations */
export const GAP_MONTHS = 4;
const DAY = 86_400_000;
export const GAP_DAYS = 120;

export const canDonate = (lastDonated: number | null | undefined, now: number) => !lastDonated || now - lastDonated >= GAP_DAYS * DAY;
/** first day the donor can give again */
export const nextDonation = (lastDonated: number) => lastDonated + GAP_DAYS * DAY;

/**
 * Locations are kept to two decimals (about 1 km), on the phone before they
 * leave it. Nobody, the server included, learns a donor's exact address.
 */
export const roughCoord = (v: number) => Math.round(v * 100) / 100;

/** Bangladesh, with a little margin: requests and donors outside are refused. */
export const inBangladesh = (lat: number, lng: number) => lat >= 20.3 && lat <= 26.8 && lng >= 87.9 && lng <= 92.8;

/** Great-circle distance in km. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Box around a point, for a cheap first filter in the database. */
export function boxAround(lat: number, lng: number, km: number) {
  const dLat = km / 111;
  const dLng = km / (111 * Math.max(0.2, Math.cos(lat * (Math.PI / 180))));
  return { minLat: lat - dLat, maxLat: lat + dLat, minLng: lng - dLng, maxLng: lng + dLng };
}

export interface DonorRow {
  user_id: string;
  blood_group: string;
  lat: number | string;
  lng: number | string;
  last_donated: string | null;
}

export interface Match {
  user_id: string;
  km: number;
}

/**
 * The donors one request reaches: right group, able to give today, within the
 * radius, not the person asking, and not already asked too often today.
 * Nearest first, at most `max`.
 */
export function matchDonors(
  donors: DonorRow[],
  req: { user_id: string; group: Group; lat: number; lng: number },
  now: number,
  opts: { radiusKm: number; max: number; askedToday?: Map<string, number>; perDay?: number },
): Match[] {
  const ok = new Set<string>(CAN_RECEIVE[req.group]);
  const out: Match[] = [];
  for (const d of donors) {
    if (d.user_id === req.user_id || !ok.has(d.blood_group)) continue;
    if (!canDonate(d.last_donated ? Date.parse(d.last_donated) : null, now)) continue;
    if ((opts.askedToday?.get(d.user_id) ?? 0) >= (opts.perDay ?? Infinity)) continue;
    const km = distanceKm(req, { lat: Number(d.lat), lng: Number(d.lng) });
    if (km > opts.radiusKm) continue;
    out.push({ user_id: d.user_id, km: Math.round(km * 10) / 10 });
  }
  return out.sort((a, b) => a.km - b.km).slice(0, opts.max);
}

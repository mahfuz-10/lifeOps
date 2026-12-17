import { describe, expect, it } from 'vitest';
import { CAN_RECEIVE, GROUPS, boxAround, canDonate, distanceKm, inBangladesh, isGroup, matchDonors, roughCoord, type DonorRow } from '../lib/bloodRules';
import { keyBytes } from '../lib/push';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-17T06:00:00Z');
const MIRPUR = { lat: 23.81, lng: 90.37 };

describe('blood rules', () => {
  it('knows who can give to whom', () => {
    expect(CAN_RECEIVE['O-']).toEqual(['O-']);
    expect(CAN_RECEIVE['AB+']).toHaveLength(8);
    expect(CAN_RECEIVE['B+']).toEqual(['B+', 'B-', 'O+', 'O-']);
    // O- can give to everyone
    for (const g of GROUPS) expect(CAN_RECEIVE[g]).toContain('O-');
    expect(isGroup('B+')).toBe(true);
    expect(isGroup('C+')).toBe(false);
  });

  it('waits 120 days between donations', () => {
    expect(canDonate(null, NOW)).toBe(true);
    expect(canDonate(NOW - 119 * DAY, NOW)).toBe(false);
    expect(canDonate(NOW - 120 * DAY, NOW)).toBe(true);
  });

  it('rounds locations to about 1 km and keeps to Bangladesh', () => {
    expect(roughCoord(23.81234)).toBe(23.81);
    expect(roughCoord(90.3678)).toBe(90.37);
    expect(inBangladesh(23.81, 90.37)).toBe(true);
    expect(inBangladesh(22.57, 88.36 - 1)).toBe(false); // west of the border box
    expect(inBangladesh(28.6, 77.2)).toBe(false);
  });

  it('measures distance', () => {
    // Mirpur 10 to Dhaka Medical College, about 9 km
    const km = distanceKm(MIRPUR, { lat: 23.726, lng: 90.397 });
    expect(km).toBeGreaterThan(8);
    expect(km).toBeLessThan(11);
    const box = boxAround(MIRPUR.lat, MIRPUR.lng, 10);
    expect(box.maxLat - box.minLat).toBeCloseTo(20 / 111, 3);
    expect(box.maxLng - box.minLng).toBeGreaterThan(box.maxLat - box.minLat);
  });

  it('matches only donors who can help', () => {
    const donors: DonorRow[] = [
      { user_id: 'near-o-neg', blood_group: 'O-', lat: '23.82', lng: '90.37', last_donated: null },
      { user_id: 'near-b-pos', blood_group: 'B+', lat: 23.8, lng: 90.36, last_donated: '2026-05-01' },
      { user_id: 'wrong-group', blood_group: 'A+', lat: 23.81, lng: 90.37, last_donated: null },
      { user_id: 'gave-recently', blood_group: 'B+', lat: 23.81, lng: 90.37, last_donated: '2026-11-20' },
      { user_id: 'too-far', blood_group: 'B+', lat: 22.34, lng: 91.83, last_donated: null },
      { user_id: 'asked-a-lot', blood_group: 'O+', lat: 23.81, lng: 90.38, last_donated: null },
      { user_id: 'me', blood_group: 'B+', lat: 23.81, lng: 90.37, last_donated: null },
    ];
    const m = matchDonors(donors, { user_id: 'me', group: 'B+', ...MIRPUR }, NOW, {
      radiusKm: 10,
      max: 30,
      askedToday: new Map([['asked-a-lot', 3]]),
      perDay: 3,
    });
    expect(m.map((x) => x.user_id).sort()).toEqual(['near-b-pos', 'near-o-neg']);
    expect(m[0].km).toBeLessThanOrEqual(m[1].km);
    expect(matchDonors(donors, { user_id: 'me', group: 'B+', ...MIRPUR }, NOW, { radiusKm: 10, max: 1 })).toHaveLength(1);
  });
});

describe('push key', () => {
  it('decodes a base64url key', () => {
    const bytes = keyBytes('AQIDBP8');
    expect([...bytes]).toEqual([1, 2, 3, 4, 255]);
  });
});

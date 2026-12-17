// POST /api/blood (signed in), with {action}:
//   request  {group, lat, lng, place, note}  → asks the matching donors nearby (push)
//   mine                                     → my open request and the donors who said yes
//   close    {id}                            → closes my request
//   inbox                                    → open requests that reached me as a donor
//   offer    {id, phone}                     → "I can give": the person asking gets my number
//
// Privacy: donors are stored with blood group, last donation and a location
// rounded to about 1 km, nothing else. The person asking never learns who a
// donor is until that donor chooses to share a number. Donors never see the
// asker's name or number.
//
// Limits (environment, optional): BLOOD_RADIUS_KM (10), BLOOD_MAX_DONORS (30),
// BLOOD_REQUESTS_PER_DAY (3), BLOOD_ALERTS_PER_DAY (3, per donor), BLOOD_HOURS (24).
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { SupabaseClient } from '@supabase/supabase-js';
import { send } from './http';
import { pushTo } from './push';
import { normalizeBdPhone } from './sms';
import { db, fail, jsonBody, num, userOf } from './supa';
import { CAN_RECEIVE, boxAround, inBangladesh, isGroup, matchDonors, roughCoord, type DonorRow } from '../src/lib/bloodRules';

const HOUR = 3_600_000;
const clean = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const kmText = (km: number, lang: 'bn' | 'en') => {
  const v = km < 1 ? '<1' : km.toFixed(1).replace(/\.0$/, '');
  return lang === 'bn' ? v.replace(/[0-9]/g, (c) => '০১২৩৪৫৬৭৮৯'[+c]) : v;
};

interface Body {
  action?: string;
  id?: string;
  group?: string;
  lat?: number;
  lng?: number;
  place?: string;
  note?: string;
  phone?: string;
}

export async function handleBlood(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') return fail(res, 405, 'failed');
  const d = db();
  if (!d) return fail(res, 503, 'not_configured');
  const user = await userOf(req, d);
  if (!user) return fail(res, 401, 'signed_out');
  const body = (await jsonBody<Body>(req)) ?? {};
  try {
    switch (body.action) {
      case 'request':
        return await request(d, user, body, res);
      case 'mine':
        return await mine(d, user, res);
      case 'close':
        return await close(d, user, body, res);
      case 'inbox':
        return await inbox(d, user, res);
      case 'offer':
        return await offer(d, user, body, res);
      default:
        return fail(res, 400, 'failed');
    }
  } catch (e) {
    console.error('[blood]', e instanceof Error ? e.message : e);
    return fail(res, 502, 'failed');
  }
}

async function request(d: SupabaseClient, user: string, b: Body, res: ServerResponse) {
  const group = b.group;
  const lat = Number(b.lat);
  const lng = Number(b.lng);
  const place = clean(b.place, 80);
  const note = clean(b.note, 200);
  if (!isGroup(group)) return fail(res, 400, 'bad_group');
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !inBangladesh(lat, lng)) return fail(res, 400, 'bad_place');
  if (place.length < 2) return fail(res, 400, 'bad_place');

  const now = Date.now();
  const since = new Date(now - 24 * HOUR).toISOString();
  const { count: mineToday } = await d.from('blood_requests').select('id', { count: 'exact', head: true }).eq('user_id', user).gte('created_at', since);
  if ((mineToday ?? 0) >= num(process.env.BLOOD_REQUESTS_PER_DAY, 3)) return fail(res, 429, 'too_many');

  const radiusKm = num(process.env.BLOOD_RADIUS_KM, 10);
  const box = boxAround(lat, lng, radiusKm);
  const { data: near, error } = await d
    .from('donors')
    .select('user_id, blood_group, lat, lng, last_donated')
    .eq('active', true)
    .in('blood_group', CAN_RECEIVE[group])
    .gte('lat', box.minLat)
    .lte('lat', box.maxLat)
    .gte('lng', box.minLng)
    .lte('lng', box.maxLng)
    .limit(1000);
  if (error) throw error;

  // donors already asked often today are left alone
  const ids = (near ?? []).map((r) => r.user_id as string);
  const askedToday = new Map<string, number>();
  if (ids.length) {
    const { data: recent } = await d.from('blood_matches').select('donor_id').in('donor_id', ids).gte('created_at', since);
    for (const r of recent ?? []) askedToday.set(r.donor_id, (askedToday.get(r.donor_id) ?? 0) + 1);
  }
  const matches = matchDonors((near ?? []) as DonorRow[], { user_id: user, group, lat, lng }, now, {
    radiusKm,
    max: num(process.env.BLOOD_MAX_DONORS, 30),
    askedToday,
    perDay: num(process.env.BLOOD_ALERTS_PER_DAY, 3),
  });
  if (matches.length === 0) return send(res, 200, { ok: true, id: null, matched: 0 });

  const { data: made, error: e2 } = await d
    .from('blood_requests')
    .insert({
      user_id: user,
      blood_group: group,
      lat: roughCoord(lat),
      lng: roughCoord(lng),
      place,
      note: note || null,
      matched: matches.length,
      expires_at: new Date(now + num(process.env.BLOOD_HOURS, 24) * HOUR).toISOString(),
    })
    .select('id')
    .single();
  if (e2) throw e2;
  const id = made.id as string;
  const { error: e3 } = await d.from('blood_matches').insert(matches.map((m) => ({ request_id: id, donor_id: m.user_id, km: m.km })));
  if (e3) throw e3;

  const kmOf = new Map(matches.map((m) => [m.user_id, m.km]));
  // the message names the place but never the person asking
  await Promise.all(
    matches.map((m) =>
      pushTo(
        d,
        [m.user_id],
        (lang) => ({
          title: lang === 'bn' ? `${group} রক্ত দরকার, ${kmText(kmOf.get(m.user_id)!, lang)} কি.মি. দূরে` : `${group} blood needed, ${kmText(kmOf.get(m.user_id)!, lang)} km away`,
          body: lang === 'bn' ? `${place}। দিতে পারলে LifeOps খুলে জানান।` : `${place}. If you can give, open LifeOps to say so.`,
          url: `/sos/blood?r=${id}`,
          tag: `blood-${id}`,
        }),
        true,
      ),
    ),
  );
  send(res, 200, { ok: true, id, matched: matches.length });
}

async function mine(d: SupabaseClient, user: string, res: ServerResponse) {
  const { data: r } = await d
    .from('blood_requests')
    .select('id, blood_group, place, note, matched, created_at, expires_at')
    .eq('user_id', user)
    .is('closed_at', null)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!r) return send(res, 200, { ok: true, request: null, offers: [] });
  const { data: offers } = await d.from('blood_offers').select('blood_group, km, phone, created_at').eq('request_id', r.id).order('created_at');
  send(res, 200, {
    ok: true,
    request: { id: r.id, group: r.blood_group, place: r.place, note: r.note, matched: r.matched, at: Date.parse(r.created_at), until: Date.parse(r.expires_at) },
    offers: (offers ?? []).map((o) => ({ group: o.blood_group, km: o.km, phone: o.phone, at: Date.parse(o.created_at) })),
  });
}

async function close(d: SupabaseClient, user: string, b: Body, res: ServerResponse) {
  const id = clean(b.id, 40);
  if (!id) return fail(res, 400, 'failed');
  await d.from('blood_requests').update({ closed_at: new Date().toISOString() }).eq('id', id).eq('user_id', user);
  send(res, 200, { ok: true });
}

async function inbox(d: SupabaseClient, user: string, res: ServerResponse) {
  const { data: matches } = await d.from('blood_matches').select('request_id, km').eq('donor_id', user).order('created_at', { ascending: false }).limit(20);
  if (!matches?.length) return send(res, 200, { ok: true, requests: [] });
  const ids = matches.map((m) => m.request_id as string);
  const [{ data: reqs }, { data: mineOffers }] = await Promise.all([
    d.from('blood_requests').select('id, blood_group, place, note, created_at, expires_at').in('id', ids).is('closed_at', null).gt('expires_at', new Date().toISOString()),
    d.from('blood_offers').select('request_id').eq('donor_id', user).in('request_id', ids),
  ]);
  const offered = new Set((mineOffers ?? []).map((o) => o.request_id as string));
  const kmOf = new Map(matches.map((m) => [m.request_id as string, m.km as number]));
  send(res, 200, {
    ok: true,
    requests: (reqs ?? [])
      .map((r) => ({ id: r.id, group: r.blood_group, place: r.place, note: r.note, km: kmOf.get(r.id) ?? null, at: Date.parse(r.created_at), until: Date.parse(r.expires_at), offered: offered.has(r.id) }))
      .sort((a, b) => b.at - a.at),
  });
}

async function offer(d: SupabaseClient, user: string, b: Body, res: ServerResponse) {
  const id = clean(b.id, 40);
  const phone = normalizeBdPhone(String(b.phone ?? ''));
  if (!phone) return fail(res, 400, 'bad_phone');
  const { data: match } = await d.from('blood_matches').select('km').eq('request_id', id).eq('donor_id', user).maybeSingle();
  if (!match) return fail(res, 404, 'gone');
  const { data: r } = await d.from('blood_requests').select('user_id, blood_group, closed_at, expires_at').eq('id', id).maybeSingle();
  if (!r || r.closed_at || Date.parse(r.expires_at) < Date.now()) return fail(res, 404, 'gone');
  const { data: me } = await d.from('donors').select('blood_group').eq('user_id', user).maybeSingle();
  const { error } = await d
    .from('blood_offers')
    .upsert({ request_id: id, donor_id: user, blood_group: me?.blood_group ?? null, km: match.km, phone }, { onConflict: 'request_id,donor_id' });
  if (error) throw error;
  await pushTo(
    d,
    [r.user_id],
    (lang) => ({
      title: lang === 'bn' ? 'একজন donor রক্ত দিতে রাজি' : 'A donor can give blood',
      body:
        lang === 'bn'
          ? `${me?.blood_group ?? r.blood_group}, ${kmText(match.km, lang)} কি.মি. দূরে। নম্বর দেখতে LifeOps খুলুন।`
          : `${me?.blood_group ?? r.blood_group}, ${kmText(match.km, lang)} km away. Open LifeOps to see the number.`,
      url: '/sos/blood',
      tag: `offer-${id}`,
    }),
    true,
  );
  send(res, 200, { ok: true });
}

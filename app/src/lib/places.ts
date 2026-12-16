// Nearest hospitals, blood banks, pharmacies, police and fire stations, from OpenStreetMap.
// Free, no key, and it covers all of Bangladesh. Results are kept on the
// device so the last list still shows with a weak or no connection.
import { isBn } from './i18n';

export type PlaceKind = 'hospital' | 'blood' | 'pharmacy' | 'police' | 'fire';

export interface Place {
  id: string;
  name: string;
  lat: number;
  lng: number;
  km: number;
  phone?: string;
  open24?: boolean;
  emergency?: boolean;
  address?: string;
  /** a hospital shown in the blood list because few blood banks are mapped nearby */
  viaHospital?: boolean;
}

export interface PlaceResult {
  places: Place[];
  /** km searched */
  radius: number;
  at: number;
  /** from the saved copy because the network failed */
  saved?: boolean;
}

const FILTERS: Record<PlaceKind, string[]> = {
  hospital: ['["amenity"="hospital"]', '["healthcare"="hospital"]'],
  blood: [
    '["healthcare"="blood_donation"]',
    '["healthcare"="blood_bank"]',
    '["amenity"="blood_bank"]',
    '["name"~"blood bank|blood donation|transfusion|ব্লাড ব্যাংক|রক্ত ?ব্যাংক|সন্ধানী|বাঁধন|sandhani|badhan",i]',
  ],
  pharmacy: ['["amenity"="pharmacy"]', '["healthcare"="pharmacy"]', '["shop"="chemist"]'],
  police: ['["amenity"="police"]'],
  fire: ['["amenity"="fire_station"]'],
};

const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
/** Overpass is often busy; don't make someone in an emergency wait for it. */
const OVERPASS_MS = 7000;
const CACHE = 'lifeops.places';
const MAX = 8;

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

interface OsmElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

async function overpass(kind: PlaceKind, lat: number, lng: number, meters: number, signal: AbortSignal): Promise<OsmElement[]> {
  const parts = FILTERS[kind].map((f) => `nwr${f}(around:${meters},${lat},${lng});`).join('');
  const query = `[out:json][timeout:15];(${parts});out center tags 80;`;
  let lastError: unknown;
  for (const url of ENDPOINTS) {
    try {
      const each = new AbortController();
      const stop = () => each.abort();
      signal.addEventListener('abort', stop);
      const timer = setTimeout(stop, OVERPASS_MS);
      try {
        const res = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: query }), signal: each.signal });
        if (!res.ok) throw new Error(`overpass ${res.status}`);
        const json = (await res.json()) as { elements?: OsmElement[]; remark?: string };
        // a broken mirror answers 200 with an error page or a remark
        if (!Array.isArray(json.elements) || (json.remark && !json.elements.length)) throw new Error('overpass remark');
        return json.elements;
      } finally {
        clearTimeout(timer);
        signal.removeEventListener('abort', stop);
      }
    } catch (e) {
      if (signal.aborted) throw e;
      lastError = e;
    }
  }
  throw lastError;
}

/** A bare 'Hospital' or 'Pharmacy' with no real name helps nobody choose. */
const GENERIC = /^(hospital|pharmacy|police|police station|fire station|clinic|blood bank|হাসপাতাল|ফার্মেসি|থানা|ব্লাড ব্যাংক)$/i;
/** Nominatim tags some blood banks only as a building or hospital: trust the name. */
const BLOOD_NAME = /blood|transfusion|ব্লাড|রক্ত|সন্ধানী|বাঁধন|sandhani|badhan/i;

function toPlaces(elements: OsmElement[], from: { lat: number; lng: number }): Place[] {
  const bn = isBn();
  const out: Place[] = [];
  for (const el of elements) {
    const t = el.tags ?? {};
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    const name = (bn ? t['name:bn'] || t.name : t['name:en'] || t.name) || t['name:en'] || t['name:bn'];
    if (lat == null || lng == null || !name || GENERIC.test(name.trim())) continue;
    const phone = (t.phone || t['contact:phone'] || t['contact:mobile'] || '').split(/[;,]/)[0].trim();
    const street = [t['addr:street'], t['addr:suburb'] || t['addr:city']].filter(Boolean).join(', ');
    out.push({
      id: `${el.type}${el.id}`,
      name: name.trim(),
      lat,
      lng,
      km: haversineKm(from, { lat, lng }),
      phone: phone || undefined,
      open24: t.opening_hours === '24/7',
      emergency: t.emergency === 'yes',
      address: street || undefined,
    });
  }
  // the same place is often mapped twice (a point and a building)
  const seen = new Map<string, Place>();
  for (const p of out.sort((a, b) => a.km - b.km)) {
    const key = p.name.toLowerCase().replace(/\s+/g, ' ');
    const twin = seen.get(key);
    if (twin && haversineKm(twin, p) < 0.3) continue;
    seen.set(key, p);
  }
  return [...seen.values()].slice(0, MAX);
}

const NOMINATIM: Record<PlaceKind, { q: string; types: string[] }> = {
  hospital: { q: 'hospital', types: ['hospital'] },
  blood: { q: 'blood', types: ['blood_donation', 'blood_bank'] },
  pharmacy: { q: 'pharmacy', types: ['pharmacy', 'chemist'] },
  police: { q: 'police', types: ['police'] },
  fire: { q: 'fire station', types: ['fire_station'] },
};

interface NominatimHit {
  osm_type: string;
  osm_id: number;
  lat: string;
  lon: string;
  name?: string;
  type: string;
  display_name: string;
  extratags?: Record<string, string>;
}

/** Second source: Nominatim, searching a box around the user. */
async function nominatim(kind: PlaceKind, lat: number, lng: number, km: number, signal: AbortSignal): Promise<OsmElement[]> {
  const dLat = km / 111;
  const dLng = km / (111 * Math.cos((lat * Math.PI) / 180));
  const box = [lng - dLng, lat + dLat, lng + dLng, lat - dLat].map((n) => n.toFixed(5)).join(',');
  const { q, types } = NOMINATIM[kind];
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=40&bounded=1&extratags=1&accept-language=${isBn() ? 'bn,en' : 'en'}&q=${encodeURIComponent(q)}&viewbox=${box}`;
  const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`nominatim ${res.status}`);
  const hits = (await res.json()) as NominatimHit[];
  return hits
    .filter((h) => types.includes(h.type) || (kind === 'blood' && BLOOD_NAME.test(h.name ?? '')))
    .map((h) => ({
      type: h.osm_type,
      id: h.osm_id,
      lat: Number(h.lat),
      lon: Number(h.lon),
      tags: { ...(h.extratags ?? {}), name: h.name || h.display_name.split(',')[0] },
    }));
}

/** Overpass first (it has phone numbers and hours), Nominatim when it is busy. */
let overpassDownUntil = 0;

async function search(kind: PlaceKind, lat: number, lng: number, km: number, signal: AbortSignal): Promise<OsmElement[]> {
  if (Date.now() < overpassDownUntil) return nominatim(kind, lat, lng, km, signal);
  try {
    return await overpass(kind, lat, lng, km * 1000, signal);
  } catch (e) {
    if (signal.aborted) throw e;
    overpassDownUntil = Date.now() + 10 * 60_000;
    return nominatim(kind, lat, lng, km, signal);
  }
}

type Saved = Record<string, PlaceResult & { lat: number; lng: number; lang: string }>;

function readSaved(): Saved {
  try {
    return JSON.parse(localStorage.getItem(CACHE) || '{}') as Saved;
  } catch {
    return {};
  }
}

function savedFor(kind: PlaceKind, lat: number, lng: number, maxAgeMs: number): PlaceResult | null {
  const s = readSaved()[kind];
  if (!s || Date.now() - s.at > maxAgeMs || s.lang !== (isBn() ? 'bn' : 'en')) return null;
  if (haversineKm(s, { lat, lng }) > 1) return null;
  // distances from where the user is now
  return { ...s, places: s.places.map((p) => ({ ...p, km: haversineKm({ lat, lng }, p) })).sort((a, b) => a.km - b.km) };
}

function save(kind: PlaceKind, lat: number, lng: number, r: PlaceResult) {
  try {
    const all = readSaved();
    all[kind] = { ...r, lat, lng, lang: isBn() ? 'bn' : 'en' };
    localStorage.setItem(CACHE, JSON.stringify(all));
  } catch {
    /* storage full or blocked: the live list still shows */
  }
}

/**
 * Up to 8 nearest places: 5 km first, widening to 10 and then 25 km where
 * places are sparse (villages, upazilas).
 */
export async function nearbyPlaces(kind: PlaceKind, lat: number, lng: number, signal: AbortSignal): Promise<PlaceResult> {
  const fresh = savedFor(kind, lat, lng, 6 * 3_600_000);
  if (fresh) return fresh;
  try {
    let result: PlaceResult = { places: [], radius: 5, at: Date.now() };
    for (const km of [5, 10, 25]) {
      const places = toPlaces(await search(kind, lat, lng, km, signal), { lat, lng });
      result = { places, radius: km, at: Date.now() };
      if (places.length >= 3) break;
    }
    if (kind === 'blood' && result.places.length < 3) result = await withHospitals(result, lat, lng, signal);
    save(kind, lat, lng, result);
    return result;
  } catch (e) {
    // no network, a slow server or a timeout: fall back to the last list here
    const old = savedFor(kind, lat, lng, 30 * 86_400_000);
    if (old) return { ...old, saved: true };
    throw e;
  }
}

/**
 * Outside Dhaka few blood banks are on the map, but district and medical
 * college hospitals have a transfusion unit. Fill the list with the nearest
 * hospitals, clearly marked, so the user always has somewhere to call.
 */
async function withHospitals(blood: PlaceResult, lat: number, lng: number, signal: AbortSignal): Promise<PlaceResult> {
  try {
    const h = await nearbyPlaces('hospital', lat, lng, signal);
    const names = new Set(blood.places.map((p) => p.name.toLowerCase()));
    const extra = h.places.filter((p) => !names.has(p.name.toLowerCase())).map((p) => ({ ...p, viaHospital: true }));
    return { ...blood, places: [...blood.places, ...extra].slice(0, MAX), radius: Math.max(blood.radius, h.radius) };
  } catch (e) {
    if (signal.aborted) throw e;
    return blood;
  }
}

/** Area name → coordinates, for when the phone's location is off. */
export async function geocodeArea(area: string, signal: AbortSignal): Promise<{ lat: number; lng: number } | null> {
  const key = `lifeops.geo.${area.toLowerCase()}`;
  try {
    const hit = localStorage.getItem(key);
    if (hit) return JSON.parse(hit) as { lat: number; lng: number };
  } catch {
    /* ignore */
  }
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=bd&q=${encodeURIComponent(area)}`;
  const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) return null;
  const [first] = (await res.json()) as { lat: string; lon: string }[];
  if (!first) return null;
  const pos = { lat: Number(first.lat), lng: Number(first.lon) };
  try {
    localStorage.setItem(key, JSON.stringify(pos));
  } catch {
    /* ignore */
  }
  return pos;
}

export const directionsUrl = (p: { lat: number; lng: number }) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;

/** Map centred on one place, with its pin. */
export const placeEmbedUrl = (p: Place) =>
  `https://maps.google.com/maps?q=${encodeURIComponent(`${p.lat.toFixed(6)},${p.lng.toFixed(6)} (${p.name})`)}&z=16&output=embed`;

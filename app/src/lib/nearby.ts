// "What's near me", anywhere in Bangladesh: the phone's location when allowed,
// the area from the profile otherwise. Places come from Google Maps, so the
// results are real wherever the user is.
import { useCallback, useEffect, useState } from 'react';
import { locate } from './device';

export type Where =
  | { kind: 'locating' }
  | { kind: 'gps'; lat: number; lng: number }
  | { kind: 'area'; area: string }
  | { kind: 'none' };

/** Last fix in this session, so moving between SOS screens doesn't ask again. */
let cached: { lat: number; lng: number; at: number } | null = null;
const FRESH_MS = 5 * 60_000;

export function useWhere(area: string): { where: Where; retry: () => void } {
  const [where, setWhere] = useState<Where>(() =>
    cached && Date.now() - cached.at < FRESH_MS ? { kind: 'gps', lat: cached.lat, lng: cached.lng } : { kind: 'locating' },
  );

  const find = useCallback(() => {
    setWhere({ kind: 'locating' });
    locate()
      .then((p) => {
        cached = { lat: p.lat, lng: p.lng, at: Date.now() };
        setWhere({ kind: 'gps', lat: p.lat, lng: p.lng });
      })
      .catch(() => setWhere(area.trim() ? { kind: 'area', area: area.trim() } : { kind: 'none' }));
  }, [area]);

  useEffect(() => {
    if (where.kind === 'locating') find();
    // run once on mount; retry() handles later attempts
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { where, retry: find };
}

const near = (query: string, w: Where): string => {
  if (w.kind === 'gps') return `${query} near ${w.lat.toFixed(5)},${w.lng.toFixed(5)}`;
  if (w.kind === 'area') return `${query} near ${w.area}, Bangladesh`;
  return `${query} near me`;
};

/** Opens Google Maps (the app on a phone) with the nearest places listed. */
export function mapsSearchUrl(query: string, w: Where): string {
  if (w.kind === 'gps') return `https://www.google.com/maps/search/${encodeURIComponent(query)}/@${w.lat.toFixed(5)},${w.lng.toFixed(5)},15z`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(near(query, w))}`;
}

/** A map to show inside the app. No key needed. */
export function mapsEmbedUrl(query: string, w: Where): string {
  if (w.kind === 'gps') {
    const ll = `${w.lat.toFixed(5)},${w.lng.toFixed(5)}`;
    // "near" plus ll: search around the phone, not around the network's location
    return `https://maps.google.com/maps?q=${encodeURIComponent(`${query} near ${ll}`)}&ll=${ll}&z=14&output=embed`;
  }
  const q = w.kind === 'area' ? near(query, w) : `${query}, Bangladesh`;
  return `https://maps.google.com/maps?q=${encodeURIComponent(q)}&z=13&output=embed`;
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

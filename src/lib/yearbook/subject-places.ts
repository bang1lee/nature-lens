/**
 * Where each yearbook subject was last photographed, kept on this device only.
 * Precise coordinates never go into an entry or leave the browser; they only
 * let the capture sheet pick "the same tree" by itself (plan Y3, ADR 0004).
 */
import { suggestSameTree, type Place, type Suggestion } from './same-tree';

export const PLACES_KEY = 'nature-lens:yearbook-places';
type KeyValue = Pick<Storage, 'getItem' | 'setItem'>;
export type PlaceBook = Record<string, Place & { at: string }>;

export function readPlaces(store: KeyValue | null | undefined): PlaceBook {
  try {
    const v = JSON.parse(store?.getItem(PLACES_KEY) || '{}');
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const out: PlaceBook = {};
    for (const [id, p] of Object.entries(v as Record<string, Partial<Place & { at: string }>>)) {
      if (typeof p?.lat === 'number' && typeof p?.lon === 'number' && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180)
        out[id] = { lat: p.lat, lon: p.lon, accuracyM: typeof p.accuracyM === 'number' ? p.accuracyM : undefined, at: String(p.at || '') };
    }
    return out;
  } catch {
    return {};
  }
}

export function rememberPlace(store: KeyValue | null | undefined, subjectId: string, place: Place, at = new Date().toISOString()) {
  const book = readPlaces(store);
  book[subjectId] = { lat: place.lat, lon: place.lon, accuracyM: place.accuracyM, at };
  try { store?.setItem(PLACES_KEY, JSON.stringify(book)); } catch { /* storage full or private mode */ }
}

/**
 * The subject to pick by itself, or null. Only a confident match counts:
 * same spot (score from distance alone ≥ 0.6) and a GPS fix better than 50 m.
 */
export function autoPick(here: Place | null, subjects: readonly { id: string; name: string }[], book: PlaceBook): Suggestion | null {
  if (!here || (here.accuracyM ?? 0) > 50) return null;
  const top = suggestSameTree({ place: here }, subjects.map((s) => ({ id: s.id, label: s.name, place: book[s.id] ?? null })), 1)[0];
  return top && top.score >= 0.6 ? top : null;
}

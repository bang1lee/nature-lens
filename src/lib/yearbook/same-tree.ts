/**
 * Same-tree suggestions (plan Y3, method ②): rank earlier subjects that may be
 * the same tree as a new observation, using distance and species. This only
 * orders a list for the person; it never decides. Runs on the device, so
 * precise coordinates never leave it.
 *
 * Limits: phone GPS can be off by tens of metres under trees, and a row of
 * same-species street trees cannot be told apart this way.
 */
export type Place = { lat: number; lon: number; accuracyM?: number };
export type Sighting = { id: string; label: string; scientificName?: string | null; place?: Place | null; lastSeen?: string };
export type Suggestion = { id: string; label: string; score: number; distanceM: number | null; reasons: string[] };

/** Beyond this distance a subject is not suggested at all. */
export const SAME_TREE_MAX_M = 150;
/** Within this distance (or the two GPS accuracies added) the place counts as the same spot. */
export const SAME_SPOT_M = 15;

export function distanceM(a: Place, b: Place): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function genus(name?: string | null) {
  return name?.trim().split(/\s+/)[0]?.toLowerCase() || '';
}

export function suggestSameTree(now: { scientificName?: string | null; place?: Place | null }, earlier: readonly Sighting[], limit = 3): Suggestion[] {
  const out: Suggestion[] = [];
  for (const s of earlier) {
    const reasons: string[] = [];
    let score = 0;
    let d: number | null = null;
    if (now.place && s.place) {
      d = distanceM(now.place, s.place);
      if (d > SAME_TREE_MAX_M) continue;
      const spot = Math.max(SAME_SPOT_M, (now.place.accuracyM ?? 0) + (s.place.accuracyM ?? 0));
      if (d <= spot) { score += 0.6; reasons.push(`같은 자리(약 ${Math.round(d)}m)`); }
      else { score += 0.6 * (1 - (d - spot) / (SAME_TREE_MAX_M - spot)); reasons.push(`약 ${Math.round(d)}m 떨어짐`); }
    }
    const a = now.scientificName?.trim().toLowerCase();
    const b = s.scientificName?.trim().toLowerCase();
    if (a && b) {
      if (a === b) { score += 0.4; reasons.push('같은 종'); }
      else if (genus(a) && genus(a) === genus(b)) { score += 0.2; reasons.push('같은 속'); }
      else { score -= 0.2; reasons.push('종이 달라요'); }
    }
    if (!reasons.length) continue;
    out.push({ id: s.id, label: s.label, score: Math.max(0, Math.min(1, score)), distanceM: d, reasons });
  }
  return out
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score || (x.distanceM ?? Infinity) - (y.distanceM ?? Infinity) || x.label.localeCompare(y.label))
    .slice(0, limit);
}

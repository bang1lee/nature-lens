/**
 * claim-within-evidence@1: an AI result names a species only when its score
 * clears one threshold. Below it, the result card says the name is not
 * certain and shows the closest candidate as a candidate.
 *
 * 0.5 matches `species_min` in the research core
 * (claude-workspace refimpl/provider_contract.py). It is NOT calibrated on
 * Korean photos yet (HANDOFF NL-PROVIDER-CAL); change it here only, with the
 * calibration evidence.
 */
export const SPECIES_NAME_MIN_SCORE = 0.5;

export const UNCERTAIN_TITLE = '확실하지 않은 식물';

export function isWeakCandidate(score: number | null | undefined): boolean {
  return !(typeof score === 'number' && Number.isFinite(score) && score >= SPECIES_NAME_MIN_SCORE);
}

/**
 * Hold back the species name for an unsaved AI result with a weak top score.
 * A name the person picked themselves, and saved records, stay as they are.
 */
export function shouldHoldSpeciesName(input: {
  score: number | null | undefined;
  isAiDraft: boolean;
  pickedByPerson: boolean;
}): boolean {
  return input.isAiDraft && !input.pickedByPerson && isWeakCandidate(input.score);
}

export function closestCandidateLine(name: string, score: number | null | undefined): string {
  const pct = typeof score === 'number' && Number.isFinite(score) ? Math.round(score * 100) : null;
  return pct !== null && pct > 0 ? `가장 가까운 후보: ${name} · ${pct}%` : `가장 가까운 후보: ${name}`;
}

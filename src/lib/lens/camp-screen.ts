import { CAMP_REACTION_KEYS, type CampCard } from './camp-contract';

/** Seconds each card stays on the big screen. */
export const CAMP_SCREEN_SECONDS = 8;

/** Cards for the big screen: hidden cards never show, pinned first, then newest. */
export function screenQueue(cards: readonly CampCard[]): CampCard[] {
  return cards
    .filter((c) => !c.hidden)
    .slice()
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
}

export function reactionTotal(card: Pick<CampCard, 'reactions'>): number {
  return CAMP_REACTION_KEYS.reduce((sum, k) => sum + (card.reactions[k] || 0), 0);
}

/** Keep showing the same card when the board refreshes, if it is still there. */
export function nextIndex(queue: readonly Pick<CampCard, 'id'>[], currentId: string | null, step: number): number {
  if (!queue.length) return 0;
  const at = currentId ? queue.findIndex((c) => c.id === currentId) : -1;
  const base = at >= 0 ? at : 0;
  return (((base + step) % queue.length) + queue.length) % queue.length;
}

import { seasonalWishesSchema, type SeasonalWish } from './domain';

export const wishStorageKey = 'nature-lens-seasonal-wishes-v1';

export function readWishes(): SeasonalWish[] {
  return seasonalWishesSchema.parse(JSON.parse(localStorage.getItem(wishStorageKey) ?? '[]'));
}

export async function changeWishes(change: (saved: SeasonalWish[]) => SeasonalWish[]) {
  const write = () => {
    const next = seasonalWishesSchema.parse(change(readWishes()));
    localStorage.setItem(wishStorageKey, JSON.stringify(next));
    return next;
  };
  return globalThis.navigator?.locks ? navigator.locks.request(wishStorageKey, write) : write();
}

export function mergeWishes(incoming: SeasonalWish[]) {
  return changeWishes((saved) => {
    const existing = new Set(saved.map(w => w.id));
    return [...saved, ...incoming.filter(w => !existing.has(w.id))];
  });
}

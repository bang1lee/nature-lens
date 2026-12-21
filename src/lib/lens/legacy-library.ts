import type { Observation } from '../domain';

export type LegacySummary = {
  observations: Pick<Observation, 'id' | 'title' | 'species' | 'scientificName' | 'date'>[];
  collections: number;
};

/** Read the original same-origin library. Never create, upgrade, or copy it. */
export async function readLegacySummary(): Promise<LegacySummary> {
  const result: LegacySummary = { observations: [], collections: 0 };
  const db = await new Promise<IDBDatabase | null>((resolve, reject) => {
    const request = indexedDB.open('nature-lens-v1');
    let missing = false;
    request.onupgradeneeded = () => {
      missing = true;
      request.transaction?.abort();
    };
    request.onerror = () => missing ? resolve(null) : reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
  if (!db) return result;
  try {
    if (!db.objectStoreNames.contains('observations') || !db.objectStoreNames.contains('collections')) {
      throw new Error('기존 기록함의 저장 형식을 확인하지 못했어요.');
    }
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['observations', 'collections'], 'readonly');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
      const count = tx.objectStore('collections').count();
      count.onsuccess = () => { result.collections = count.result; };
      const walk = tx.objectStore('observations').openCursor();
      walk.onsuccess = () => {
        const cursor = walk.result;
        if (!cursor) return;
        const { id, title, species, scientificName, date } = cursor.value as Observation;
        if ([id, title, species, scientificName, date].every((part) => typeof part === 'string')) {
          result.observations.push({ id, title, species, scientificName, date });
        }
        cursor.continue();
      };
    });
    result.observations.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
    return result;
  } finally {
    db.close();
  }
}

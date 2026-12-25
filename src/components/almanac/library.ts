import { openDB, type DBSchema } from 'idb';
import { PHOTO_LIMIT, type Moment } from '@/lib/almanac';
import { preparePhoto } from '@/lib/image';

export type Personal = Moment & { label: string; created: number; local: true; origin?: string };
export type Entry = Moment | Personal;
export function personal(item: Entry): item is Personal {
  return 'local' in item;
}
interface Library extends DBSchema {
  notebook: { key: string; value: Personal };
  images: { key: string; value: string };
  claims: { key: string; value: string };
}
function db() {
  return openDB<Library>('nature-lens-yearbook-v1', 1, {
    upgrade(d) {
      d.createObjectStore('notebook', { keyPath: 'id' });
      d.createObjectStore('images');
      d.createObjectStore('claims');
    },
  });
}
export async function readEntries() {
  const d = await db();
  try {
    return (await d.getAll('notebook')).sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created);
  } finally {
    d.close();
  }
}
export async function saveHere(row: Personal, jpeg: string) {
  const d = await db();
  try {
    const t = d.transaction(['notebook', 'images'], 'readwrite');
    await Promise.all([
      t.objectStore('notebook').add(row),
      t.objectStore('images').add(jpeg, row.id),
      t.done,
    ]);
  } finally {
    d.close();
  }
}
export async function openImage(id: string) {
  const d = await db();
  try {
    const data = await d.get('images', id);
    if (!data) throw Error('사진이 없어요. 내 기록을 다시 열어 주세요.');
    return data;
  } finally {
    d.close();
  }
}
export async function removeHere(id: string) {
  const d = await db();
  try {
    const t = d.transaction(['notebook', 'images', 'claims'], 'readwrite');
    await Promise.all([
      t.objectStore('notebook').delete(id),
      t.objectStore('images').delete(id),
      t.objectStore('claims').delete(IDBKeyRange.bound(id + '/', id + '/\uffff')),
      t.done,
    ]);
  } finally {
    d.close();
  }
}

// Keep the same submission ID across timeouts, reloads and tabs. A withdrawal cannot be retried as a new post.
export async function submission(id: string, group: string, actor: string, make = false) {
  const d = await db();
  try {
    const key = [id, group, actor].join('/');
    const t = d.transaction(['notebook', 'claims'], 'readwrite');
    const store = t.objectStore('claims');
    let value = await store.get(key);
    if (!value && make && (await t.objectStore('notebook').getKey(id))) {
      value = crypto.randomUUID();
      await store.add(value, key);
    }
    await t.done;
    return value;
  } finally {
    d.close();
  }
}

export async function compressed(file: File) {
  const first = await preparePhoto(file);
  const fits = (v: string) => v.length <= (PHOTO_LIMIT * 4) / 3 + 23;
  if (fits(first)) return first;
  const image = new Image();
  image.src = first;
  await image.decode();
  const canvas = document.createElement('canvas');
  const brush = canvas.getContext('2d');
  if (!brush) throw Error('이 브라우저에서는 사진 크기를 줄일 수 없어요.');
  for (const [size, quality] of [
    [1440, 0.78],
    [1200, 0.76],
    [1024, 0.72],
    [840, 0.7],
    [640, 0.66],
  ]) {
    const scale = Math.min(1, size / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    brush.drawImage(image, 0, 0, canvas.width, canvas.height);
    const v = canvas.toDataURL('image/jpeg', quality);
    if (fits(v) && v.startsWith('data:image/jpeg;base64,')) return v;
  }
  throw Error('사진 용량이 커요. 다른 사진을 골라 주세요.');
}

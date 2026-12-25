// Only recompressed JPEGs enter the shared feed. Remove metadata a second time at the boundary.
import { PHOTO_LIMIT } from './almanac';

export function sharedJpeg(data: string): ArrayBuffer | null {
  let binary: string;
  try {
    binary = atob(data.slice(data.indexOf(',') + 1));
  } catch {
    return null;
  }
  if (binary.length > PHOTO_LIMIT || binary.length < 128) return null;
  const raw = new Uint8Array(binary.length);
  for (let i = 0; i < raw.length; i++) raw[i] = binary.charCodeAt(i);
  if (raw[0] !== 255 || raw[1] !== 216) return null;
  const out = new Uint8Array(raw.length);
  let at = 2,
    next = 2,
    frame = false,
    scan = false;
  out.set(raw.subarray(0, 2));
  function include(lo: number, hi: number) {
    out.set(raw.subarray(lo, hi), next);
    next += hi - lo;
  }
  while (at < raw.length) {
    const from = at;
    if (raw[at++] !== 255) return null;
    while (raw[at] === 255) at++;
    const marker = raw[at++];
    if (marker === 217) {
      if (!scan || at !== raw.length) return null;
      include(from, at);
      return out.slice(0, next).buffer;
    }
    const length = raw[at] * 256 + raw[at + 1];
    const end = at + length;
    if (!Number.isFinite(end) || length < 2 || end > raw.length) return null;
    if (marker === 192 || marker === 194) {
      if (frame || length < 11) return null;
      const height = raw[at + 3] * 256 + raw[at + 4],
        width = raw[at + 5] * 256 + raw[at + 6];
      if (!height || !width || height > 1600 || width > 1600) return null;
      frame = true;
    } else if (marker === 218) {
      if (!frame || length < 6) return null;
    } else if ((marker >= 224 && marker <= 239) || marker === 254) {
      at = end;
      continue;
    } else if (![196, 219, 221].includes(marker)) return null;
    include(from, end);
    at = end;
    if (marker === 218) {
      scan = true;
      while (at < raw.length) {
        if (raw[at] !== 255) {
          at++;
          continue;
        }
        const code = raw[at + 1];
        if (code === 0 || (code >= 208 && code <= 215)) {
          at += 2;
          continue;
        }
        break;
      }
      if (at === end) return null;
      include(end, at);
    }
  }
  return null;
}

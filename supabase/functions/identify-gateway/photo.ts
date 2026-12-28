import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

const MAX_BYTES = 4 * 1024 * 1024;
const MAX_PIXELS = 16_000_000;
const LONG_EDGE = 1600;

function fail(): never {
  throw new Error('invalid-image');
}

function decodeBase64(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(',');
  const raw = comma >= 0 ? dataUrl.slice(comma + 1) : '';
  if (!raw) fail();
  const binary = atob(raw);
  if (!binary.length || binary.length > MAX_BYTES) fail();
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function isPng(bytes: Uint8Array): boolean {
  return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
}

/** Read SOF size and EXIF orientation without decoding pixels. */
export function inspectJpeg(bytes: Uint8Array): { width: number; height: number; orientation: number } {
  if (!isJpeg(bytes)) fail();
  let offset = 2;
  let width = 0;
  let height = 0;
  let orientation = 1;
  while (offset + 3 < bytes.length) {
    if (bytes[offset] !== 0xff) fail();
    const marker = bytes[offset + 1];
    if (marker === 0xda || marker === 0xd9) break;
    if (marker === 0x00 || marker === 0xff) {
      offset += 1;
      continue;
    }
    if (marker >= 0xd0 && marker <= 0xd7) {
      offset += 2;
      continue;
    }
    const size = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (size < 2 || offset + 2 + size > bytes.length) fail();
    if (marker === 0xe1) orientation = readExifOrientation(bytes.subarray(offset + 4, offset + 2 + size)) ?? orientation;
    if (marker >= 0xc0 && marker <= 0xc3) {
      height = (bytes[offset + 5] << 8) | bytes[offset + 6];
      width = (bytes[offset + 7] << 8) | bytes[offset + 8];
    }
    offset += 2 + size;
  }
  if (!width || !height || width * height > MAX_PIXELS) fail();
  return { width, height, orientation };
}

function readExifOrientation(app1: Uint8Array): number | null {
  if (app1.length < 14) return null;
  const head = String.fromCharCode(app1[0], app1[1], app1[2], app1[3]);
  if (head !== 'Exif') return null;
  const tiff = 6;
  const le = app1[tiff] === 0x49 && app1[tiff + 1] === 0x49;
  const be = app1[tiff] === 0x4d && app1[tiff + 1] === 0x4d;
  if (!le && !be) return null;
  const view = new DataView(app1.buffer, app1.byteOffset, app1.byteLength);
  const u16 = (at: number) => view.getUint16(at, le);
  const u32 = (at: number) => view.getUint32(at, le);
  if (u16(tiff + 2) !== 0x002a) return null;
  const ifd = tiff + u32(tiff + 4);
  if (ifd + 2 > app1.length) return null;
  const count = u16(ifd);
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > app1.length) break;
    if (u16(entry) === 0x0112) {
      const value = u16(entry + 8);
      return value >= 1 && value <= 8 ? value : 1;
    }
  }
  return null;
}

/** Drop APP0-APP15 and COM so GPS/EXIF never leave the gateway. */
export function stripJpegMetadata(bytes: Uint8Array): Uint8Array {
  if (!isJpeg(bytes)) fail();
  const out: number[] = [0xff, 0xd8];
  let offset = 2;
  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) fail();
    const marker = bytes[offset + 1];
    if (marker === 0xda) {
      for (let i = offset; i < bytes.length; i++) out.push(bytes[i]);
      return Uint8Array.from(out);
    }
    if (marker === 0xd9) {
      out.push(0xff, 0xd9);
      return Uint8Array.from(out);
    }
    if (marker === 0x00 || marker === 0xff) {
      offset += 1;
      continue;
    }
    if (marker >= 0xd0 && marker <= 0xd7) {
      out.push(0xff, marker);
      offset += 2;
      continue;
    }
    if (offset + 3 >= bytes.length) fail();
    const size = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (size < 2 || offset + 2 + size > bytes.length) fail();
    const drop = (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;
    if (!drop) {
      for (let i = offset; i < offset + 2 + size; i++) out.push(bytes[i]);
    }
    offset += 2 + size;
  }
  fail();
}

function flattenRgba(data: Uint8Array, width: number, height: number): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0, p = 0; i < width * height; i++, p += 4) {
    const a = data[p + 3] / 255;
    rgba[p] = Math.round(data[p] * a + 255 * (1 - a));
    rgba[p + 1] = Math.round(data[p + 1] * a + 255 * (1 - a));
    rgba[p + 2] = Math.round(data[p + 2] * a + 255 * (1 - a));
    rgba[p + 3] = 255;
  }
  return rgba;
}

function orient(data: Uint8Array, width: number, height: number, orientation: number) {
  if (orientation === 1) return { data, width, height };
  const swap = orientation >= 5;
  const outW = swap ? height : width;
  const outH = swap ? width : height;
  const out = new Uint8Array(outW * outH * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let dx = x;
      let dy = y;
      if (orientation === 2) dx = width - 1 - x;
      else if (orientation === 3) {
        dx = width - 1 - x;
        dy = height - 1 - y;
      } else if (orientation === 4) dy = height - 1 - y;
      else if (orientation === 5) {
        dx = y;
        dy = x;
      } else if (orientation === 6) {
        dx = height - 1 - y;
        dy = x;
      } else if (orientation === 7) {
        dx = height - 1 - y;
        dy = width - 1 - x;
      } else if (orientation === 8) {
        dx = y;
        dy = width - 1 - x;
      }
      const src = (y * width + x) * 4;
      const dst = (dy * outW + dx) * 4;
      out[dst] = data[src];
      out[dst + 1] = data[src + 1];
      out[dst + 2] = data[src + 2];
      out[dst + 3] = data[src + 3];
    }
  }
  return { data: out, width: outW, height: outH };
}

function resize(data: Uint8Array, width: number, height: number) {
  const scale = Math.min(1, LONG_EDGE / Math.max(width, height));
  if (scale === 1) return { data, width, height };
  const outW = Math.max(1, Math.round(width * scale));
  const outH = Math.max(1, Math.round(height * scale));
  const out = new Uint8Array(outW * outH * 4);
  for (let y = 0; y < outH; y++) {
    const sy = Math.min(height - 1, (y + 0.5) / scale - 0.5);
    const y0 = Math.max(0, Math.floor(sy));
    const y1 = Math.min(height - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < outW; x++) {
      const sx = Math.min(width - 1, (x + 0.5) / scale - 0.5);
      const x0 = Math.max(0, Math.floor(sx));
      const x1 = Math.min(width - 1, x0 + 1);
      const fx = sx - x0;
      const dst = (y * outW + x) * 4;
      for (let c = 0; c < 4; c++) {
        const p00 = data[(y0 * width + x0) * 4 + c];
        const p10 = data[(y0 * width + x1) * 4 + c];
        const p01 = data[(y1 * width + x0) * 4 + c];
        const p11 = data[(y1 * width + x1) * 4 + c];
        out[dst + c] = Math.round(p00 * (1 - fx) * (1 - fy) + p10 * fx * (1 - fy) + p01 * (1 - fx) * fy + p11 * fx * fy);
      }
    }
  }
  return { data: out, width: outW, height: outH };
}

function encodeJpeg(data: Uint8Array, width: number, height: number): Uint8Array {
  return jpeg.encode({ data, width, height }, 85).data;
}

function decodeJpeg(bytes: Uint8Array) {
  const decoded = jpeg.decode(bytes, { maxMemoryUsageInMB: 64, maxResolutionInMP: 16, formatAsRGBA: true });
  if (!decoded.width || !decoded.height || decoded.width * decoded.height > MAX_PIXELS) fail();
  return decoded;
}

function decodePng(bytes: Uint8Array) {
  const png = PNG.sync.read(bytes as unknown as Buffer);
  if (!png.width || !png.height || png.width * png.height > MAX_PIXELS) fail();
  return { width: png.width, height: png.height, data: new Uint8Array(png.data) };
}

/**
 * Validate, strip metadata, apply orientation, shrink the long edge to 1600,
 * flatten on white, and re-encode JPEG. Cheap path: already-upright JPEG that
 * only needs metadata removed, which keeps Edge CPU under the 2s budget.
 */
export async function sanitizePhoto(dataUrl: string): Promise<Uint8Array> {
  const bytes = decodeBase64(dataUrl);
  if (isJpeg(bytes)) {
    const info = inspectJpeg(bytes);
    const longEdge = Math.max(info.width, info.height);
    if (info.orientation === 1 && longEdge <= LONG_EDGE) return stripJpegMetadata(bytes);
    const decoded = decodeJpeg(bytes);
    const rotated = orient(flattenRgba(decoded.data, decoded.width, decoded.height), decoded.width, decoded.height, info.orientation);
    const sized = resize(rotated.data, rotated.width, rotated.height);
    return encodeJpeg(sized.data, sized.width, sized.height);
  }
  if (isPng(bytes)) {
    const decoded = decodePng(bytes);
    const flat = flattenRgba(decoded.data, decoded.width, decoded.height);
    const sized = resize(flat, decoded.width, decoded.height);
    return encodeJpeg(sized.data, sized.width, sized.height);
  }
  fail();
}

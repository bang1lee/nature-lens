declare module 'jpeg-js' {
  export function decode(
    data: Uint8Array,
    opts?: { maxMemoryUsageInMB?: number; maxResolutionInMP?: number; formatAsRGBA?: boolean },
  ): { width: number; height: number; data: Uint8Array };
  export function encode(
    img: { data: Uint8Array; width: number; height: number },
    quality?: number,
  ): { data: Uint8Array };
}

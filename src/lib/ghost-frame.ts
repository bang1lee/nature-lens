/** Size of the still taken from a live camera frame, capped on the long side. */
export const GHOST_MAX_SIDE = 2048;
export const GHOST_DEFAULT_OPACITY = 0.4;

export function stillSize(width: number, height: number, maxSide = GHOST_MAX_SIDE): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) throw new Error('카메라 화면 크기를 읽지 못했어요.');
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** Overlay opacity from the slider (0-100), kept where the live view stays visible. */
export function ghostOpacity(percent: number): number {
  if (!Number.isFinite(percent)) return GHOST_DEFAULT_OPACITY;
  return Math.min(0.8, Math.max(0, percent / 100));
}

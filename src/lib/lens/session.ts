'use client';

import type { GuestSession } from './contract';

const GUEST_STORAGE_KEY = 'nature-lens:v2-guest-session';
const INTRO_SEEN_KEY = 'nature-lens:v2-intro-seen';

export type ActiveLensSession =
  | {
      mode: 'guest-name';
      ownerId: string;
      displayName: string;
      token: string;
      claimCode?: string;
    }
  | {
      mode: 'supabase';
      ownerId: string;
      displayName: string;
      token: string;
    };

export function createClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function loadSavedGuestSession(): GuestSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GuestSession>;
    if (
      parsed?.mode === 'guest-name' &&
      typeof parsed.ownerId === 'string' &&
      typeof parsed.displayName === 'string' &&
      typeof parsed.token === 'string' &&
      parsed.token.startsWith('lens-guest.')
    ) {
      return {
        mode: 'guest-name',
        ownerId: parsed.ownerId,
        displayName: parsed.displayName,
        token: parsed.token,
        ...(typeof parsed.claimCode === 'string' ? { claimCode: parsed.claimCode } : {}),
        issuedAt: typeof parsed.issuedAt === 'string' ? parsed.issuedAt : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveGuestSession(session: GuestSession): void {
  if (typeof window === 'undefined') return;
  try {
    // Do not persist one-time claimCode in localStorage so XSS cannot hijack token reissue.
    const { claimCode: _discard, ...persistable } = session;
    window.localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(persistable));
  } catch {
    // Private browsing or quota full: keep session active in memory.
  }
}

export function clearSavedGuestSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(GUEST_STORAGE_KEY);
  } catch {
    // Ignore storage error.
  }
}

export function hasSeenLensIntro(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(INTRO_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markLensIntroSeen(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(INTRO_SEEN_KEY, '1');
  } catch {
    // Ignore storage error.
  }
}

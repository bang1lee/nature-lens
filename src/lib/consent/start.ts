/**
 * One consent at first use (Banglee, 2026-12-26): the person agrees once, then
 * identification and sharing stay on. No per-photo prompts, no public/private
 * toggles. The record is kept so a later guardian or withdrawal flow can read it.
 *
 * This still satisfies `consent-before-transmit@1`: nothing is sent until the
 * person has tapped start once, and withdrawing removes the record.
 */
import type { PhotoTransmissionConsent } from './transmission';

export const START_CONSENT_KEY = 'nature-lens:start-consent';
export const START_CONSENT_VERSION = '2026-12-26';

/** 'self' = 만 14세 이상 본인, 'guardian' = 보호자와 함께 (PIPA: under-14 needs a guardian). */
export type StartConsentWho = 'self' | 'guardian';
export type StartConsent = { version: string; at: string; who: StartConsentWho };

type KeyValue = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The saved consent, or null if none, unreadable, or from an older version. */
export function readStartConsent(store: KeyValue | null | undefined): StartConsent | null {
  try {
    const raw = store?.getItem(START_CONSENT_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<StartConsent>;
    if (v.version !== START_CONSENT_VERSION || typeof v.at !== 'string' || (v.who !== 'self' && v.who !== 'guardian')) return null;
    return { version: v.version, at: v.at, who: v.who };
  } catch {
    return null;
  }
}

export function saveStartConsent(store: KeyValue | null | undefined, who: StartConsentWho, at = new Date().toISOString()): StartConsent {
  const record: StartConsent = { version: START_CONSENT_VERSION, at, who };
  try { store?.setItem(START_CONSENT_KEY, JSON.stringify(record)); } catch { /* private mode: consent lasts this session */ }
  return record;
}

export function withdrawStartConsent(store: KeyValue | null | undefined) {
  try { store?.removeItem(START_CONSENT_KEY); } catch { /* nothing saved */ }
}

/** The per-photo consent the identification call asserts, derived from the one start consent. */
export function transmissionFromStart(record: StartConsent | null): PhotoTransmissionConsent {
  return { transmission: Boolean(record), noPeople: Boolean(record) };
}

export function browserStore(): KeyValue | null {
  try { return typeof window === 'undefined' ? null : window.localStorage; } catch { return null; }
}

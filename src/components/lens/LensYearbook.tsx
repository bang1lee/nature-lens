'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';

// The yearbook ships as its own chunk, so Lens's first screen stays light.
const Almanac = dynamic(() => import('../almanac/Almanac'), {
  ssr: false,
  loading: () => (
    <p role="status" className="nl2-guide-loading">
      한 해 도감을 여는 중…
    </p>
  ),
});

/** True when this address serves the yearbook API (the shared Lens Worker). */
export async function probeYearbookGroups(fetcher: typeof fetch = fetch, timeoutMs = 3000): Promise<boolean> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const res = await fetcher('/api/book/health', { cache: 'no-store', credentials: 'same-origin', signal: abort.signal });
    if (!res.ok) return false;
    const body = (await res.json()) as { ok?: unknown };
    return body?.ok === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 한 해 도감 inside Lens. Personal records live in this browser and work
 * offline. Groups and shared editions open where the same address serves the
 * yearbook API (Lens Worker with the shared store); elsewhere (GitHub Pages)
 * they stay closed and nothing is sent.
 */
export default function LensYearbook({ onExit }: { onExit: () => void }) {
  const forced = process.env.NEXT_PUBLIC_YEARBOOK_GROUPS;
  const [groups, setGroups] = useState<boolean | null>(forced === '1' ? true : forced === '0' ? false : null);
  useEffect(() => {
    if (groups !== null) return;
    let live = true;
    void probeYearbookGroups().then((ok) => { if (live) setGroups(ok); });
    return () => { live = false; };
  }, [groups]);
  if (groups === null) {
    return (
      <p role="status" className="nl2-guide-loading">
        한 해 도감을 여는 중…
      </p>
    );
  }
  return <Almanac onExit={onExit} groupsAvailable={groups} />;
}

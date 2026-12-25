'use client';

import dynamic from 'next/dynamic';

// The yearbook ships as its own chunk, so Lens's first screen stays light.
const Almanac = dynamic(() => import('../almanac/Almanac'), {
  ssr: false,
  loading: () => (
    <p role="status" className="nl2-guide-loading">
      한 해 도감을 여는 중…
    </p>
  ),
});

/**
 * 한 해 도감 inside Lens. Personal records live in this browser (IndexedDB)
 * and work offline. Groups and shared editions need the yearbook server on
 * the same address; until that is decided (plan Y6) they stay closed here.
 */
export default function LensYearbook({ onExit }: { onExit: () => void }) {
  const groupsAvailable = process.env.NEXT_PUBLIC_YEARBOOK_GROUPS === '1';
  return <Almanac onExit={onExit} groupsAvailable={groupsAvailable} />;
}

'use client';

import { useSyncExternalStore } from 'react';
import { PHONE_BELOW } from '@/lib/photo/phone-grid';

/**
 * Whether the page is below the `strip` breakpoint (globals.css), for a layout
 * that has to be a different tree rather than different CSS: hiding a gated
 * section with display:none would leave its lazy images unfetched, and the
 * AssetGate waiting on them until its cap.
 *
 * The window's width, never a container's: the page's padding makes a container
 * 48px narrower, which on an 820px tablet put the photos in their phone layout
 * beside films and posts in their wide one.
 *
 * `null` on the server and through hydration, as useVisitSeed is, so the
 * prerendered HTML is one fixed layout and the swap happens behind the gate.
 */
const QUERY = `(max-width: ${PHONE_BELOW - 0.02}px)`;

function subscribe(onChange: () => void) {
  const list = window.matchMedia(QUERY);
  list.addEventListener('change', onChange);
  return () => list.removeEventListener('change', onChange);
}

export function useNarrow(): boolean | null {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => null,
  );
}

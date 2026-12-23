'use client';

import { useSyncExternalStore } from 'react';

/**
 * Whether the page is below the `strip` breakpoint (globals.css), for a home
 * section whose phone layout has to be a different tree rather than different
 * CSS: hiding a gated section with display:none would leave its lazy images
 * unfetched, and the AssetGate waiting on them until its cap.
 *
 * `null` on the server and through hydration, as useVisitSeed is, so the
 * prerendered HTML is one fixed layout and the swap happens behind the gate.
 */
const QUERY = '(max-width: 799.98px)';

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

'use client';

import { useSyncExternalStore } from 'react';

/**
 * How many clips the film strip has columns for at this window width: the lead,
 * and two more per column. The widths are the ones ClipFeature's grid changes at.
 *
 * CSS alone could hide the rest, and does until this is known. But a hidden
 * poster is still fetched once it is eager, and the AssetGate — the photos'
 * too — would wait on pictures nobody is shown.
 *
 * `null` on the server and through hydration, like useNarrow.
 */
const TWO_COLUMNS = '(min-width: 950px)';
const THREE_COLUMNS = '(min-width: 1200px)';

function subscribe(onChange: () => void) {
  const lists = [TWO_COLUMNS, THREE_COLUMNS].map((query) => window.matchMedia(query));
  lists.forEach((list) => list.addEventListener('change', onChange));
  return () => lists.forEach((list) => list.removeEventListener('change', onChange));
}

function room(): number {
  if (window.matchMedia(THREE_COLUMNS).matches) return 7;
  return window.matchMedia(TWO_COLUMNS).matches ? 5 : 3;
}

export function useStripRoom(): number | null {
  return useSyncExternalStore(subscribe, room, () => null);
}

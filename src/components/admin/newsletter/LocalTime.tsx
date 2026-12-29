'use client';

import { useSyncExternalStore } from 'react';

const FORMATS = {
  full: { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' },
  /** The day alone, for lists where the hour is noise (a subscriber's join date). */
  day: { day: 'numeric', month: 'short', year: 'numeric' },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

const subscribe = () => () => {};

/**
 * False on the server and through hydration, true in the render straight after.
 * The server runs in UTC and cannot know the admin's zone, so its text is
 * labelled UTC; the browser's own zone replaces it once hydrated. This has to be
 * a real second render: `suppressHydrationWarning` alone, which this used to
 * rely on, only silences the mismatch — React keeps the server's text, so every
 * time on the newsletter pages read as UTC while looking local.
 */
function useInBrowser(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

function formatter(format: keyof typeof FORMATS, inBrowser: boolean): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(
    undefined,
    inBrowser
      ? FORMATS[format]
      : { ...FORMATS[format], timeZone: 'UTC', ...(format === 'full' ? { timeZoneName: 'short' } : {}) },
  );
}

/** A date in the admin's own timezone. */
export function LocalTime({ value, format = 'full' }: { value: string; format?: keyof typeof FORMATS }) {
  const inBrowser = useInBrowser();
  // suppressHydrationWarning still earns its place: the hydrating pass formats in
  // the browser's locale, which need not be the server's, and React would
  // otherwise throw the tree away over "Dec 29" against "29 Dec". The pass after
  // it is what swaps in the local zone.
  return (
    <time dateTime={value} suppressHydrationWarning>
      {formatter(format, inBrowser).format(new Date(value))}
    </time>
  );
}

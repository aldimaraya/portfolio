import type { PhotoLayout } from './content';

/**
 * The editor's photo tray: every photo uploaded into a post, used or not, in
 * the order they were uploaded. Deliberately unsorted beyond that — the tray
 * once grouped by day, place and a fixed set of travel categories, which suited
 * a trip and nothing else the journal is for.
 */

export interface TrayPhoto {
  id: string;
  imageUrl: string;
  /** The tray's small copy; null on rows from before thumbnails, which use imageUrl. */
  thumbUrl: string | null;
  width: number;
  height: number;
  /** Wall-clock capture time in UTC fields — see wallClockAsUtc. */
  takenAt: Date | null;
  /** Perceptual hash — see lib/photo/fingerprint.ts. Null until backfilled. */
  fingerprint: string | null;
}

/**
 * A camera records local time with no zone, and exifr hands it back as a Date in
 * the browser's zone. The meaningful reading is the wall clock — a photo taken
 * at 11pm in Seoul was taken that day wherever the upload happens — so it is
 * stored with the same numbers in UTC and read back with UTC getters, which
 * makes the day the same on the server, in any browser, in any zone.
 */
export function wallClockAsUtc(local: Date): Date {
  return new Date(
    Date.UTC(
      local.getFullYear(),
      local.getMonth(),
      local.getDate(),
      local.getHours(),
      local.getMinutes(),
      local.getSeconds(),
    ),
  );
}

/** The layout a set of photos starts in: alone, a row while they fit one, else a grid. */
export function autoLayout(count: number): PhotoLayout {
  if (count <= 1) return 'stacked';
  if (count <= 3) return 'row';
  return 'grid';
}

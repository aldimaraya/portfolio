/**
 * The home page's photo grid on a phone: two rows, each either a pair of
 * portraits cropped to one shape or a single landscape across the whole row.
 *
 * A pair has to be portraits. Two landscapes side by side at a phone's width are
 * 160px wide each, and two frames of different shapes in one row cannot both be
 * shown whole at one height — which is the uneven strip this grid replaced. A
 * landscape alone gets the full width and keeps its own shape.
 *
 * Whether a landscape appears is the deal's first photo: a landscape there leads
 * a row, so a visitor sees one about as often as the library holds them (nearly
 * half of it today). At most one — two landscape rows would leave the grid
 * without a portrait, and the library is portrait as often as not. Which row it
 * takes is the second photo's shape, so it is not always on top.
 *
 * Pure: the caller shuffles, this only arranges.
 */

/**
 * Below this width — the `strip` breakpoint in globals.css — the home strip and
 * the photos wall stop packing justified rows and use these grids instead.
 */
export const PHONE_BELOW = 800;

/** A paired portrait's crop: the library's portraits are 3:4 and 2:3, and this loses little of either. */
export const PHONE_PORTRAIT_CROP = 4 / 5;

export interface GridPhoto {
  id: string;
  width: number;
  height: number;
}

export type GridRow<T> = { kind: 'pair'; photos: [T, T] } | { kind: 'wide'; photo: T };

/** Square-ish frames count as portraits: they crop to 4:5 without losing much. */
const LANDSCAPE_ABOVE = 1.05;

export function isLandscape(photo: GridPhoto): boolean {
  return photo.height > 0 && photo.width / photo.height > LANDSCAPE_ABOVE;
}

export function phoneGrid<T extends GridPhoto>(shuffled: T[]): GridRow<T>[] {
  const portraits = shuffled.filter((photo) => !isLandscape(photo));
  const pairs: GridRow<T>[] = [];
  for (let i = 0; i + 1 < portraits.length && pairs.length < 2; i += 2) {
    pairs.push({ kind: 'pair', photos: [portraits[i], portraits[i + 1]] });
  }

  const [first, second] = shuffled;
  if (!first || !isLandscape(first)) {
    // Too few portraits for two pairs: show landscapes alone rather than an
    // empty grid, which a small or landscape-heavy library would otherwise get.
    const wide = shuffled
      .filter(isLandscape)
      .slice(0, 2 - pairs.length)
      .map((photo): GridRow<T> => ({ kind: 'wide', photo }));
    return [...pairs, ...wide];
  }

  const wide: GridRow<T> = { kind: 'wide', photo: first };
  const pair = pairs[0];
  if (!pair) return [wide];
  return second && isLandscape(second) ? [wide, pair] : [pair, wide];
}

/**
 * The whole wall in phone rows, keeping its colour order as nearly as rows of
 * pairs allow. A landscape takes the next row as soon as it comes up; a portrait
 * waits for the next portrait to pair with, so the only reordering is a portrait
 * slipping past the landscapes between it and its partner — a place or two, and
 * the wall's order is a colour gradient, so its neighbours there are near it in
 * colour too. A portrait left over at the end sits alone in its half of a row.
 *
 * Unlike phoneGrid, which deals a glance from a shuffle, nothing is dropped.
 * Returned as cells in display order, for a two-column grid in which a wide cell
 * spans both columns.
 */
export function phoneWallCells<T extends GridPhoto>(photos: T[]): { photo: T; wide: boolean }[] {
  const cells: { photo: T; wide: boolean }[] = [];
  let waiting: T | null = null;
  for (const photo of photos) {
    if (isLandscape(photo)) {
      cells.push({ photo, wide: true });
    } else if (waiting) {
      cells.push({ photo: waiting, wide: false }, { photo, wide: false });
      waiting = null;
    } else {
      waiting = photo;
    }
  }
  if (waiting) cells.push({ photo: waiting, wide: false });
  return cells;
}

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

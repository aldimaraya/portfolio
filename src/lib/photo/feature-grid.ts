/**
 * The home page's photos on a wide screen: one landscape at size, with smaller
 * portraits stacked beside it, both sides starting and ending on the same line.
 *
 * The lead is always a landscape. A portrait at that width would run some 840px
 * tall, and the library is close enough to half landscape that there is always
 * one to deal.
 *
 * Pure, like phone-grid.ts: the caller shuffles and measures, this arranges.
 */

import { isLandscape, type GridPhoto } from './phone-grid';

/** The small cards' crop, as on a phone: the portraits are 3:4 and 2:3, and this loses little of either. */
export const FEATURE_SIDE_CROP = 4 / 5;

/** The lead keeps its own shape between these, so a panorama or a near-square cannot throw the row's height. */
const LEAD_RATIO_MIN = 5 / 4;
const LEAD_RATIO_MAX = 8 / 5;

/** Below this content width a 2×2 block's cards are too narrow for their captions, so one column of two stands in. */
const TWO_COLUMNS_FROM = 1000;

/** Rows in the block beside the lead, at every width — unless there is only one photo to put there. */
const ROWS = 2;

export interface FeatureOptions {
  /** Space between any two cards. */
  gap: number;
  /** Horizontal space a card adds around its image: padding and border, both sides. */
  chromeX: number;
  /** Vertical space it adds: padding, border and the two caption lines. */
  chromeY: number;
}

export interface FeatureGrid<T> {
  lead: T;
  /** The crop the lead is drawn at — its own shape, within bounds. */
  leadRatio: number;
  /** Card width, chrome included. */
  leadWidth: number;
  sides: T[];
  /** Columns in the block beside the lead; 0 when there is no block. */
  columns: number;
}

/**
 * The lead's card width at which it stands exactly as tall as the block beside
 * it. Both heights are linear in their widths, and the widths share the
 * container, so this is one equation solved for the lead:
 *
 *   (x − cx)/r + cy  =  rows·((w − cx)/s + cy) + gap,   w = (W − x − k·gap)/k
 */
export function leadWidthFor(
  width: number,
  ratio: number,
  columns: number,
  { gap, chromeX, chromeY }: FeatureOptions,
  rows = ROWS,
): number {
  const side = FEATURE_SIDE_CROP;
  const perSideWidth = rows / (side * columns);
  const target =
    perSideWidth * (width - columns * gap) -
    (rows * chromeX) / side +
    chromeX / ratio +
    (rows - 1) * (chromeY + gap);
  return target / (1 / ratio + perSideWidth);
}

/** Deals the grid from a shuffled list, or null when there is nothing to show. */
export function featureGrid<T extends GridPhoto>(
  shuffled: T[],
  width: number,
  options: FeatureOptions,
): FeatureGrid<T> | null {
  const lead = shuffled.find(isLandscape) ?? shuffled[0];
  if (!lead) return null;

  const natural = lead.height > 0 ? lead.width / lead.height : LEAD_RATIO_MIN;
  const leadRatio = Math.min(LEAD_RATIO_MAX, Math.max(LEAD_RATIO_MIN, natural));

  // Portraits first, which the crop suits; landscapes only make up the number in
  // a library too short of them.
  const rest = shuffled.filter((photo) => photo !== lead);
  const pool = [...rest.filter((p) => !isLandscape(p)), ...rest.filter(isLandscape)];
  const rows = Math.min(ROWS, pool.length);
  const columns = rows === 0 ? 0 : width >= TWO_COLUMNS_FROM && pool.length >= 2 * ROWS ? 2 : 1;

  return {
    lead,
    leadRatio,
    leadWidth: columns === 0 ? width : leadWidthFor(width, leadRatio, columns, options, rows),
    sides: pool.slice(0, columns * rows),
    columns,
  };
}

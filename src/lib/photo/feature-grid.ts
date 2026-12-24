/**
 * The home page's photos on a wide screen: one landscape at size, with two rows
 * of smaller ones beside it, both sides starting and ending on the same line.
 *
 * What keeps the section short is the number of columns in that block: every
 * column added takes width from the lead, and so height from the whole. The
 * small cards are landscapes without captions for the same reason — two rows of
 * captioned portraits cannot be this short and still be worth looking at.
 *
 * Pure, like phone-grid.ts: the caller shuffles and measures, this arranges.
 */

import { isLandscape, type GridPhoto } from './phone-grid';

/** The small cards' crop. */
export const FEATURE_SIDE_CROP = 3 / 2;

/** The lead keeps its own shape between these, so a panorama or a near-square cannot throw the row's height. */
const LEAD_RATIO_MIN = 5 / 4;
const LEAD_RATIO_MAX = 8 / 5;

/** Rows in the block beside the lead. */
const ROWS = 2;
const MAX_COLUMNS = 3;

/** Card height the lead aims for: the column count that lands nearest is used. */
const TARGET_HEIGHT = 365;

/** A lead with nothing to stand beside it would otherwise fill the page. */
const ALONE_WIDTH = 520;

export interface FeatureOptions {
  /** Space between any two cards. */
  gap: number;
  /** Horizontal space a card adds around its image: padding and border, both sides. */
  chromeX: number;
  /** Vertical space the lead adds: padding, border and the two caption lines. */
  leadChromeY: number;
  /** The same for a small card, which has no caption. */
  sideChromeY: number;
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
 *   (x − cx)/r + cl  =  2·((w − cx)/s + cs) + gap,   w = (W − x − k·gap)/k
 */
export function leadWidthFor(
  width: number,
  ratio: number,
  columns: number,
  { gap, chromeX, leadChromeY, sideChromeY }: FeatureOptions,
): number {
  const perSideWidth = ROWS / (FEATURE_SIDE_CROP * columns);
  const target =
    perSideWidth * (width - columns * gap) -
    (ROWS * chromeX) / FEATURE_SIDE_CROP +
    chromeX / ratio +
    ROWS * sideChromeY +
    (ROWS - 1) * gap -
    leadChromeY;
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

  // Landscapes first, which the crop suits; portraits only make up the number in
  // a library too short of them.
  const rest = shuffled.filter((photo) => photo !== lead);
  const pool = [...rest.filter(isLandscape), ...rest.filter((p) => !isLandscape(p))];

  const most = Math.min(MAX_COLUMNS, Math.floor(pool.length / ROWS));
  if (most === 0) {
    return { lead, leadRatio, leadWidth: Math.min(width, ALONE_WIDTH), sides: [], columns: 0 };
  }

  const miss = (columns: number) => {
    const card = leadWidthFor(width, leadRatio, columns, options);
    return Math.abs((card - options.chromeX) / leadRatio + options.leadChromeY - TARGET_HEIGHT);
  };
  let columns = 1;
  while (columns < most && miss(columns + 1) < miss(columns)) columns += 1;

  return {
    lead,
    leadRatio,
    leadWidth: leadWidthFor(width, leadRatio, columns, options),
    sides: pool.slice(0, columns * ROWS),
    columns,
  };
}

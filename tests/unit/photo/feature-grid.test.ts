import { describe, expect, it } from 'vitest';
import {
  FEATURE_SIDE_CROP,
  featureGrid,
  leadWidthFor,
  type FeatureOptions,
} from '@/lib/photo/feature-grid';
import type { GridPhoto } from '@/lib/photo/phone-grid';

const P = (id: string): GridPhoto => ({ id, width: 3, height: 4 });
const L = (id: string, width = 4, height = 3): GridPhoto => ({ id, width, height });
const OPTIONS: FeatureOptions = { gap: 20, chromeX: 22, leadChromeY: 67, sideChromeY: 26 };
const REST = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => L(id));

const ids = (photos: GridPhoto[] = []) => photos.map((photo) => photo.id);

describe('leadWidthFor', () => {
  it.each([
    [1252, 4 / 3, 3],
    [1252, 8 / 5, 3],
    [1010, 4 / 3, 2],
    [752, 3 / 2, 1],
  ])('ends the lead and the block on one line at %ipx, ratio %f', (width, ratio, columns) => {
    const { gap, chromeX, leadChromeY, sideChromeY } = OPTIONS;
    const lead = leadWidthFor(width, ratio, columns, OPTIONS);
    const side = (width - lead - columns * gap) / columns;
    const leadHeight = (lead - chromeX) / ratio + leadChromeY;
    const blockHeight = 2 * ((side - chromeX) / FEATURE_SIDE_CROP + sideChromeY) + gap;
    expect(leadHeight).toBeCloseTo(blockHeight, 6);
    expect(lead).toBeGreaterThan(side * 1.5);
  });
});

describe('featureGrid', () => {
  it.each([
    [1252, 3],
    [952, 2],
    [752, 1],
  ])('adds columns with width, so %ipx stays about as tall as the rest', (width, columns) => {
    const grid = featureGrid([L('x'), ...REST], width, OPTIONS)!;
    expect(grid.columns).toBe(columns);
    expect(grid.sides).toHaveLength(columns * 2);
    const height = (grid.leadWidth - OPTIONS.chromeX) / grid.leadRatio + OPTIONS.leadChromeY;
    expect(height).toBeGreaterThan(320);
    expect(height).toBeLessThan(410);
  });

  it('leads with the first landscape, and fills up with portraits only when it must', () => {
    const grid = featureGrid([P('a'), L('x'), P('b'), L('y'), L('z')], 1252, OPTIONS);
    expect(grid?.lead.id).toBe('x');
    expect(ids(grid?.sides)).toEqual(['y', 'z', 'a', 'b']);
  });

  it('leads with a cropped portrait when there is no landscape', () => {
    const grid = featureGrid([P('a'), P('b'), P('c')], 1252, OPTIONS);
    expect(grid?.lead.id).toBe('a');
    expect(grid?.leadRatio).toBe(5 / 4);
  });

  it('holds a panorama to a bounded shape', () => {
    expect(featureGrid([L('p', 40, 10)], 1252, OPTIONS)?.leadRatio).toBe(8 / 5);
  });

  it('stands a lead alone at a bounded width, and gives an empty library nothing', () => {
    expect(featureGrid([L('x')], 1252, OPTIONS)).toMatchObject({ leadWidth: 520, columns: 0 });
    expect(featureGrid([], 1252, OPTIONS)).toBeNull();
  });
});

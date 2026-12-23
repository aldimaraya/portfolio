import { describe, expect, it } from 'vitest';
import {
  FEATURE_SIDE_CROP,
  featureGrid,
  leadWidthFor,
  type FeatureOptions,
} from '@/lib/photo/feature-grid';
import type { GridPhoto } from '@/lib/photo/phone-grid';

const P = (id: string): GridPhoto => ({ id, width: 3, height: 4 });
const L = (id: string): GridPhoto => ({ id, width: 4, height: 3 });
const OPTIONS: FeatureOptions = { gap: 20, chromeX: 22, chromeY: 67 };

const ids = (photos: GridPhoto[] = []) => photos.map((photo) => photo.id);

describe('leadWidthFor', () => {
  it.each([
    [1252, 4 / 3, 2],
    [1252, 3 / 2, 2],
    [1010, 4 / 3, 2],
    [752, 4 / 3, 1],
    [900, 3 / 2, 1],
  ])('ends the lead and the block on one line at %ipx, ratio %f', (width, ratio, columns) => {
    const { gap, chromeX, chromeY } = OPTIONS;
    const lead = leadWidthFor(width, ratio, columns, OPTIONS);
    const side = (width - lead - columns * gap) / columns;
    const leadHeight = (lead - chromeX) / ratio + chromeY;
    const blockHeight = 2 * ((side - chromeX) / FEATURE_SIDE_CROP + chromeY) + gap;
    expect(leadHeight).toBeCloseTo(blockHeight, 6);
    expect(lead).toBeGreaterThan(side * 2);
    expect(side).toBeGreaterThan(120);
  });
});

describe('featureGrid', () => {
  it('leads with the first landscape and fills the block with portraits', () => {
    const grid = featureGrid([P('a'), L('x'), L('y'), P('b'), P('c'), P('d'), P('e')], 1252, OPTIONS);
    expect(grid?.lead.id).toBe('x');
    expect(ids(grid?.sides)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('drops to one column of two where four would be too narrow', () => {
    const grid = featureGrid([L('x'), P('a'), P('b'), P('c'), P('d')], 800, OPTIONS);
    expect(grid?.columns).toBe(1);
    expect(ids(grid?.sides)).toEqual(['a', 'b']);
  });

  it('makes up the number with landscapes when portraits run short', () => {
    const grid = featureGrid([L('x'), L('y'), P('a'), L('z'), L('w')], 1252, OPTIONS);
    expect(ids(grid?.sides)).toEqual(['a', 'y', 'z', 'w']);
  });

  it('leads with a cropped portrait when there is no landscape', () => {
    const grid = featureGrid([P('a'), P('b'), P('c')], 1252, OPTIONS);
    expect(grid?.lead.id).toBe('a');
    expect(grid?.leadRatio).toBe(5 / 4);
  });

  it('holds a panorama to a bounded shape', () => {
    const pano = { id: 'p', width: 40, height: 10 };
    expect(featureGrid([pano], 1252, OPTIONS)?.leadRatio).toBe(8 / 5);
  });

  it('stands two photos side by side at one height', () => {
    const grid = featureGrid([L('x'), P('a')], 1252, OPTIONS);
    expect(ids(grid?.sides)).toEqual(['a']);
    const { gap, chromeX } = OPTIONS;
    const lead = grid!.leadWidth;
    const side = 1252 - lead - gap;
    expect((lead - chromeX) / grid!.leadRatio).toBeCloseTo((side - chromeX) / FEATURE_SIDE_CROP, 6);
  });

  it('gives a lone photo the row, and an empty library nothing', () => {
    expect(featureGrid([L('x')], 1252, OPTIONS)).toMatchObject({ leadWidth: 1252, sides: [], columns: 0 });
    expect(featureGrid([], 1252, OPTIONS)).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { isLandscape, phoneGrid, phoneWallCells, type GridPhoto } from '@/lib/photo/phone-grid';

const P = (id: string): GridPhoto => ({ id, width: 3, height: 4 });
const L = (id: string): GridPhoto => ({ id, width: 4, height: 3 });

/** The rows as a compact picture: ids, a pair joined by "+". */
function shape(rows: ReturnType<typeof phoneGrid>): string[] {
  return rows.map((row) =>
    row.kind === 'pair' ? row.photos.map((p) => p.id).join('+') : row.photo.id,
  );
}

describe('isLandscape', () => {
  it('counts square and near-square frames as portrait', () => {
    expect(isLandscape({ id: 's', width: 100, height: 100 })).toBe(false);
    expect(isLandscape({ id: 's', width: 104, height: 100 })).toBe(false);
    expect(isLandscape({ id: 'l', width: 4, height: 3 })).toBe(true);
  });

  it('does not divide by a missing height', () => {
    expect(isLandscape({ id: 'x', width: 100, height: 0 })).toBe(false);
  });
});

describe('phoneGrid', () => {
  it('is two portrait pairs when the deal opens on a portrait', () => {
    expect(shape(phoneGrid([P('a'), L('x'), P('b'), P('c'), P('d'), P('e')]))).toEqual([
      'a+b',
      'c+d',
    ]);
  });

  it('gives an opening landscape a row of its own, below a pair by default', () => {
    expect(shape(phoneGrid([L('x'), P('a'), P('b'), P('c')]))).toEqual(['a+b', 'x']);
  });

  it('puts the landscape on top when the second photo is a landscape too', () => {
    expect(shape(phoneGrid([L('x'), L('y'), P('a'), P('b')]))).toEqual(['x', 'a+b']);
  });

  it('never shows more than one landscape when there are portraits to pair', () => {
    const rows = phoneGrid([L('x'), L('y'), L('z'), P('a'), P('b'), P('c'), P('d')]);
    expect(rows.filter((row) => row.kind === 'wide')).toHaveLength(1);
    expect(rows).toHaveLength(2);
  });

  it('falls back to landscapes rather than an empty grid', () => {
    expect(shape(phoneGrid([P('a'), L('x'), L('y'), L('z')]))).toEqual(['x', 'y']);
    expect(shape(phoneGrid([L('x'), L('y')]))).toEqual(['x']);
    expect(shape(phoneGrid([P('a'), P('b'), L('x')]))).toEqual(['a+b', 'x']);
  });

  it('returns nothing for no photos', () => {
    expect(phoneGrid([])).toEqual([]);
  });
});

describe('phoneWallCells', () => {
  const ids = (cells: ReturnType<typeof phoneWallCells>) =>
    cells.map(({ photo, wide }) => (wide ? `[${photo.id}]` : photo.id));

  it('keeps order when portraits already come in pairs', () => {
    expect(ids(phoneWallCells([P('a'), P('b'), L('x'), P('c'), P('d')]))).toEqual([
      'a',
      'b',
      '[x]',
      'c',
      'd',
    ]);
  });

  it('lets a landscape go ahead of a portrait still waiting for its pair', () => {
    expect(ids(phoneWallCells([P('a'), L('x'), L('y'), P('b')]))).toEqual(['[x]', '[y]', 'a', 'b']);
  });

  it('keeps every photo, ending on a lone portrait if there is one', () => {
    const photos = [P('a'), L('x'), P('b'), P('c')];
    const cells = phoneWallCells(photos);
    expect(cells).toHaveLength(photos.length);
    expect(ids(cells)).toEqual(['[x]', 'a', 'b', 'c']);
  });

  it('returns nothing for no photos', () => {
    expect(phoneWallCells([])).toEqual([]);
  });
});

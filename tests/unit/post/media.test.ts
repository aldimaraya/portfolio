import { describe, expect, it } from 'vitest';
import type { Block } from '@/lib/post/content';
import { coverImage, emptyMedia, firstImage, focusPosition, referencedMedia, resolvePhoto, type PostMedia } from '@/lib/post/media';

const photos = (id: string, items: Extract<Block, { type: 'photos' }>['items']): Block => ({
  id,
  type: 'photos',
  items,
  layout: 'stacked',
  size: 'column',
  caption: '',
});

const image = (url: string) => ({ url, width: 1500, height: 1000, alt: '' });

const media: PostMedia = {
  ...emptyMedia(),
  journal: { j1: image('https://cdn.test/journal/j1.webp'), j2: image('https://cdn.test/journal/j2.webp') },
  stills: { s1: image('https://cdn.test/photos/s1.webp') },
};

const blocks = [photos('a', [{ kind: 'journal', id: 'j1' }]), photos('b', [{ kind: 'journal', id: 'j2' }])];

describe('referencedMedia', () => {
  it('includes the picked cover, so it is loaded even when no block uses it', () => {
    expect(referencedMedia(blocks, { kind: 'still', id: 's9' })).toEqual({ journal: ['j1', 'j2'], stills: ['s9'], clips: [] });
    expect(referencedMedia(blocks, { kind: 'journal', id: 'j1' }).journal).toEqual(['j1', 'j2']);
    expect(referencedMedia(blocks).stills).toEqual([]);
  });
});

describe('coverImage', () => {
  it('is the first photo when none was picked', () => {
    expect(coverImage({ blocks }, media)).toEqual(firstImage(blocks, media));
    expect(coverImage({ blocks }, media)?.url).toContain('j1');
  });

  it('is the picked photo, from the tray or the wall, wherever it sits or whether it is used at all', () => {
    expect(coverImage({ blocks, cover: { kind: 'journal', id: 'j2' } }, media)?.url).toContain('j2');
    expect(coverImage({ blocks, cover: { kind: 'still', id: 's1' } }, media)?.url).toContain('s1');
  });

  it("carries the picked cover's crop, and drops it with a cover that is gone", () => {
    const focus = { x: 10, y: 90 };
    expect(coverImage({ blocks, cover: { kind: 'journal', id: 'j2', focus } }, media)?.focus).toEqual(focus);
    expect(coverImage({ blocks, cover: { kind: 'journal', id: 'deleted', focus } }, media)).not.toHaveProperty('focus');
    // Never written into the shared media map, which every block draws from.
    expect(media.journal.j2).not.toHaveProperty('focus');
  });

  it('falls back to the first photo when the picked one is gone', () => {
    expect(coverImage({ blocks, cover: { kind: 'journal', id: 'deleted' } }, media)?.url).toContain('j1');
    expect(coverImage({ blocks: [], cover: { kind: 'still', id: 'gone' } }, media)).toBeNull();
  });
});

describe('focusPosition', () => {
  it('is the centre without a crop, and the crop as CSS percentages with one', () => {
    expect(focusPosition(undefined)).toBe('center');
    expect(focusPosition({ x: 12.345, y: 100 })).toBe('12.3% 100%');
  });
});

describe('resolvePhoto', () => {
  const titled: PostMedia = { ...media, stills: { s1: { ...image('https://cdn.test/photos/s1.webp'), alt: 'Lisbon' } } };

  it('takes the alt written on the reference over the row', () => {
    expect(resolvePhoto({ kind: 'journal', id: 'j1', alt: 'A tram on a hill' }, media)?.alt).toBe('A tram on a hill');
    expect(resolvePhoto({ kind: 'still', id: 's1', alt: 'A tram' }, titled)?.alt).toBe('A tram');
  });

  it('keeps the row\'s alt when the reference has none, or only spaces', () => {
    expect(resolvePhoto({ kind: 'still', id: 's1' }, titled)?.alt).toBe('Lisbon');
    expect(resolvePhoto({ kind: 'still', id: 's1', alt: '  ' }, titled)?.alt).toBe('Lisbon');
  });

  it('is null for a row that is gone, alt or not', () => {
    expect(resolvePhoto({ kind: 'journal', id: 'gone', alt: 'x' }, media)).toBeNull();
  });
});

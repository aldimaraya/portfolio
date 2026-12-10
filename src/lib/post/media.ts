import type { Block, CoverFocus, CoverRef, PhotoRef } from './content';

/**
 * What a post's blocks point at, resolved. Blocks store ids, not URLs, so a
 * renderer is handed this alongside them: the server builds it with one query
 * per table (lib/post/load.ts), the editor keeps its own copy as photos are
 * uploaded and picked. A reference with no entry here is skipped at render — a
 * photo deleted from the wall drops out of a post rather than breaking it.
 */

export interface ResolvedImage {
  url: string;
  width: number;
  height: number;
  /** Alt text the image carries on its own; the block caption is used when blank. */
  alt: string;
  /** Where a square crop of it centres; only a picked cover carries one (coverImage). */
  focus?: CoverFocus;
}

/** A focus as CSS object-position / background-position; the centre without one. */
export type { CoverFocus };

export function focusPosition(focus: CoverFocus | undefined): string {
  return focus ? `${round(focus.x)}% ${round(focus.y)}%` : 'center';
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

export interface ResolvedClip {
  videoUrl: string;
  posterImageUrl: string;
  width: number;
  height: number;
  title: string;
}

export interface PostMedia {
  journal: Record<string, ResolvedImage>;
  stills: Record<string, ResolvedImage>;
  clips: Record<string, ResolvedClip>;
}

export function emptyMedia(): PostMedia {
  return { journal: {}, stills: {}, clips: {} };
}

export interface MediaIds {
  journal: string[];
  stills: string[];
  clips: string[];
}

/** Every id the blocks and the chosen cover reference, by table, deduplicated. */
export function referencedMedia(blocks: Block[], cover?: CoverRef): MediaIds {
  const journal = new Set<string>();
  const stills = new Set<string>();
  const clips = new Set<string>();

  if (cover?.kind === 'journal') journal.add(cover.id);
  else if (cover?.kind === 'still') stills.add(cover.id);

  for (const block of blocks) {
    if (block.type === 'photos') {
      for (const ref of block.items) {
        if (ref.kind === 'journal') journal.add(ref.id);
        else if (ref.kind === 'still') stills.add(ref.id);
      }
    } else if (block.type === 'clip' && block.videoId) {
      clips.add(block.videoId);
    }
  }

  return { journal: [...journal], stills: [...stills], clips: [...clips] };
}

/** One photo reference resolved, or null when its row is gone. */
export function resolvePhoto(ref: PhotoRef, media: PostMedia): ResolvedImage | null {
  if (ref.kind === 'external') {
    // No dimensions are known for an image that was never ours; the renderer
    // lays it out at its natural size rather than inventing a ratio.
    return { url: ref.url, width: 0, height: 0, alt: ref.alt };
  }
  const image = (ref.kind === 'journal' ? media.journal : media.stills)[ref.id] ?? null;
  // Alt written for this use of the photo outranks what its row says.
  const alt = ref.alt?.trim();
  return image && alt ? { ...image, alt } : image;
}

/** The first picture in a post, for its link preview. */
export function firstImage(blocks: Block[], media: PostMedia): ResolvedImage | null {
  for (const block of blocks) {
    if (block.type !== 'photos') continue;
    for (const ref of block.items) {
      const image = resolvePhoto(ref, media);
      if (image && image.width > 0) return image;
    }
  }
  return null;
}

/**
 * The picture that stands for a post: the cover picked in the editor, else the
 * first photo in it. A picked cover whose row is gone — deleted from the tray,
 * or a still taken off the wall — falls back rather than leaving the post bare.
 */
export function coverImage(content: { blocks: Block[]; cover?: CoverRef }, media: PostMedia): ResolvedImage | null {
  const picked = content.cover ? resolvePhoto(content.cover, media) : null;
  if (picked && content.cover?.focus) return { ...picked, focus: content.cover.focus };
  return picked ?? firstImage(content.blocks, media);
}

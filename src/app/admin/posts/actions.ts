'use server';

import type { Prisma } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { db } from '@/lib/db';
import { forgetEngagement } from '@/lib/engagement/counts';
import { storageEnv } from '@/lib/env';
import { isAuthenticated } from '@/lib/auth/guard';
import { findDuplicate, isFingerprint } from '@/lib/photo/fingerprint';
import { slugify } from '@/lib/slug';
import { attempt, attemptOr } from '@/lib/actions/errors';
import { announce } from '@/lib/newsletter/queue';
import { parseContent, postContentSchema, tidyAlts } from '@/lib/post/content';
import { postDescription } from '@/lib/post/excerpt';
import { sameJson } from '@/lib/json';
import { missingForPublish } from '@/lib/post/form';
import { postLocation } from '@/lib/post/contents';
import { postTopics } from '@/lib/post/topics';
import { deleteObjectsByUrl, objectKeyFromUrl } from '@/lib/storage/r2';

/** What a post is called until it has a title, for its draft slug. */
const UNTITLED = 'Untitled';

/**
 * The slug for a title, suffixed until it is free. The post's own slug does not
 * count as a collision, so re-saving an unchanged draft keeps its slug rather
 * than walking to -2, -3, -4.
 */
async function uniqueSlug(title: string, currentId?: string): Promise<string> {
  const base = slugify(title || UNTITLED);
  let candidate = base;
  let suffix = 2;

  for (;;) {
    const existing = await db.blogPost.findUnique({ where: { slug: candidate } });
    if (!existing || existing.id === currentId) return candidate;
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
}

/** Every public page a post appears on, rebuilt after anything about it changes. */
function revalidatePost(slug: string, previousSlug?: string) {
  revalidatePath('/admin/posts');
  revalidatePath('/journal');
  revalidatePath('/');
  revalidatePath(`/journal/${slug}`);
  if (previousSlug && previousSlug !== slug) revalidatePath(`/journal/${previousSlug}`);
}

/**
 * Starts a post as an empty draft and returns its id, so the editor always works
 * on a row that exists. That is what lets photos be uploaded into a post before
 * its first save: a JournalPhoto needs a post to belong to.
 */
export async function createPost(): Promise<{ id?: string; error?: string }> {
  return attempt('createPost', async () => {
    if (!(await isAuthenticated())) return { error: 'Unauthorized' };

    const post = await db.blogPost.create({
      data: {
        title: '',
        slug: await uniqueSlug(UNTITLED),
        content: { version: 1, blocks: [] },
        draft: true,
      },
      select: { id: true },
    });
    revalidatePath('/admin/posts');
    return { id: post.id };
  });
}

const saveSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim(),
  content: postContentSchema,
  draft: z.boolean(),
});

export type SavePostInput = z.input<typeof saveSchema>;

export async function savePost(input: SavePostInput): Promise<{ error?: string; slug?: string }> {
  // Wrapped so a failure past validation still arrives as `{ error }` rather
  // than as a rejected promise the editor cannot see — see lib/actions/errors.
  return attempt('savePost', async () => {
    // Server actions are publicly reachable endpoints — re-check auth here rather
    // than trusting that the proxy gate covered the page that rendered the editor.
    if (!(await isAuthenticated())) return { error: 'Unauthorized' };

    const parsed = saveSchema.safeParse(input);
    if (!parsed.success) {
      return { error: `That post could not be saved: ${parsed.error.issues[0].message}` };
    }
    const { id, title, draft } = parsed.data;
    // Tidied rather than refused: a blank or duplicate topic is not worth a
    // failed save. Undefined rather than empty for none, which JSON drops, so
    // a post with neither keeps the body shape it had before they existed.
    const topics = postTopics(parsed.data.content.topics);
    const location = postLocation(parsed.data.content.location);
    const content = {
      ...parsed.data.content,
      blocks: tidyAlts(parsed.data.content.blocks),
      topics: topics.length ? topics : undefined,
      location: location ?? undefined,
      description: postDescription(parsed.data.content.description) ?? undefined,
    };

    // A draft can be saved in any state — half a title, no words yet. Only going
    // public needs a title and something to read.
    if (!draft) {
      const missing = missingForPublish({ title, content });
      if (missing.length) return { error: `Publishing needs ${missing.join(' and ')}.` };
    }

    const existing = await db.blogPost.findUnique({
      where: { id },
      select: { slug: true, draft: true, title: true, content: true },
    });
    if (!existing) return { error: 'That post no longer exists' };

    // A published slug is a public URL that may already be linked to, so retitling
    // must not move it. Drafts are not public yet, so their slug still tracks the
    // title.
    const slug = existing.draft ? await uniqueSlug(title, id) : existing.slug;

    // Publishing is what dates a post. Without this, something drafted weeks ago
    // would appear in the journal already buried under newer entries.
    const publishing = existing.draft && !draft;
    // A published post saved with something actually different is revised,
    // which the sitemap and the article's dateModified pass on to Google. Not
    // on publishing — that is dated by publishedAt — and not on ⌘S over an
    // unchanged post, which would claim a revision nobody can see.
    // The stored body goes through the same schema first, so defaults and
    // tidying added since it was last saved do not read as an edit; a body
    // still in Markdown (null) has nothing comparable and counts as changed.
    const revised =
      !existing.draft && !draft && (existing.title !== title || !sameJson(parseContent(existing.content), content));

    await db.blogPost.update({
      where: { id },
      data: {
        title,
        // Validated above; the cast is only because Prisma's JSON input type has
        // no way to accept a typed object with optional fields.
        content: content as unknown as Prisma.InputJsonValue,
        draft,
        slug,
        ...(publishing ? { publishedAt: new Date() } : {}),
        ...(revised ? { editedAt: new Date() } : {}),
      },
    });
    // Unpublishing and republishing calls this again; announce() ignores an
    // item it has already queued, so subscribers hear about a post only once.
    if (publishing) await announce('journal', id);

    revalidatePost(slug, existing.slug);
    return { slug };
  });
}

export interface PostMediaLibrary {
  photos: {
    id: string;
    imageUrl: string;
    width: number;
    height: number;
    title: string;
    location: string;
  }[];
  videos: {
    id: string;
    videoUrl: string;
    posterImageUrl: string;
    width: number;
    height: number;
    title: string;
  }[];
}

/**
 * What the editor offers from the existing library — stills off the wall for a
 * photos block, clips off the reel for a clip block — so a post can reuse them
 * rather than upload a second copy. Fetched when first asked for rather than with
 * the page: most edits never touch it, and it is every row in both tables.
 */
export async function listPostMedia(): Promise<PostMediaLibrary> {
  // No `{ error }` to return here, so the failure shape is the one this already
  // uses for an unauthenticated caller: an empty library. A picker that opens
  // with nothing in it is recoverable; a rejected promise takes the editor down.
  return attemptOr('listPostMedia', { photos: [], videos: [] }, async () => {
    if (!(await isAuthenticated())) return { photos: [], videos: [] };

    const [photos, videos] = await Promise.all([
      // Drafts are not on the site yet, so a post cannot point at one.
      db.photo.findMany({
        where: { draft: false },
        select: { id: true, imageUrl: true, width: true, height: true, title: true, location: true },
        orderBy: { createdAt: 'desc' },
      }),
      db.video.findMany({
        where: { draft: false },
        select: { id: true, videoUrl: true, posterImageUrl: true, width: true, height: true, title: true },
        orderBy: { sortOrder: 'asc' },
      }),
    ]);

    return { photos, videos };
  });
}

// ── Post photos ──────────────────────────────────────────────────────────────

export interface JournalPhotoRow {
  id: string;
  imageUrl: string;
  thumbUrl: string | null;
  width: number;
  height: number;
  takenAt: Date | null;
  fingerprint: string | null;
}

/**
 * Deliberately without latitude and longitude — see the schema — and without
 * `category` and `place`, which only rows from the trip-shaped tray hold and
 * nothing reads any more.
 */
const JOURNAL_PHOTO_SELECT = {
  id: true,
  imageUrl: true,
  thumbUrl: true,
  width: true,
  height: true,
  takenAt: true,
  fingerprint: true,
} as const;

const addPhotoSchema = z.object({
  postId: z.string().min(1),
  imageUrl: z.url(),
  thumbUrl: z.url().nullable().default(null),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  // ISO string, already wall-clock-as-UTC (lib/post/tray.ts), or null.
  takenAt: z.iso.datetime().nullable(),
  fingerprint: z.string().refine(isFingerprint).nullable().default(null),
});

/**
 * Records a photo the editor has just uploaded into a post. The upload itself
 * went browser → R2 (lib/storage/upload-client.ts); this only writes the row.
 * The URL must be an object under journal/ in our own bucket — the upload route
 * minted that key, and nothing else is a post's own photo.
 */
export async function addJournalPhoto(
  input: z.input<typeof addPhotoSchema>,
): Promise<{ photo?: JournalPhotoRow; error?: string }> {
  return attempt('addJournalPhoto', async () => {
    if (!(await isAuthenticated())) return { error: 'Unauthorized' };

    const parsed = addPhotoSchema.safeParse(input);
    if (!parsed.success) return { error: 'That upload could not be recorded' };
    const { postId, imageUrl, thumbUrl, width, height, takenAt, fingerprint } = parsed.data;

    const base = storageEnv().R2_PUBLIC_BASE_URL;
    const key = objectKeyFromUrl(imageUrl, base);
    if (!key?.startsWith('journal/')) return { error: 'That image is not a journal upload' };
    // The same rule for the thumbnail, which the tray renders as an <img src>.
    if (thumbUrl !== null && !objectKeyFromUrl(thumbUrl, base)?.startsWith('journal/')) {
      return { error: 'That thumbnail is not a journal upload' };
    }

    const post = await db.blogPost.findUnique({ where: { id: postId }, select: { id: true } });
    if (!post) return { error: 'That post no longer exists' };

    // No coordinates and no looked-up place: where a post is set is the post's
    // own typed location, because the journal publishes it.
    const photo = await db.journalPhoto.create({
      data: {
        postId,
        imageUrl,
        thumbUrl,
        width,
        height,
        takenAt: takenAt ? new Date(takenAt) : null,
        fingerprint,
      },
      select: JOURNAL_PHOTO_SELECT,
    });
    return { photo };
  });
}

const duplicateSchema = z.object({
  postId: z.string().min(1),
  fingerprint: z.string().refine(isFingerprint),
});

/**
 * The stored post photo an upload looks like, if any — asked of the database
 * before a byte is sent rather than of the tray's copy of the rows. That copy is
 * whatever the page loaded with: a tab opened before the fingerprint backfill,
 * or a second tab uploading into the same post, holds rows the check can never
 * match, and the duplicate went straight through.
 */
export async function findJournalDuplicate(
  input: z.input<typeof duplicateSchema>,
): Promise<{ photo?: JournalPhotoRow | null; error?: string }> {
  return attempt('findJournalDuplicate', async () => {
    if (!(await isAuthenticated())) return { error: 'Unauthorized' };

    const parsed = duplicateSchema.safeParse(input);
    if (!parsed.success) return { error: 'That fingerprint is not valid' };
    const { postId, fingerprint } = parsed.data;

    // A post's photos number in the tens, so comparing in memory beats teaching
    // Postgres Hamming distance.
    const photos = await db.journalPhoto.findMany({
      where: { postId, fingerprint: { not: null } },
      select: JOURNAL_PHOTO_SELECT,
    });
    return { photo: findDuplicate(fingerprint, photos) ?? null };
  });
}

const fillPhotoSchema = z.object({
  postId: z.string().min(1),
  id: z.string().min(1),
  takenAt: z.iso.datetime().nullable(),
});

/**
 * Fills in what a stored post photo is missing from a fresh read of its
 * original — the tray sends this when an upload is skipped as a duplicate. A
 * stored copy has had its EXIF stripped, so re-picking the originals is the only
 * way a capture date ever comes back; this is how that works without uploading
 * anything twice.
 *
 * Only ever fills a gap. A date already on the row — typed or read — is left
 * exactly as it is; a photo with no gap returns untouched.
 */
export async function fillJournalPhoto(
  input: z.input<typeof fillPhotoSchema>,
): Promise<{ photo?: JournalPhotoRow; error?: string }> {
  return attempt('fillJournalPhoto', async () => {
    if (!(await isAuthenticated())) return { error: 'Unauthorized' };

    const parsed = fillPhotoSchema.safeParse(input);
    if (!parsed.success) return { error: 'That photo could not be updated' };
    const { postId, id, takenAt } = parsed.data;

    const existing = await db.journalPhoto.findFirst({
      where: { id, postId },
      select: { takenAt: true },
    });
    if (!existing) return { error: 'That photo is no longer in the post' };

    const data: Prisma.JournalPhotoUpdateInput = {};
    if (!existing.takenAt && takenAt) data.takenAt = new Date(takenAt);

    const photo = Object.keys(data).length
      ? await db.journalPhoto.update({ where: { id }, data, select: JOURNAL_PHOTO_SELECT })
      : await db.journalPhoto.findUniqueOrThrow({ where: { id }, select: JOURNAL_PHOTO_SELECT });
    return { photo };
  });
}

const deletePhotosSchema = z.object({
  postId: z.string().min(1),
  ids: z.array(z.string().min(1)).min(1),
});

/**
 * Deletes uploaded photos from a post: rows first, then their objects — the order
 * deletePhoto uses, and for its reason. A half-done delete then leaves an
 * object nothing points at, not a published post showing a 404.
 *
 * The blocks that pointed at them are the editor's to tidy (it drops the
 * references from its state); until the post is next saved, the published page
 * simply skips a photo it can no longer resolve.
 */
export async function deleteJournalPhotos(
  input: z.input<typeof deletePhotosSchema>,
): Promise<{ error?: string }> {
  return attempt('deleteJournalPhotos', async () => {
    if (!(await isAuthenticated())) return { error: 'Unauthorized' };

    const parsed = deletePhotosSchema.safeParse(input);
    if (!parsed.success) return { error: 'Nothing to delete' };
    const { postId, ids } = parsed.data;

    const [post, photos] = await Promise.all([
      db.blogPost.findUnique({ where: { id: postId }, select: { slug: true, draft: true } }),
      db.journalPhoto.findMany({ where: { postId, id: { in: ids } }, select: { imageUrl: true, thumbUrl: true } }),
    ]);
    if (!post) return { error: 'That post no longer exists' };

    await db.journalPhoto.deleteMany({ where: { postId, id: { in: ids } } });

    try {
      await deleteObjectsByUrl(photos.flatMap((photo) => [photo.imageUrl, ...(photo.thumbUrl ? [photo.thumbUrl] : [])]));
    } catch (cause) {
      console.error('R2 cleanup failed for deleted journal photos', postId, cause);
    }

    if (!post.draft) revalidatePost(post.slug);
    return {};
  });
}

export async function deletePost(id: string): Promise<{ error?: string }> {
  return attempt('deletePost', async () => {
    if (!(await isAuthenticated())) return { error: 'Unauthorized' };

    const post = await db.blogPost.findUnique({
      where: { id },
      select: { slug: true, photos: { select: { imageUrl: true, thumbUrl: true } } },
    });
    if (!post) return { error: 'That post no longer exists' };

    // The cascade drops the uploaded photos' rows with the post; their objects are
    // this action's to remove, after the rows, for the reason given above.
    await db.blogPost.delete({ where: { id } });
    await forgetEngagement('journal', id);

    if (post.photos.length) {
      try {
        await deleteObjectsByUrl(post.photos.flatMap((photo) => [photo.imageUrl, ...(photo.thumbUrl ? [photo.thumbUrl] : [])]));
      } catch (cause) {
        console.error('R2 cleanup failed for deleted post', id, cause);
      }
    }

    revalidatePost(post.slug);
    return {};
  });
}

import { db } from '@/lib/db';
import { legacyMediaUrls, markdownToContent, resolveLegacyMedia } from '@/lib/markdown/legacy';
import { parseContent, type PostContent } from './content';
import { postLocation, type JournalEntry } from './contents';
import { postExcerpt } from './excerpt';
import { coverImage, referencedMedia, type PostMedia } from './media';
import { postTopics } from './topics';

/**
 * Reads a post's body for rendering or editing: its blocks — converted from the
 * Markdown column if it has never been saved as blocks — and every photo and
 * clip they point at, in one query per table.
 */
export async function loadPostBody(post: {
  id: string;
  content: unknown;
  markdownContent: string;
}): Promise<{ content: PostContent; media: PostMedia }> {
  const content = parseContent(post.content) ?? (await convertLegacy(post.markdownContent));
  return { content, media: await loadPostMedia(post.id, content) };
}

async function convertLegacy(markdown: string): Promise<PostContent> {
  const converted = markdownToContent(markdown);
  const urls = legacyMediaUrls(converted);

  const [stills, clips] = await Promise.all([
    urls.images.length
      ? db.photo.findMany({ where: { imageUrl: { in: urls.images } }, select: { id: true, imageUrl: true } })
      : [],
    urls.videos.length
      ? db.video.findMany({ where: { videoUrl: { in: urls.videos } }, select: { id: true, videoUrl: true } })
      : [],
  ]);

  return resolveLegacyMedia(
    converted,
    new Map(stills.map((photo) => [photo.imageUrl, photo.id])),
    new Map(clips.map((clip) => [clip.videoUrl, clip.id])),
  );
}

/**
 * The rows a post's blocks and cover reference. Journal photos are matched on the post as
 * well as the id, so a block can only ever show photos uploaded into its own
 * post — an id copied from another post's body resolves to nothing.
 */
export async function loadPostMedia(postId: string, content: PostContent): Promise<PostMedia> {
  const ids = referencedMedia(content.blocks, content.cover);

  const [journal, stills, clips] = await Promise.all([
    ids.journal.length
      ? db.journalPhoto.findMany({
          where: { postId, id: { in: ids.journal } },
          select: { id: true, imageUrl: true, width: true, height: true },
        })
      : [],
    ids.stills.length
      ? db.photo.findMany({
          where: { id: { in: ids.stills }, draft: false },
          select: { id: true, imageUrl: true, width: true, height: true, title: true, location: true },
        })
      : [],
    ids.clips.length
      ? db.video.findMany({
          where: { id: { in: ids.clips }, draft: false },
          select: { id: true, videoUrl: true, posterImageUrl: true, width: true, height: true, title: true },
        })
      : [],
  ]);

  return {
    journal: Object.fromEntries(
      journal.map((photo) => [photo.id, { url: photo.imageUrl, width: photo.width, height: photo.height, alt: '' }]),
    ),
    stills: Object.fromEntries(
      stills.map((photo) => [
        photo.id,
        { url: photo.imageUrl, width: photo.width, height: photo.height, alt: photo.title || photo.location },
      ]),
    ),
    clips: Object.fromEntries(clips.map((clip) => [clip.id, clip])),
  };
}

/**
 * The journal index's rows: each published post with its excerpt, topics,
 * location and its cover — the same cover its link preview
 * and newsletter card use (coverImage).
 *
 * Covers are batched across posts, two queries in all, rather than loadPostBody per post:
 * the index is rebuilt on every post save, and its cost should not grow with
 * the number of posts times the tables a body touches. Only a post still
 * stored as Markdown takes the per-post path, since its photos have to be
 * matched by URL first — and those are rare and shrinking.
 */
export async function loadJournalEntries(
  posts: { id: string; slug: string; title: string; content: unknown; markdownContent: string; publishedAt: Date }[],
): Promise<JournalEntry[]> {
  const parsed = posts.map((post) => ({ post, content: parseContent(post.content) }));
  const ids = parsed.flatMap(({ content }) => (content ? [referencedMedia(content.blocks, content.cover)] : []));
  const journalIds = [...new Set(ids.flatMap((media) => media.journal))];
  const stillIds = [...new Set(ids.flatMap((media) => media.stills))];

  const [journal, stills, legacy] = await Promise.all([
    journalIds.length
      ? db.journalPhoto.findMany({
          where: { id: { in: journalIds } },
          select: { id: true, postId: true, imageUrl: true, width: true, height: true },
        })
      : [],
    stillIds.length
      ? db.photo.findMany({
          where: { id: { in: stillIds }, draft: false },
          select: { id: true, imageUrl: true, width: true, height: true, title: true, location: true },
        })
      : [],
    Promise.all(parsed.map(({ post, content }) => (content ? null : loadPostBody(post)))),
  ]);

  const stillMedia = Object.fromEntries(
    stills.map((photo) => [
      photo.id,
      { url: photo.imageUrl, width: photo.width, height: photo.height, alt: photo.title || photo.location },
    ]),
  );

  return parsed.map(({ post, content }, at) => {
    const body = content ?? legacy[at]!.content;
    // Matched on the post as well as the id, as in loadPostMedia: a block
    // can only show photos uploaded into its own post.
    const own = journal.filter((photo) => photo.postId === post.id);
    const media: PostMedia = content
      ? {
          journal: Object.fromEntries(
            own.map((photo) => [photo.id, { url: photo.imageUrl, width: photo.width, height: photo.height, alt: '' }]),
          ),
          stills: stillMedia,
          clips: {},
        }
      : legacy[at]!.media;
    const cover = coverImage(body, media);
    return {
      id: post.id,
      slug: post.slug,
      title: post.title,
      excerpt: postExcerpt(post),
      publishedAt: post.publishedAt.toISOString(),
      topics: postTopics(body.topics),
      location: postLocation(body.location),
      cover:
        cover && cover.width > 0 && cover.height > 0
          ? { url: cover.url, width: cover.width, height: cover.height, ...(cover.focus ? { focus: cover.focus } : {}) }
          : null,
    };
  });
}

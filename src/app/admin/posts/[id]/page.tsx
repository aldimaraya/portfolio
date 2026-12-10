import { notFound } from 'next/navigation';
import { PostEditor } from '@/components/admin/post-editor/PostEditor';
import { db } from '@/lib/db';
import { parseContent } from '@/lib/post/content';
import { postLocation } from '@/lib/post/contents';
import { loadPostBody } from '@/lib/post/load';
import { postTopics } from '@/lib/post/topics';

export const dynamic = 'force-dynamic';

export default async function EditPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [post, others] = await Promise.all([
    db.blogPost.findUnique({
      where: { id },
      include: {
        // Every photo uploaded into the post, used by a block or not, in the
        // order they went up: the tray shows them all.
        photos: {
          select: { id: true, imageUrl: true, thumbUrl: true, width: true, height: true, takenAt: true, fingerprint: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    }),
    // Every post's topics and location, drafts included, latest first so the
    // spelling offered is the newest one. The journal is tens of posts, so
    // reading their bodies is cheaper than a column to keep in step.
    db.blogPost.findMany({ where: { id: { not: id } }, select: { content: true }, orderBy: { publishedAt: 'desc' } }),
  ]);
  if (!post) notFound();

  const { content, media } = await loadPostBody(post);

  const bodies = others.map((other) => parseContent(other.content));
  const knownTopics = postTopics(bodies.flatMap((body) => body?.topics ?? []), Infinity);
  const knownPlaces = [...new Set(bodies.flatMap((body) => postLocation(body?.location) ?? []))].sort((a, b) =>
    a.localeCompare(b, 'en', { sensitivity: 'base' }),
  );

  return (
    <PostEditor
      post={{ id: post.id, slug: post.slug, title: post.title, draft: post.draft, publishedAt: post.publishedAt }}
      blocks={content.blocks}
      cover={content.cover}
      topics={postTopics(content.topics)}
      location={postLocation(content.location) ?? ''}
      knownTopics={knownTopics}
      knownPlaces={knownPlaces}
      media={{ stills: media.stills, clips: media.clips }}
      trayPhotos={post.photos}
      converted={parseContent(post.content) === null}
    />
  );
}

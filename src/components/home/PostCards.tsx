import Link from 'next/link';
import { CoverThumb } from '@/components/journal/PostList';
import type { JournalEntry } from '@/lib/post/contents';
import { formatPostDate } from '@/lib/post/date';

/**
 * Fills the box with the cover, cropped. Set on the box rather than the image
 * because CoverThumb draws either a next/image or, for a cover outside our
 * bucket, a plain <img>, and only the first positions itself.
 */
export const COVER = '[&_img]:absolute [&_img]:inset-0 [&_img]:size-full [&_img]:object-cover';

/**
 * The home page's latest posts on a phone. The journal's own list there is a
 * date, a title, a line of topics and four lines of excerpt per post, so three
 * posts run to two screens of reading before the newsletter. Here the newest
 * leads with its cover at full width, and the rest are one row each — date,
 * title and a small cover. No excerpt and no topics: the front page's job is to
 * say a post exists and get the visitor into it; /journal is where they browse.
 *
 * Every cover is square, the lead's included, however large. Its framing is a
 * focus point picked in the editor against a square crop (PostDetails), and the
 * same point under any other shape frames something else — a 3:2 lead was tried
 * and lost the picture its author had set up. A post with no cover leads with
 * its title alone rather than an empty plate.
 */
export function PostCards({ posts }: { posts: JournalEntry[] }) {
  const [lead, ...rest] = posts;
  if (!lead) return null;
  return (
    <div>
      <Link href={`/journal/${lead.slug}`} className="group block">
        {lead.cover ? (
          <span
            className={`relative mb-3.5 block aspect-square overflow-hidden rounded-[3px] border border-hairline ${COVER}`}
          >
            <CoverThumb src={lead.cover.url} focus={lead.cover.focus} sizes="100vw" />
          </span>
        ) : null}
        <PostDate iso={lead.publishedAt} />
        <h3 className="font-journal mt-1 text-lg leading-tight font-semibold text-bone transition-colors group-hover:text-gold">
          {lead.title}
        </h3>
      </Link>
      {rest.length > 0 ? (
        <ul className="mt-5">
          {rest.map((post) => (
            <li key={post.id} className="border-b border-hairline first:border-t">
              <Link href={`/journal/${post.slug}`} className="group flex items-center gap-4 py-4">
                <span className="min-w-0 flex-1">
                  <PostDate iso={post.publishedAt} />
                  <h3 className="font-journal mt-1 line-clamp-3 text-base leading-snug font-semibold text-bone transition-colors group-hover:text-gold">
                    {post.title}
                  </h3>
                </span>
                {post.cover ? (
                  <span
                    className={`relative block size-20 shrink-0 overflow-hidden rounded-[3px] border border-hairline ${COVER}`}
                  >
                    <CoverThumb src={post.cover.url} focus={post.cover.focus} sizes="80px" />
                  </span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function PostDate({ iso }: { iso: string }) {
  return (
    <time dateTime={iso} className="font-mono text-[0.68rem] tracking-[0.12em] text-gold uppercase">
      {formatPostDate(new Date(iso))}
    </time>
  );
}

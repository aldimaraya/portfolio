import Link from 'next/link';
import { CoverThumb } from '@/components/journal/PostList';
import type { JournalEntry } from '@/lib/post/contents';
import { formatPostDate } from '@/lib/post/date';

/**
 * Fills the box with the cover, cropped. Set on the box rather than the image
 * because CoverThumb draws either a next/image or, for a cover outside our
 * bucket, a plain <img>, and only the first positions itself.
 */
const COVER = '[&_img]:absolute [&_img]:inset-0 [&_img]:size-full [&_img]:object-cover';

/**
 * The home page's latest posts on a phone. The journal's own list there is a
 * date, a title, a line of topics and four lines of excerpt per post, so three
 * posts run to two screens of reading before the newsletter. Here the newest
 * leads with its cover at full width, and the rest are one row each — date,
 * title and a small cover. No excerpt and no topics: the front page's job is to
 * say a post exists and get the visitor into it; /journal is where they browse.
 *
 * A post with no cover leads with its title alone rather than an empty plate.
 */
export function PostCards({ posts }: { posts: JournalEntry[] }) {
  const [lead, ...rest] = posts;
  if (!lead) return null;
  return (
    <div className="flex flex-col">
      <Link href={`/journal/${lead.slug}`} className="group block">
        {lead.cover ? (
          <span
            className={`relative mb-3 block aspect-[3/2] overflow-hidden rounded-[3px] border border-hairline ${COVER}`}
          >
            <CoverThumb src={lead.cover.url} focus={lead.cover.focus} sizes="100vw" />
          </span>
        ) : null}
        <PostDate iso={lead.publishedAt} />
        <h3 className="font-journal mt-1 text-[1.45rem] leading-tight font-semibold text-bone transition-colors group-hover:text-gold">
          {lead.title}
        </h3>
      </Link>
      {rest.length > 0 ? (
        <ul className="mt-5">
          {rest.map((post) => (
            <li key={post.id} className="border-t border-hairline">
              <Link
                href={`/journal/${post.slug}`}
                className="group flex items-center gap-3.5 py-3.5"
              >
                <span className="min-w-0 flex-1">
                  <PostDate iso={post.publishedAt} />
                  <h3 className="font-journal mt-0.5 line-clamp-2 text-[1.05rem] leading-snug font-semibold text-bone transition-colors group-hover:text-gold">
                    {post.title}
                  </h3>
                </span>
                {post.cover ? (
                  <span
                    className={`relative block size-14 shrink-0 overflow-hidden rounded-[3px] border border-hairline ${COVER}`}
                  >
                    <CoverThumb src={post.cover.url} focus={post.cover.focus} sizes="56px" />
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

function PostDate({ iso }: { iso: string }) {
  return (
    <time dateTime={iso} className="font-mono text-[0.68rem] tracking-[0.12em] text-gold uppercase">
      {formatPostDate(new Date(iso))}
    </time>
  );
}

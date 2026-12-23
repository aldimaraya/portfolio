import Link from 'next/link';
import { CoverThumb } from '@/components/journal/PostList';
import type { JournalEntry } from '@/lib/post/contents';
import { COVER, PostDate } from './PostCards';

/**
 * The home page's latest posts on a wide screen, on the journal's own sheet: the
 * newest with its cover, its title and the start of it, and the others beside it
 * as a cover and a title. Their covers stack to the lead's height, so spacing
 * alone keeps them apart. The covers are sized to the text rather than the other
 * way round: with a much taller cover the text looked adrift beside it, whether
 * centred or hung from the top.
 *
 * Every cover is square for the reason PostCards gives — it is the only shape its
 * author framed. Below the `wall` breakpoint there is no room for three columns,
 * and the others move under the lead, side by side.
 */
export function PostFeature({ posts }: { posts: JournalEntry[] }) {
  const [lead, ...rest] = posts;
  if (!lead) return null;
  return (
    <div className="flex flex-col gap-8 rounded-[3px] border border-hairline bg-film p-8 wall:flex-row wall:gap-10">
      <Link
        href={`/journal/${lead.slug}`}
        className="group flex min-w-0 flex-1 items-center gap-8"
      >
        {lead.cover ? (
          <span
            className={`relative block size-[200px] shrink-0 overflow-hidden rounded-[3px] border border-hairline ${COVER}`}
          >
            <CoverThumb src={lead.cover.url} focus={lead.cover.focus} sizes="200px" />
          </span>
        ) : null}
        <span className="block min-w-0 flex-1">
          <span className="flex leading-none">
            <PostDate iso={lead.publishedAt} />
          </span>
          <h3 className="font-journal mt-2 text-[1.375rem] leading-tight font-semibold text-balance text-bone transition-colors group-hover:text-gold">
            {lead.title}
          </h3>
          <Filing post={lead} />
          <span className="font-journal mt-3 line-clamp-5 leading-relaxed text-ash">
            {lead.excerpt}
          </span>
        </span>
      </Link>
      {rest.length > 0 ? (
        <ul className="grid grid-cols-2 gap-5 wall:w-[380px] wall:shrink-0 wall:grid-cols-1 wall:content-center">
          {rest.map((post) => (
            <li key={post.id}>
              <Link href={`/journal/${post.slug}`} className="group flex items-center gap-5">
                {post.cover ? (
                  <span
                    className={`relative block size-[90px] shrink-0 overflow-hidden rounded-[3px] border border-hairline ${COVER}`}
                  >
                    <CoverThumb src={post.cover.url} focus={post.cover.focus} sizes="90px" />
                  </span>
                ) : null}
                <span className="block min-w-0 flex-1">
                  <span className="flex leading-none">
                    <PostDate iso={post.publishedAt} />
                  </span>
                  <h3 className="font-journal mt-1.5 line-clamp-4 text-lg leading-tight font-semibold text-bone transition-colors group-hover:text-gold">
                    {post.title}
                  </h3>
                  <Filing post={post} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Where it was and what it is about, or nothing for a post with neither. */
function Filing({ post }: { post: JournalEntry }) {
  const line = [post.location, post.topics.slice(0, 2).join(', ')].filter(Boolean).join(' · ');
  return line ? <span className="mt-1.5 block text-[0.8rem] text-graphite">{line}</span> : null;
}

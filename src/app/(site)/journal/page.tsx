import { Suspense } from 'react';
import { JournalIndex, JournalIndexView } from '@/components/journal/JournalIndex';
import { db } from '@/lib/db';
import { loadJournalEntries } from '@/lib/post/load';
import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/metadata';

// ?topic=, ?place= and ?month= are read on the client and are all this page.
export const metadata: Metadata = pageMetadata({
  title: 'Journal',
  description: 'Notes by Aldi Maraya on photography, filmmaking, and how the work gets made.',
  path: '/journal',
});

export default async function JournalPage() {
  // Drafts are excluded in the query rather than filtered afterwards: an
  // unpublished post should never reach the client, not even to be dropped there.
  const posts = await db.blogPost.findMany({
    where: { draft: false },
    orderBy: { publishedAt: 'desc' },
    select: { id: true, slug: true, title: true, content: true, markdownContent: true, publishedAt: true },
  });

  if (posts.length === 0) {
    return (
      <main>
        <div className="journal-sheet">
          <p className="text-sm text-ash">No posts published yet.</p>
        </div>
      </main>
    );
  }

  const entries = await loadJournalEntries(posts);

  return (
    // The contents page of the same notebook: a contents column beside one
    // sheet, entries ruled off from each other, dates in the margin the posts
    // themselves use. useSearchParams needs a Suspense boundary to prerender
    // around; its fallback is the whole unfiltered journal, so that is what the
    // static HTML holds.
    <main>
      {/* No visible title, as on the photo wall: the header's tab says it. */}
      <h1 className="sr-only">Journal</h1>
      <Suspense fallback={<JournalIndexView entries={entries} filter={null} />}>
        <JournalIndex entries={entries} />
      </Suspense>
    </main>
  );
}

/**
 * What a post is about, for the journal's contents column. A fixed list in code
 * rather than the shared Tag table: tags there are free-form and describe what
 * a photo shows, while these are a handful of shelves a reader browses by, and
 * a typo should not be able to start a new one.
 *
 * Stored as slugs in the post's body JSON (`PostContent.topics`), beside the
 * cover, so adding them needed no schema change. Readers go through
 * `postTopics`, which drops a slug no longer listed here — removing a topic
 * from this list therefore hides it everywhere without touching a row.
 */
export const POST_TOPICS = [
  { slug: 'travel', label: 'Travel' },
  { slug: 'gear', label: 'Gear & technique' },
  { slug: 'notes', label: 'Notes' },
] as const;

export type PostTopic = (typeof POST_TOPICS)[number]['slug'];

const LABELS = new Map<string, string>(POST_TOPICS.map((topic) => [topic.slug, topic.label]));

export function isPostTopic(value: unknown): value is PostTopic {
  return typeof value === 'string' && LABELS.has(value);
}

export function topicLabel(slug: PostTopic): string {
  return LABELS.get(slug) ?? slug;
}

/**
 * The known topics among `values`, once each, in the list's order — so a post's
 * line reads "Travel, Gear & technique" whichever order they were ticked in.
 */
export function postTopics(values: readonly unknown[] | undefined): PostTopic[] {
  if (!values?.length) return [];
  const present = new Set(values.filter(isPostTopic));
  return POST_TOPICS.map((topic) => topic.slug).filter((slug) => present.has(slug));
}

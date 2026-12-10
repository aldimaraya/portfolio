/**
 * What a post is about, for the journal's contents column. Typed freely in the
 * editor — the journal is not about any one subject, so a fixed list would need
 * a code change for every new one — and stored as the label as typed, in the
 * post's body JSON (`PostContent.topics`) beside the cover, so they need no
 * schema change.
 *
 * Free text invites "Film" and "film " as two shelves, so a topic is compared by
 * its slug: two spellings that slug alike are one topic, and the first spelling
 * met wins. The editor suggests topics already in use to keep that rare.
 */

/** Longest topic kept; also the body schema's cap. */
export const MAX_TOPIC_LENGTH = 40;

/** Most topics on one post; also the body schema's cap. */
export const MAX_TOPICS = 20;

/**
 * The topic's URL form, and its identity. Accents fold away and anything that
 * is not a letter, digit or emoji becomes a hyphen — letters in any script,
 * unlike a post slug, so a topic typed in Korean is not reduced to nothing.
 * `+` and a trailing `#` are spelled out first, or C, C++ and C# would be one.
 *
 * Topics were once three fixed slugs (travel, gear, notes). A post saved then
 * holds the bare slug and shows it as typed; it slugs to itself, so the links
 * made then still match.
 */
export function topicSlug(label: string): string {
  return label
    .replace(/\+/g, ' plus ')
    .replace(/(?<=[\p{L}\p{N}])#/gu, ' sharp ')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    // Recomposed, or Hangul would stay split into its jamo.
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{Extended_Pictographic}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

/** Trimmed and single-spaced, or null when nothing usable is left. */
export function normalizeTopic(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const label = value.replace(/\s+/g, ' ').trim().slice(0, MAX_TOPIC_LENGTH).trim();
  if (!label || !topicSlug(label)) return null;
  return label;
}

/**
 * A post's topics: usable ones only, once each by slug, in the order they were
 * added. `limit` is lifted only to gather the whole journal's for suggestions.
 */
export function postTopics(values: readonly unknown[] | undefined, limit = MAX_TOPICS): string[] {
  if (!values?.length) return [];
  const seen = new Set<string>();
  const topics: string[] = [];
  for (const value of values) {
    const label = normalizeTopic(value);
    if (!label) continue;
    const slug = topicSlug(label);
    if (seen.has(slug)) continue;
    seen.add(slug);
    topics.push(label);
    if (topics.length >= limit) break;
  }
  return topics;
}

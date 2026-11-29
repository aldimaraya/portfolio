/** A query-string value as one string: Next hands a repeated key over as an array, and the first one wins. */
export const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * The URL a library page should be at, given where it is now: each entry set,
 * or removed when null, and every other parameter and the hash kept as found —
 * `return` from the wall's Edit link, `#new-roll` on Motion.
 */
export function withQuery(
  location: { pathname: string; search: string; hash: string },
  entries: Record<string, string | null>,
): string {
  const params = new URLSearchParams(location.search);
  for (const [name, value] of Object.entries(entries)) {
    if (value) params.set(name, value);
    else params.delete(name);
  }
  const search = params.toString();
  return `${location.pathname}${search ? `?${search}` : ''}${location.hash}`;
}

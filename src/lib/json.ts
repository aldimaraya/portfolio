/**
 * Whether two JSON values say the same thing, whatever order their keys are in.
 * Postgres stores Json columns as jsonb, which reorders an object's keys on the
 * way in, so a body read back never stringifies the way it was sent — and a
 * plain JSON.stringify comparison would call every save a change. Undefined
 * properties count as absent, as JSON.stringify has them.
 */
export function sameJson(a: unknown, b: unknown): boolean {
  return canonical(a) === canonical(b);
}

function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) => {
    if (!inner || typeof inner !== 'object' || Array.isArray(inner)) return inner;
    const object = inner as Record<string, unknown>;
    return Object.fromEntries(Object.keys(object).sort().map((key) => [key, object[key]]));
  });
}

import type { NextRequest } from 'next/server';
import { clientKey } from '@/lib/auth/rate-limit';
import { countsFor, isPublicTarget, recordView } from '@/lib/engagement/counts';
import { viewSchema } from '@/lib/engagement/kinds';
import { failed, isUncounted, json, visitorKey } from '@/lib/engagement/respond';
import { allowWrite } from '@/lib/engagement/throttle';
import { isBot, quarterHour, utcDay, viewerHash } from '@/lib/engagement/visitor';
import { authEnv } from '@/lib/env';
import { isProductionDeployment } from '@/lib/newsletter/send';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Counts a view of a clip or a post, `{ kind, id }`, and answers with the
 * item's counts — so a page that shows its numbers makes one request, not two.
 * A still's view answers with nothing: the lightbox already has the wall's
 * likes, and a still's view count is the admin's alone (see VIEWABLE).
 *
 * The answer is the same whether or not a view was recorded, and there are
 * several reasons one is not:
 * - Outside production. Development and previews share production's database,
 *   and every reload while working on a page would otherwise count.
 * - The admin, signed in or on a browser they have signed in on: see isUncounted.
 * - A self-announced bot, or an address past its budget.
 */
export async function POST(request: NextRequest) {
  const parsed = viewSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: 'Unknown item' }, 400);

  const target = parsed.data;
  const address = clientKey(request.headers);
  const userAgent = request.headers.get('user-agent');

  try {
    const uncounted = await isUncounted(request);
    // Cheapest first: the target check is a query, and should not be spent on a
    // request already turned away. Uncounted comes before the throttle, so the
    // admin's browsing does not use up the budget of others at their address.
    const record =
      isProductionDeployment() &&
      !isBot(userAgent) &&
      !uncounted &&
      allowWrite('view', address) &&
      (await isPublicTarget(target));

    if (record) {
      const now = new Date();
      const day = utcDay(now);
      const visitor = viewerHash(authEnv().SESSION_SECRET, day, address, userAgent ?? '');
      await recordView(target, day, quarterHour(now), visitor);
    }

    if (target.kind === 'stills') return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
    return json({ ...(await countsFor(target, visitorKey(request))), uncounted });
  } catch (cause) {
    return failed('view', cause);
  }
}

'use server';

import { cookies } from 'next/headers';
import { isAuthenticated } from '@/lib/auth/guard';
import { UNCOUNTED_COOKIE, UNCOUNTED_COOKIE_OPTIONS } from '@/lib/engagement/uncounted';

/**
 * Leaves this browser out of the numbers, or lets it back in. Changing a cookie
 * re-renders the page the action was called from, so nothing is revalidated.
 */
export async function setUncounted(uncounted: boolean): Promise<void> {
  if (!(await isAuthenticated())) return;
  const store = await cookies();
  if (uncounted) store.set(UNCOUNTED_COOKIE, '1', UNCOUNTED_COOKIE_OPTIONS);
  else store.delete(UNCOUNTED_COOKIE);
}

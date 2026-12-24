/**
 * Marks a browser as the owner's own, so its views and likes are left out of the
 * numbers. The session alone could not say so: it lasts a week, and from then on
 * the same person on the same phone would have been a reader. Set by signing in
 * and kept through signing out; the Engagement page can take it off again.
 *
 * Not a secret and grants nothing: forging it only stops the forger counting.
 */
export const UNCOUNTED_COOKIE = 'portfolio_uncounted';

/** Renewed by every sign-in, so in practice it lasts as long as the browser is used for this. */
export const UNCOUNTED_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: 60 * 60 * 24 * 365,
} as const;

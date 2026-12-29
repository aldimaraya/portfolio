/**
 * The signup flow's timings.
 *
 * There is no send schedule: the admin sends each newsletter by hand. A daily
 * Vercel cron used to send a batch once it had been quiet for twelve hours, but
 * Hobby fires a daily cron anywhere in its hour, and in practice hours outside
 * it, so the admin could never be told when an email would go out — and the
 * newsletter was mostly sent by hand anyway.
 */

/** How soon the confirmation email may be sent again to the same address. */
export const CONFIRM_RESEND_MS = 10 * 60 * 1000;

/** How long an unconfirmed signup is kept before a later signup deletes it. */
export const UNCONFIRMED_TTL_MS = 7 * 24 * 60 * 60 * 1000;

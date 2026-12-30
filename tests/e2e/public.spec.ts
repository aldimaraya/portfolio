import { test, expect } from '@playwright/test';

/**
 * Smoke coverage for the public site. Deliberately independent of what is in the
 * database: these run against the live Neon instance, so anything asserting a
 * particular photo or post would start failing the next time content changes.
 */

test('the root is a home page that leads on to each surface', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/$/);
  // Each section's way on is only drawn when that surface has content, so this
  // asserts the newsletter signup, which is always there, and nothing else.
  await expect(page.getByRole('region', { name: 'Newsletter' }).getByRole('textbox')).toBeVisible();
});

test('the three public tabs are navigable, and back again', async ({ page }) => {
  await page.goto('/photos');

  // exact, because the wordmark link's accessible name is the site name plus the
  // tagline, and a substring match on a tab label can find that too.
  await page.getByRole('link', { name: 'Films', exact: true }).click();
  await expect(page).toHaveURL(/\/films$/);

  await page.getByRole('link', { name: 'Journal', exact: true }).click();
  await expect(page).toHaveURL(/\/journal$/);

  await page.getByRole('link', { name: 'Photos', exact: true }).click();
  await expect(page).toHaveURL(/\/photos$/);
});

test('the wordmark returns home from a sub-page', async ({ page }) => {
  await page.goto('/journal');
  // The wordmark's text is SITE_NAME in src/lib/site.ts. Off the home page it
  // is a link, not the page's heading — that is the page's own (see Header).
  await page.getByRole('link', { name: 'Aldi Maraya', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('the active tab is marked for assistive tech', async ({ page }) => {
  await page.goto('/films');
  await expect(page.locator('a[aria-current="page"]')).toHaveText('Films');
});

test('the admin area is not linked from the public site', async ({ page }) => {
  for (const path of ['/', '/photos', '/films', '/journal']) {
    await page.goto(path);
    await expect(page.locator('a[href^="/admin"]')).toHaveCount(0);
  }
});

test('a clip on the roll opens its own page, and comes back', async ({ page }) => {
  await page.goto('/films');

  const rows = page.locator('ul a[href^="/films/"]');
  if ((await rows.count()) === 0) test.skip(true, 'No clips on the roll');

  await rows.first().click();
  await expect(page).toHaveURL(/\/films\/[^/]+$/);

  // The clip is there and addressable. Whether it is *running* is deliberately
  // not asserted: autoplay is a request every browser is free to refuse, and
  // headless Chromium does refuse it, so a test that demanded playback would be
  // testing the runner's policy rather than the page. What must hold either way
  // is that the visitor can start it — the control is there when it was refused
  // and gone once it is running.
  await expect(page.locator('video')).toHaveCount(1);
  const stage = page.locator('.clip-stage');
  const playing = (await stage.getAttribute('data-playing')) === 'true';
  await expect(page.getByRole('button', { name: /^Play / })).toHaveCount(playing ? 0 : 1);

  // Named for the clip's roll, and back to that roll rather than the page's top.
  await page.getByRole('link', { name: /^← Roll [A-Z]/ }).click();
  await expect(page).toHaveURL(/\/films#roll-[a-z]$/);
  await expect(page.locator(new URL(page.url()).hash)).toBeInViewport();
});

// Safari fires `play` then `pause` for an autoplay it refuses, and drops the
// native poster as it does. Reading that as "started" once left visitors from a
// shared link on a black first frame with no play button.
test('a refused autoplay leaves the cover and the play button up', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = function () {
      this.dispatchEvent(new Event('play'));
      this.dispatchEvent(new Event('pause'));
      this.dataset.refused = 'true';
      return Promise.reject(new DOMException('Refused', 'NotAllowedError'));
    };
  });
  await page.goto('/films');

  const rows = page.locator('ul a[href^="/films/"]');
  if ((await rows.count()) === 0) test.skip(true, 'No clips on the roll');

  // A fresh load, as from a shared link, rather than a click through the site.
  await page.goto((await rows.first().getAttribute('href'))!);
  await expect(page.locator('video[data-refused]')).toHaveCount(1);
  const cover = page.getByRole('button', { name: /^Play / });
  await expect(cover).toBeVisible();
  await expect(cover.locator('img')).toBeVisible();
});

test('a clip that fails to load says so, and can be retried', async ({ page }) => {
  await page.goto('/films');
  const rows = page.locator('ul a[href^="/films/"]');
  if ((await rows.count()) === 0) test.skip(true, 'No clips on the roll');
  const href = (await rows.first().getAttribute('href'))!;

  // By extension, not resource type: the poster comes from the same host.
  const clips = /\.(mp4|mov|webm|m4v)(\?|$)/i;
  let requests = 0;
  await page.route(clips, (route) => {
    requests += 1;
    return route.abort();
  });
  await page.goto(href);
  const cover = page.getByRole('button', { name: /^Play / });
  await expect(cover).toBeVisible();
  // The failure can land before hydration; pressing reports it either way.
  await expect.poll(() => requests).toBeGreaterThan(0);
  await cover.click();
  await expect(cover.getByText(/Could not load/)).toBeVisible();

  await page.unroute(clips);
  await cover.click();
  await expect(cover).toHaveCount(0);
  await expect(page.locator('video')).toBeFocused();
});

test('without scripting the clip keeps its native controls', async ({ browser, page }) => {
  await page.goto('/films');
  const rows = page.locator('ul a[href^="/films/"]');
  if ((await rows.count()) === 0) test.skip(true, 'No clips on the roll');
  const url = new URL((await rows.first().getAttribute('href'))!, page.url()).href;

  const context = await browser.newContext({ javaScriptEnabled: false });
  const plain = await context.newPage();
  await plain.goto(url);
  await expect(plain.locator('video[controls]')).toHaveCount(1);
  await expect(plain.locator('.clip-cover')).toBeHidden();
  await context.close();
});

test('a clip can be liked, and the like taken back', async ({ page }) => {
  await page.goto('/films');

  const rows = page.locator('ul a[href^="/films/"]');
  if ((await rows.count()) === 0) test.skip(true, 'No clips on the roll');

  await rows.first().click();
  await expect(page).toHaveURL(/\/films\/[^/]+$/);

  // Disabled until the counts arrive after hydration, so this is also the check
  // that they do. A fresh browser context has no visitor cookie, so it starts
  // unliked whatever anyone else has done.
  const like = page.getByRole('button', { name: /^Like/ });
  await expect(like).toBeEnabled();
  await expect(like).toHaveAttribute('aria-pressed', 'false');

  // Round trip, and it must end where it started: this runs against the live
  // database, so a like left behind would be a real one.
  const saved = page.waitForResponse((response) => response.url().endsWith('/api/engagement/like'));
  await like.click();
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  expect((await saved).ok()).toBe(true);

  const removed = page.waitForResponse((response) => response.url().endsWith('/api/engagement/like'));
  await like.click();
  await expect(like).toHaveAttribute('aria-pressed', 'false');
  expect((await removed).ok()).toBe(true);
});

test('an unknown clip id is a 404', async ({ page }) => {
  const response = await page.goto('/films/no-such-clip-exists');
  expect(response?.status()).toBe(404);
});

// The sections were /stills and /motion until November 2026, and every newsletter
// sent before then links there — /stills?batch=… narrows the wall to one batch,
// so losing the query would land a reader on the whole wall instead.
test('the old section URLs redirect permanently, query intact', async ({ request }) => {
  const cases = [
    ['/stills?batch=a,b&photo=p0', '/photos?batch=a%2Cb&photo=p0'],
    ['/motion', '/films'],
    ['/motion/some-clip', '/films/some-clip'],
  ];
  for (const [from, to] of cases) {
    const response = await request.get(from, { maxRedirects: 0 });
    expect(response.status(), from).toBe(308);
    const location = new URL(response.headers()['location'], 'http://x');
    expect(location.pathname + location.search, from).toBe(to);
  }
});

test('an unknown journal slug is a 404', async ({ page }) => {
  const response = await page.goto('/journal/no-such-post-exists');
  expect(response?.status()).toBe(404);
});

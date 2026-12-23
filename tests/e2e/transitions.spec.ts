import { test, expect, type Locator, type Page } from '@playwright/test';

/**
 * The page transition, asserted through what the browser actually computed
 * rather than the presence of a class name — a class proves the markup, not that
 * any animation is attached to it.
 */

function animationOf(page: Page) {
  return page.locator('.page-enter').first().evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      name: style.animationName,
      duration: style.animationDuration,
      fill: style.animationFillMode,
    };
  });
}

/**
 * The entry cascade is held until the surface's images have landed (see
 * useAssetsReady), and while it is held the animation is removed outright —
 * which resets animation-delay to 0s. Any assertion about the stagger therefore
 * has to wait for the gate to open, or it is racing the CDN and will read the
 * held values on a slow run.
 */
async function waitForAssets(page: Page) {
  await expect(page.locator('[data-assets-loading="true"]')).toHaveCount(0, { timeout: 15000 });
}

/**
 * Skips when the page has none of these, having given them time to arrive. The
 * walls are drawn after hydration, so counting straight after goto can find
 * nothing on a full page — and a test that skips for that looks the same as one
 * with nothing to test.
 */
async function skipIfNone(items: Locator, why: string) {
  const found = await items
    .first()
    .waitFor({ state: 'attached', timeout: 5000 })
    .then(() => true, () => false);
  if (!found) test.skip(true, why);
}

test('public pages animate in', async ({ page }) => {
  await page.goto('/photos');
  expect(await animationOf(page)).toMatchObject({
    name: 'page-enter',
    // Kept short deliberately — this animation is on the critical path of every
    // navigation, so a regression that lengthens it is a regression in how fast
    // the site feels, not a cosmetic change.
    duration: '0.15s',
  });
});

test('the header sits outside the transition', async ({ page }) => {
  await page.goto('/photos');
  // Chrome that re-animates on every navigation reads as a full page reload.
  const headerInside = await page.locator('.page-enter header').count();
  expect(headerInside).toBe(0);
});

/** Every page animation a tab click sets off, in order, with the page it ran on. */
async function pageSwap(page: Page) {
  await page.goto('/photos');
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { __swap: seen });
    document.addEventListener('animationstart', (event) => {
      const element = event.target as Element;
      if (!element.matches('.page-enter')) return;
      const { animationDuration } = getComputedStyle(element);
      seen.push(`${window.location.pathname} ${event.animationName} ${animationDuration}`);
    });
  });
  await page.getByRole('link', { name: 'Journal', exact: true }).click();
  await expect(page).toHaveURL(/\/journal$/);
  await page.waitForTimeout(600);
  // Twice, because the second page to leave is one that arrived this way.
  await page.getByRole('link', { name: 'Films', exact: true }).click();
  await expect(page).toHaveURL(/\/films$/);
  await page.waitForTimeout(600);
  return page.evaluate(() => (window as unknown as { __swap: string[] }).__swap);
}

test('on a phone the old page fades out before the new one rises in', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await pageSwap(page)).toEqual([
    '/photos page-leave 0.14s',
    '/journal page-enter 0.3s',
    '/journal page-leave 0.14s',
    '/films page-enter 0.3s',
  ]);
  await expect(page.locator('.page-enter')).toHaveCSS('opacity', '1');
});

test('on a wide window the page change has no exit', async ({ page }) => {
  expect(await pageSwap(page)).toEqual(['/journal page-enter 0.15s', '/films page-enter 0.15s']);
});

test('going back during the fade cancels the tap', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/newsletter');
  await page.getByRole('link', { name: 'Photos', exact: true }).click();
  await expect(page).toHaveURL(/\/photos$/);
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('header a[href="/journal"]')?.click();
    window.history.back();
  });
  await expect(page).toHaveURL(/\/newsletter$/);
  await page.waitForTimeout(1000);
  await expect(page).toHaveURL(/\/newsletter$/);
  await expect(page.locator('.page-enter')).toHaveCSS('opacity', '1');
});

test('a second tap during the fade is the one followed', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/photos');
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('header a[href="/films"]')?.click();
    document.querySelector<HTMLElement>('header a[href="/journal"]')?.click();
  });
  await expect(page).toHaveURL(/\/journal$/);
  await page.waitForTimeout(600);
  await expect(page).toHaveURL(/\/journal$/);
});

// 1200 is well down the wall; 100 leaves the content's top on screen, which is
// where Next decides there is nothing to scroll.
for (const from of [1200, 100]) {
  test(`a page opened from ${from}px down the last one starts at its top`, async ({ page }) => {
    // Smooth scrolling is part of what broke this, and `reduce` turns it off.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/photos');
    await waitForAssets(page);
    await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), from);
    expect(await page.evaluate(() => window.scrollY)).toBe(from);

    // Clicked from script: Playwright would scroll the header into view first.
    await page
      .getByRole('link', { name: 'Journal', exact: true })
      .evaluate((link: HTMLElement) => link.click());
    await expect(page).toHaveURL(/\/journal$/);
    await page.waitForTimeout(900);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    // And going back returns to the place that was left.
    await page.goBack();
    await expect(page).toHaveURL(/\/photos$/);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(from);
  });
}

test('it settles to no transform, leaving sticky positioning intact', async ({ page }) => {
  await page.goto('/films');

  const transform = await page
    .locator('.page-enter')
    .first()
    .evaluate(async (element) => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      return getComputedStyle(element).transform;
    });

  // A lingering transform of any value makes this the containing block for
  // fixed descendants — including an identity matrix, which is what a `forwards`
  // fill leaves behind even when the last keyframe says `transform: none`.
  expect(transform).toBe('none');
});

/**
 * The roll's transport is driven by the page's own scrolling, so a roll short
 * enough to fit the window has nothing to report and correctly holds still. That
 * is the design, not a break — but it also makes every assertion below pass
 * vacuously, so these tests say so out loud rather than quietly proving nothing.
 * A viewport short enough to force the scroll is the honest way to test it.
 */
async function openScrollableRoll(page: import('@playwright/test').Page) {
  await page.setViewportSize({ width: 900, height: 400 });
  await page.goto('/films');

  await skipIfNone(page.locator('.spool-head'), 'No clips on the roll');

  const scrollable = await page.evaluate(
    () => document.documentElement.scrollHeight > window.innerHeight + 100,
  );
  if (!scrollable) test.skip(true, 'The roll fits the window, so nothing transports');

  // Rows are measured by some of these, and one still drifting into place reads
  // as a page that scrolled by the wrong amount.
  await waitForAssets(page);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.getAnimations().filter((animation) => {
            const target = (animation.effect as KeyframeEffect | null)?.target;
            return animation.playState === 'running' && target?.matches('.page-enter, .stagger-in');
          }).length,
      ),
    )
    .toBe(0);
}

/**
 * The spool on the tallest roll, and that roll's rail. There is a spool per roll
 * and which rolls exist is content, so the one with most room to scroll is asked
 * for rather than the first.
 */
async function tallestRoll(page: Page) {
  const heads = page.locator('.spool-head');
  const heights = await heads.evaluateAll((nodes) =>
    nodes.map((node) => node.parentElement!.getBoundingClientRect().height),
  );
  const tallest = Math.max(...heights);
  return { head: heads.nth(heights.indexOf(tallest)), height: tallest };
}

test('the projector head stays with the roll as it scrolls', async ({ page }) => {
  await openScrollableRoll(page);
  const { head, height } = await tallestRoll(page);
  if (height < 300) test.skip(true, 'No roll is tall enough to run past its head');

  // Measured from inside the roll both times: from the top of the page it would
  // only catch the head travelling to its stuck position, which is the behaviour
  // rather than a break, and past the roll's end it rightly leaves with it.
  const into = (pixels: number) =>
    head.evaluate((node, by) => {
      const top = node.parentElement!.getBoundingClientRect().top + window.scrollY;
      window.scrollTo({ top: top + by, behavior: 'instant' });
      // Its centre: the head turns as it scrolls, which grows and shrinks its box.
      const box = node.getBoundingClientRect();
      return box.top + box.height / 2;
    }, pixels);

  // It must hold its place in the viewport as the film runs on past.
  const stuck = await into(60);
  expect(Math.abs((await into(200)) - stuck)).toBeLessThan(1);
});

test('the transport turns with the scroll rather than under its own power', async ({ page }) => {
  // Stated rather than inherited: under `reduce` the transport is deliberately
  // dead, so on a machine with the preference set this would otherwise fail for
  // the one reason that is not a bug. The reduced case is covered below.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openScrollableRoll(page);

  const { head } = await tallestRoll(page);
  const turn = () => head.evaluate((node) => getComputedStyle(node).transform);

  // Parked while the page is: the whole point of driving this from scrollY
  // rather than a keyframe loop is that a page nobody is reading holds still.
  const atRest = await turn();
  await page.waitForTimeout(400);
  expect(await turn()).toBe(atRest);

  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(300);
  expect(await turn()).not.toBe(atRest);
});

test('the roll scrolls the page itself, and does not drive it', async ({ page }) => {
  // The regression this guards is the old strip's: scroll was mapped onto a
  // translateY inside a sticky viewport, so a wheel gesture moved the film
  // instead of the page — which is what read as broken on a phone.
  await openScrollableRoll(page);

  const rows = page.locator('ul a[href^="/films/"]');
  const before = await rows.first().boundingBox();
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(300);
  const after = await rows.first().boundingBox();

  // The first row travels with the page, one wheel-pixel per page-pixel.
  const travelled = (before?.y ?? 0) - (after?.y ?? 0);
  const scrolled = await page.evaluate(() => window.scrollY);
  expect(Math.abs(travelled - scrolled)).toBeLessThan(4);
});

test.describe('the stills wall', () => {
  test('staggers each frame in, capped so the wall never crawls', async ({ page }) => {
    await page.goto('/photos');

    const items = page.locator('.stagger-in');
    await skipIfNone(items, 'No photos on the wall');
    const count = await items.count();
    await waitForAssets(page);

    const delays = await items.evaluateAll((nodes) =>
      nodes.map((node) => getComputedStyle(node).animationDelay),
    );

    expect(delays[0]).toBe('0s');
    if (count > 1) expect(delays[1]).toBe('0.045s');

    // Nothing waits longer than the cap, however many photos are on the wall.
    for (const delay of delays) {
      expect(Number.parseFloat(delay)).toBeLessThanOrEqual(0.22);
    }
  });

  test('every frame settles to no transform', async ({ page }) => {
    await page.goto('/photos');
    const items = page.locator('.stagger-in');
    await skipIfNone(items, 'No photos on the wall');
    await waitForAssets(page);

    await page.waitForTimeout(1200);
    const transforms = await items.evaluateAll((nodes) =>
      nodes.map((node) => getComputedStyle(node).transform),
    );
    expect(transforms.every((transform) => transform === 'none')).toBe(true);
  });
});

test.describe('scroll reveal', () => {
  test('holds back frames below the fold, and releases them on scroll', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 });
    await page.goto('/photos');

    // The hold is applied by an effect, so it does not exist at first paint —
    // counting immediately after goto reads zero and skips the whole test.
    const pending = page.locator('.stagger-in[data-pending="true"]');
    await expect.poll(async () => pending.count(), { timeout: 5000 }).toBeGreaterThan(0);
    const held = await pending.count();

    // Anything already on screen keeps its entry stagger — only what is out of
    // sight waits, or the first paint would blink out to be revealed again.
    const firstItem = page.locator('.stagger-in').first();
    expect(await firstItem.getAttribute('data-pending')).toBeNull();

    await page.mouse.wheel(0, 2000);
    await expect
      .poll(async () => pending.count(), { timeout: 5000 })
      .toBeLessThan(held);
  });

  test('a revealed frame ends up fully visible', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 });
    await page.goto('/photos');

    const pending = page.locator('.stagger-in[data-pending="true"]');
    await expect.poll(async () => pending.count(), { timeout: 5000 }).toBeGreaterThan(0);
    // By id, because the locator above stops matching it once it is revealed.
    const id = await pending.first().getAttribute('data-photo-id');
    const frame = page.locator(`[data-photo-id="${id}"]`);

    await frame.scrollIntoViewIfNeeded();
    await expect(frame).not.toHaveAttribute('data-pending');
    await expect(frame).toHaveCSS('opacity', '1');
  });
});

test.describe('filtering the wall', () => {
  test('surviving frames slide to their new places', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 1400, height: 1000 });
    await page.goto('/photos');
    await waitForAssets(page);
    await page.waitForTimeout(800);

    const facets = page.locator('main button[aria-haspopup="dialog"]:visible');
    await skipIfNone(facets, 'No filters available');
    await facets.first().click();
    const panel = page.getByRole('dialog', { name: /^Filter by/ });
    // Commonest first, so what is picked leaves plenty of frames to slide.
    await panel.getByRole('button', { name: 'Most', exact: true }).click();
    const values = panel.locator('button[aria-pressed="false"]:enabled:has([title])');
    if ((await values.count()) < 2) test.skip(true, 'Nothing to narrow the wall by');

    // Counted every frame: the re-flow is a few hundred milliseconds long, and a
    // single reading could land after it finished. Script animations only — the
    // re-flow is one, where a frame's entry and reveal are CSS animations.
    await page.evaluate(() => {
      const w = window as unknown as { __peak: number };
      w.__peak = 0;
      let frames = 0;
      const tick = () => {
        const sliding = [...document.querySelectorAll('.stagger-in')].filter((node) =>
          node.getAnimations().some((animation) => !(animation instanceof CSSAnimation)),
        ).length;
        w.__peak = Math.max(w.__peak, sliding);
        if (++frames < 90) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });

    await values.first().click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __peak: number }).__peak))
      .toBeGreaterThan(1);
  });
});

test.describe('the lightbox', () => {
  test('grows out of the frame that was clicked', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/photos');
    await waitForAssets(page);
    const first = page.locator('[data-photo-id]').first();
    await skipIfNone(first, 'No photos on the wall');

    await first.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    // Set only when there was a frame to grow from. The overlay then fades just
    // its backdrop, because the photo is carrying the motion itself.
    await expect(dialog).toHaveAttribute('data-flip', 'true');
    await expect(dialog).toHaveCSS('animation-name', 'lightbox-backdrop-in');
  });

  test('plays its exit before unmounting rather than vanishing', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/photos');
    await waitForAssets(page);
    const first = page.locator('[data-photo-id]').first();
    await skipIfNone(first, 'No photos on the wall');

    await first.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    await page.keyboard.press('Escape');

    // Still on screen, now running the exit — the overlay has to outlive the
    // decision to close or there is nothing left to animate.
    await expect(dialog).toHaveAttribute('data-closing', 'true');
    expect(await dialog.evaluate((node) => getComputedStyle(node).animationName)).toBe(
      'lightbox-fade-out',
    );

    // And then it really does go, rather than being left behind mid-fade.
    await expect(dialog).toHaveCount(0, { timeout: 5000 });
  });

  test('closing restores scrolling behind it', async ({ page }) => {
    await page.goto('/photos');
    const first = page.locator('.stagger-in').first();
    await skipIfNone(first, 'No photos on the wall');

    await first.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 5000 });

    expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
  });
});

test.describe('a photo opened from a link', () => {
  test('fills the window from its first frame', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.evaluate(() => {
      const widths: number[] = [];
      Object.assign(window, { __widths: widths });
      const tick = () => {
        const dialog = document.querySelector<HTMLElement>('.lightbox');
        // Layout width, which the lightbox's own scale-in does not touch.
        if (dialog) widths.push(dialog.offsetWidth);
        if (widths.length < 30) requestAnimationFrame(tick);
      };
      tick();
    });
    const link = page.locator('main a[href*="photo="]').first();
    await skipIfNone(link, 'No photos on the home page');
    await link.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.waitForTimeout(800);
    const widths = await page.evaluate(
      () => (window as unknown as { __widths: number[] }).__widths,
    );
    expect([...new Set(widths)]).toEqual([390]);
  });

  test('opens without the page erroring', async ({ page }) => {
    await page.goto('/photos');
    const frames = page.locator('[data-photo-id]');
    await skipIfNone(frames, 'No photos on the wall');
    const id = await frames.first().getAttribute('data-photo-id');

    // React recovers from a failed server render by starting over in the
    // browser, so the photo opens either way and only the error gives it away.
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`/photos?photo=${id}`);
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(errors).toEqual([]);
  });

  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    test(`closes onto its place on the wall without a jump (${reducedMotion})`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/photos');
      const frames = page.locator('[data-photo-id]');
      await skipIfNone(frames, 'No photos on the wall');
      if ((await frames.count()) < 12) test.skip(true, 'Not enough photos to scroll past');
      const id = await frames.nth(11).getAttribute('data-photo-id');

      await page.goto(`/photos?photo=${id}`);
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.waitForTimeout(1200);

      // Every frame from the dismissal on: the jump came as the fade ended, so a
      // reading taken once it had settled would look right either way.
      await page.evaluate(() => {
        const positions: number[] = [];
        Object.assign(window, { __positions: positions });
        const tick = () => {
          positions.push(Math.round(window.scrollY));
          if (positions.length < 60) requestAnimationFrame(tick);
        };
        tick();
      });
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.waitForTimeout(1000);

      const positions = await page.evaluate(
        () => (window as unknown as { __positions: number[] }).__positions,
      );
      expect([...new Set(positions)]).toHaveLength(1);
      expect(positions[0]).toBeGreaterThan(0);
      await expect(page.locator(`[data-photo-id="${id}"]`)).toBeInViewport();
    });
  }
});

test.describe('the film strip', () => {
  test('staggers its frames like the wall', async ({ page }) => {
    await page.goto('/films');

    const frames = page.locator('.stagger-in');
    await skipIfNone(frames, 'No clips');
    const count = await frames.count();
    await waitForAssets(page);

    const delays = await frames.evaluateAll((nodes) =>
      nodes.map((node) => getComputedStyle(node).animationDelay),
    );
    expect(delays[0]).toBe('0s');
    if (count > 1) expect(delays[1]).toBe('0.045s');
  });
});

test.describe('the tab underline', () => {
  test('sits under the active tab', async ({ page }) => {
    await page.goto('/films');

    const bar = page.getByTestId('tab-underline');
    const tab = page.getByRole('link', { name: 'Films', exact: true });
    const barBox = await bar.boundingBox();
    const tabBox = await tab.boundingBox();

    expect(Math.abs((barBox?.x ?? 0) - (tabBox?.x ?? 0))).toBeLessThan(2);
    expect(Math.abs((barBox?.width ?? 0) - (tabBox?.width ?? 0))).toBeLessThan(2);
  });

  test('slides to the next tab rather than jumping', async ({ page }) => {
    await page.goto('/photos');

    // Sampled every frame from inside the page rather than polled from the test:
    // a fixed delay races the dev server's navigation, and arriving late looks
    // exactly like a jump. The bar survives navigation — the header sits outside
    // the page transition — so one element can be watched throughout.
    // The bar only exists once the measuring effect has run, so wait for it
    // before sampling — and re-query each frame rather than closing over the
    // node, so a remount would show up as missing samples instead of stale ones.
    await page.getByTestId('tab-underline').waitFor();
    await page.evaluate(() => {
      const samples: number[] = [];
      Object.assign(window, { __barSamples: samples });
      let frames = 0;
      const tick = () => {
        const bar = document.querySelector('[data-testid="tab-underline"]');
        if (bar) samples.push(bar.getBoundingClientRect().x);
        if (++frames < 150) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });

    await page.getByRole('link', { name: 'Journal', exact: true }).click();
    await expect(page).toHaveURL(/\/journal$/);
    await page.waitForTimeout(700);

    const samples: number[] = await page.evaluate(
      () => (window as unknown as { __barSamples: number[] }).__barSamples,
    );
    const distinct = [...new Set(samples.map((x) => Math.round(x)))];

    // A jump produces two positions, start and end. Travelling produces a run of
    // them; 300ms at 60fps leaves plenty of room above this floor.
    expect(distinct.length).toBeGreaterThan(4);
    expect(distinct.at(-1)).toBeGreaterThan(distinct[0]);
  });
});

test.describe('reduced motion', () => {
  // emulateMedia per test rather than `test.use({ reducedMotion })` at describe
  // level, which did not reach the page here — matchMedia still reported
  // no-preference, and every assertion below would have passed vacuously
  // against the ordinary animation.
  test('drops the drift but keeps a short dissolve', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/photos');
    expect(await animationOf(page)).toMatchObject({
      name: 'page-fade',
      duration: '0.12s',
    });
  });

  test('fades the phone page change without moving it', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await pageSwap(page)).toEqual([
      '/photos page-leave 0.14s',
      '/journal page-fade 0.3s',
      '/journal page-leave 0.14s',
      '/films page-fade 0.3s',
    ]);
  });

  test('flattens the wall stagger', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/photos');

    const items = page.locator('.stagger-in');
    await skipIfNone(items, 'No photos on the wall');

    const delays = await items.evaluateAll((nodes) =>
      nodes.map((node) => getComputedStyle(node).animationDelay),
    );
    // Arrival spread over half a second is motion in its own right.
    expect(delays.every((delay) => delay === '0s')).toBe(true);
  });

  test('never hides a frame behind the scroll', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 600 });
    await page.goto('/photos');
    await page.waitForTimeout(300);

    // Withholding content until it is scrolled to is motion in its own right,
    // so the whole wall arrives at once.
    await expect(page.locator('.stagger-in[data-pending="true"]')).toHaveCount(0);
  });

  test('drops the underline slide and the row shift', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/photos');

    const barTransition = await page
      .getByTestId('tab-underline')
      .evaluate((node) => getComputedStyle(node).transitionDuration);
    expect(['0s', '']).toContain(barTransition);
  });

  test('parks the projector instead of slowing it', async ({ page }) => {
    // The site's rule for this preference is off, not gentler. The transport
    // keeps writing its properties — a preference toggled mid-session must not
    // leave a half-turned spool behind — so the CSS has to beat them.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openScrollableRoll(page);

    const { head } = await tallestRoll(page);
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(300);
    expect(await head.evaluate((node) => getComputedStyle(node).transform)).toBe('none');
  });

  test('still suppresses the looping sprite previews', async ({ page }) => {
    // Guards the pre-existing rule at the same time: both live in one media
    // query, so a careless edit to either can silently drop the other.
    // The strip only mounts once a preview is asked for, and never under this
    // preference — so it is fetched first, and the preference turned on after,
    // as it would be by someone changing it mid-visit.
    await page.goto('/films');
    const row = page.locator('.sprite-window').first();
    await skipIfNone(row, 'No clips to preview');
    await row.hover();
    const strip = row.locator('.sprite-strip');
    await expect(strip).toHaveCount(1);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await strip.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
  });

  test('never fetches a sprite sheet it would not play', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/films');
    const row = page.locator('.sprite-window').first();
    await skipIfNone(row, 'No clips to preview');
    await row.hover();
    await expect(row).toHaveAttribute('data-active', 'true');
    await expect(page.locator('.sprite-strip')).toHaveCount(0);
  });
});

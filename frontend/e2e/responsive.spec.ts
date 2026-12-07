import { expect, test, type Page } from '@playwright/test';

const WIDTHS = [375, 768, 1280] as const;

const PUBLIC_ROUTES = ['/', '/login', '/register', '/status', '/missing-route-404'] as const;

const AUTH_ROUTES = [
  '/dashboard',
  '/chat',
  '/vehicles',
  '/vehicles/alcazar',
  '/compare',
  '/finder',
  '/garage',
  '/documents',
  '/analytics',
  '/test-lab',
  '/history',
  '/profile',
] as const;

async function verifyRouteLayout(page: Page, route: string, width: number) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  const onConsole = (msg: { type: () => string; text: () => string }) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  };
  const onPageError = (err: Error) => {
    pageErrors.push(err.message);
  };

  page.on('console', onConsole);
  page.on('pageerror', onPageError);

  try {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(route, { waitUntil: 'networkidle' });
    await page.waitForSelector('h1', { state: 'visible', timeout: 15_000 });

    const dimensions = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));

    expect(
      dimensions.scrollWidth,
      `Horizontal overflow on ${route} at ${width}px (scrollWidth=${dimensions.scrollWidth}, clientWidth=${dimensions.clientWidth})`,
    ).toBeLessThanOrEqual(dimensions.clientWidth);

    const h1Visible = await page.locator('h1').first().isVisible();
    expect(h1Visible, `Expected visible h1 on ${route} at ${width}px`).toBe(true);

    expect(pageErrors, `Uncaught pageerror on ${route} at ${width}px`).toEqual([]);
    expect(consoleErrors, `Console error on ${route} at ${width}px`).toEqual([]);
  } finally {
    page.off('console', onConsole);
    page.off('pageerror', onPageError);
  }
}

test.describe('Responsive layout checks (375, 768, 1280)', () => {
  for (const width of WIDTHS) {
    for (const route of PUBLIC_ROUTES) {
      test(`public ${route} renders cleanly at ${width}px`, async ({ page }) => {
        await verifyRouteLayout(page, route, width);
      });
    }
  }

  test('authenticated workspace routes render without overflow when credentials are provided', async ({
    page,
  }) => {
    const email = process.env.E2E_EMAIL?.trim();
    const password = process.env.E2E_PASSWORD?.trim();

    if (!email || !password) {
      console.log(
        '[responsive] Skipping authenticated routes: E2E_EMAIL and E2E_PASSWORD are not set.',
      );
      return;
    }

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/login', { waitUntil: 'networkidle' });
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForURL('**/dashboard', { timeout: 20_000 });

    for (const width of WIDTHS) {
      for (const route of AUTH_ROUTES) {
        await verifyRouteLayout(page, route, width);
      }
    }
  });
});

import { expect, test, type Page } from '@playwright/test';

const WIDTHS = [320, 375, 425, 768, 1024, 1280, 1440, 1920] as const;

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
    if (route === '/status') {
      await page.route('**/api/health', async (requestRoute) => {
        if (requestRoute.request().method() === 'OPTIONS') {
          await requestRoute.fulfill({
            status: 204,
            headers: {
              'access-control-allow-origin': '*',
              'access-control-allow-methods': 'GET, OPTIONS',
              'access-control-allow-headers': 'Accept, Content-Type',
            },
          });
          return;
        }
        await requestRoute.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify({
            success: true,
            data: {
              status: 'ok',
              service: 'DriveWise API',
              version: 'test',
              uptimeSeconds: 1,
              timestamp: '2026-12-07T00:00:00.000Z',
              environment: 'test',
            },
          }),
        });
      });
    }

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

    if (route === '/') {
      const heroImage = page.locator('[data-testid="hero-photo"] img').first();
      await expect(heroImage).toBeVisible();
      const imageLayout = await heroImage.evaluate((image: HTMLImageElement) => ({
        naturalRatio: image.naturalWidth / image.naturalHeight,
        declaredRatio: Number(image.getAttribute('width')) / Number(image.getAttribute('height')),
        objectFit: getComputedStyle(image).objectFit,
      }));
      expect(Math.abs(imageLayout.naturalRatio - imageLayout.declaredRatio)).toBeLessThan(0.01);
      expect(imageLayout.objectFit).toBe('contain');

      const caption = page.getByTestId('hero-photo-caption');
      await expect(caption).toBeVisible();
      const captionFits = await caption.evaluate(
        (element: HTMLElement) => element.scrollWidth <= element.clientWidth,
      );
      expect(captionFits, `Hero caption clipped at ${width}px`).toBe(true);
    }

    const h1Visible = await page.locator('h1').first().isVisible();
    expect(h1Visible, `Expected visible h1 on ${route} at ${width}px`).toBe(true);

    expect(pageErrors, `Uncaught pageerror on ${route} at ${width}px`).toEqual([]);
    expect(consoleErrors, `Console error on ${route} at ${width}px`).toEqual([]);
  } finally {
    page.off('console', onConsole);
    page.off('pageerror', onPageError);
  }
}

test.describe('Responsive layout checks (320 through 1920)', () => {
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

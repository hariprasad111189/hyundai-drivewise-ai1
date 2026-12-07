import { expect, test } from '@playwright/test';

const RUN_FULL = process.env.E2E_RUN_FULL === '1';
const E2E_EMAIL = process.env.E2E_EMAIL;
const E2E_PASSWORD = process.env.E2E_PASSWORD;
const E2E_BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:5173';

test.describe('Full authenticated DriveWise user journey', () => {
  test.skip(
    !RUN_FULL || !E2E_EMAIL || !E2E_PASSWORD,
    'Skipped: set E2E_RUN_FULL=1, E2E_EMAIL, E2E_PASSWORD, and E2E_BASE_URL to run full live journey E2E.',
  );

  test('landing -> login -> dashboard -> key app routes -> profile logout with zero console errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(E2E_BASE_URL, { waitUntil: 'networkidle' });
    await expect(page.getByRole('link', { name: /sign in/i }).first()).toBeVisible();

    await page.goto(`${E2E_BASE_URL}/login`, { waitUntil: 'networkidle' });
    await page.getByLabel(/email/i).fill(E2E_EMAIL!);
    await page.getByLabel(/password/i).fill(E2E_PASSWORD!);
    await page.getByRole('button', { name: /sign in/i }).click();

    await page.waitForURL('**/dashboard', { timeout: 30_000 });
    await expect(page).toHaveURL(/\/dashboard/);

    const routesToCheck = [
      '/documents',
      '/vehicles',
      '/compare',
      '/finder',
      '/garage',
      '/chat',
      '/profile',
    ];

    for (const route of routesToCheck) {
      await page.goto(`${E2E_BASE_URL}${route}`, { waitUntil: 'networkidle' });
      await expect(page).toHaveURL(new RegExp(route));
      await expect(page.locator('main')).toBeVisible();
    }

    await expect(page.getByRole('button', { name: /delete my account/i })).toBeVisible();
    expect(errors).toEqual([]);
  });
});

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUTPUT_DIR = path.resolve(__dirname, '../../docs/screenshots');
const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:5173';
const VIEWPORTS = [
  { name: '375', width: 375, height: 812 },
  { name: '768', width: 768, height: 900 },
  { name: '1280', width: 1280, height: 800 },
  { name: '1440', width: 1440, height: 900 },
];

const PUBLIC_TARGETS = [
  { name: 'landing', route: '/' },
  { name: 'login', route: '/login' },
  { name: 'status', route: '/status' },
];

const AUTH_TARGETS = [
  { name: 'dashboard', route: '/dashboard' },
  { name: 'chat', route: '/chat' },
  { name: 'vehicles', route: '/vehicles' },
  { name: 'vehicle-alcazar', route: '/vehicles/alcazar' },
  { name: 'vehicle-creta', route: '/vehicles/creta' },
  { name: 'vehicle-i20', route: '/vehicles/i20' },
  { name: 'vehicle-aura', route: '/vehicles/aura' },
  { name: 'compare', route: '/compare' },
  { name: 'finder', route: '/finder' },
];

async function mockHealthEndpoint(page) {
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

async function revealFullPageContent(page) {
  const pageHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  const viewportHeight = await page.evaluate(() => window.innerHeight);
  const step = Math.max(300, Math.floor(viewportHeight * 0.75));

  for (let scrollY = 0; scrollY < pageHeight; scrollY += step) {
    await page.evaluate((position) => window.scrollTo(0, position), scrollY);
    await page.waitForTimeout(120);
  }

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(650);
}

async function main() {
  await fs.mkdir(OUTPUT_DIR, { recursive: true });
  const browser = await chromium.launch({ headless: true });

  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await mockHealthEndpoint(page);

    for (const target of PUBLIC_TARGETS) {
      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.goto(`${BASE_URL}${target.route}`, { waitUntil: 'networkidle' });
        await page.waitForSelector('h1', { state: 'visible', timeout: 15_000 });
        if (target.route === '/') {
          await page
            .locator('[data-testid="hero-photo"] img')
            .first()
            .evaluate((image) => image.decode());
        }
        await revealFullPageContent(page);
        const filePath = path.join(OUTPUT_DIR, `phase-c-${target.name}-${vp.name}.png`);
        await page.screenshot({ path: filePath, fullPage: true });
        console.log(`[screenshots] Saved ${filePath}`);
      }
    }

    const email = process.env.E2E_EMAIL?.trim();
    const password = process.env.E2E_PASSWORD?.trim();
    if (email && password) {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
      await page.getByLabel('Email').fill(email);
      await page.getByLabel('Password', { exact: true }).fill(password);
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL('**/dashboard', { timeout: 20_000 });

      for (const target of AUTH_TARGETS) {
        for (const vp of VIEWPORTS) {
          await page.setViewportSize({ width: vp.width, height: vp.height });
          await page.goto(`${BASE_URL}${target.route}`, { waitUntil: 'networkidle' });
          await page.waitForSelector('h1', { state: 'visible', timeout: 15_000 });
          const filePath = path.join(OUTPUT_DIR, `phase-c-${target.name}-${vp.name}.png`);
          await page.screenshot({ path: filePath, fullPage: true });
          console.log(`[screenshots] Saved ${filePath}`);
        }
      }
    } else {
      console.log(
        '[screenshots] Skipped authenticated screenshots (E2E_EMAIL and E2E_PASSWORD not set).',
      );
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('[screenshots] Failed:', err);
  process.exit(1);
});

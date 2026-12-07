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
  { name: '1280', width: 1280, height: 800 },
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
  { name: 'compare', route: '/compare' },
  { name: 'finder', route: '/finder' },
];

async function main() {
  await fs.mkdir(OUTPUT_DIR, { recursive: true });
  const browser = await chromium.launch({ headless: true });

  try {
    const context = await browser.newContext();
    const page = await context.newPage();

    for (const target of PUBLIC_TARGETS) {
      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.goto(`${BASE_URL}${target.route}`, { waitUntil: 'networkidle' });
        await page.waitForSelector('h1', { state: 'visible', timeout: 15_000 });
        const filePath = path.join(OUTPUT_DIR, `${target.name}-${vp.name}.png`);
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
          const filePath = path.join(OUTPUT_DIR, `${target.name}-${vp.name}.png`);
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

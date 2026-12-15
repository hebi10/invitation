#!/usr/bin/env node
// Run against a local Next dev server. Only the bundled fictional sample may be captured.
// node scripts/capture-clean-wedding-previews.mjs http://127.0.0.1:3000 [--mobile] [--full] [--reference]
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:3000').origin;
if (!['127.0.0.1', 'localhost'].includes(new URL(origin).hostname)) throw new Error('Local server required');
const reference = process.argv.includes('--reference');
const themes = ['simple', 'hanji', 'swiss', 'magazine', 'garden', 'postcard']
  .filter(theme => !reference || theme !== 'simple');
const output = path.resolve(process.env.CAPTURE_DIR || 'artifacts/theme-previews', reference ? 'reference' : '');
const fullPage = process.argv.includes('--full');
const mobile = process.argv.includes('--mobile');
const appCard = !fullPage && !reference;
if (mobile && !appCard) throw new Error('Only guest preview cards can be bundled in the app.');
const widths = fullPage ? [375, 390, 430] : [390];
const height = fullPage ? 844 : 720;
const deviceScaleFactor = fullPage ? 1 : 2;
const report = [];
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH });

async function capture(theme, width) {
  const page = await browser.newPage({
    viewport: { width, height }, deviceScaleFactor, isMobile: true, hasTouch: true,
    locale: 'ko-KR', timezoneId: 'Asia/Seoul', colorScheme: 'light', reducedMotion: 'reduce',
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    const proxied = url.pathname === '/_next/image' && url.searchParams.get('url');
    if (!['GET', 'HEAD'].includes(request.method()) || url.origin !== origin ||
        (proxied && new URL(proxied, origin).origin !== origin)) return route.abort();
    return route.continue();
  });
  try {
    const url = new URL('/sample-invitation/?theme=' + theme, origin);
    if (appCard) {
      url.searchParams.set('view', 'guest');
      url.searchParams.set('intro', 'none');
    } else {
      url.searchParams.set('embed', '1');
      url.searchParams.set('qaUI07', '1');
    }
    if (reference) url.searchParams.set('qaUI07Case', 'reference');
    const response = await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 90000 });
    if (!response?.ok()) throw new Error('Could not load ' + theme);
    const main = page.locator('main[data-design="' + theme + '"]');
    await main.waitFor();
    await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
    const photo = main.locator('[data-wedding-cover-photo]');
    const expectedCover = appCard ? '/images/home-wedding/archway.webp' : '/images/home-wedding/portrait.webp';
    if (await photo.getAttribute('src') !== expectedCover) {
      throw new Error('Only the fictional sample cover can be captured.');
    }
    if (appCard && await page.locator('a[href^="/sample-invitation/"]').count()) {
      throw new Error(theme + ': unexpected design navigation in the guest preview');
    }
    if (!fullPage) await page.setViewportSize({ width, height: height + 100 });
    if (fullPage) {
      await main.locator('#wedding-gallery').scrollIntoViewIfNeeded();
      await main.locator('#wedding-accounts').waitFor({ state: 'attached' });
      await page.evaluate(() => document.querySelectorAll('img').forEach(img => { img.loading = 'eager'; }));
    }
    await page.evaluate(async full => {
      await document.fonts.ready;
      const images = full ? [...document.images] : [document.querySelector('[data-wedding-cover-photo]')];
      for (const img of images) img.loading = "eager";
      window.scrollTo(0, 0);
    }, fullPage);
    await page.waitForLoadState('networkidle');
    await page.evaluate(async full => {
      const images = full ? [...document.images].filter(img => img.currentSrc || img.getAttribute('src')) : [document.querySelector('[data-wedding-cover-photo]')];
      await Promise.all(images.map(async img => {
        try { await img.decode(); }
        catch {
          // Chromium may reject decode while switching a responsive image candidate.
          await new Promise(resolve => requestAnimationFrame(resolve));
          await img.decode().catch(() => { throw new Error('Sample image failed to load: ' + (img.currentSrc || img.src)); });
        }
      }));
    }, fullPage);
    const bounds = await main.boundingBox();
    if (!bounds || bounds.width !== width || await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) {
      throw new Error(theme + ': invitation overflows ' + width);
    }
    if (errors.length) throw new Error(theme + ': ' + errors.join(', '));
    const filename = fullPage ? theme + '-' + width + '.png' : theme + '.jpg';
    // The design comparison starts at the invitation, below the dev sample notice.
    const closing = fullPage && reference ? await page.locator('footer[data-wedding-closing]').boundingBox() : null;
    if (fullPage && reference && !closing) throw new Error(theme + ': missing closing');
    const clip = closing ? {
      x: 0, y: Math.round(bounds.y), width, height: Math.floor(closing.y + closing.height - bounds.y),
    } : undefined;
    const data = await page.screenshot({
      ...(fullPage ? { fullPage: true, type: 'png', clip } : {
        clip: { x: 0, y: Math.round(bounds.y), width, height }, type: 'jpeg', quality: 88,
      }),
      animations: 'disabled', caret: 'hide',
    });
    const metadata = await sharp(data).metadata();
    if (metadata.width !== width * deviceScaleFactor || metadata.height < height * deviceScaleFactor || data.length < 10000) {
      throw new Error(theme + ': incomplete screenshot ' + metadata.width + 'x' + metadata.height);
    }
    await fs.writeFile(path.join(output, filename), data);
    report.push({ theme, width, height: metadata.height, file: filename, sha256: crypto.createHash('sha256').update(data).digest('hex') });
    console.log(filename, metadata.width, metadata.height);
  } finally {
    await page.close();
  }
}

try {
  await fs.mkdir(output, { recursive: true });
  for (const width of widths) {
    for (let index = 0; index < themes.length; index += 2) {
      await Promise.all(themes.slice(index, index + 2).map(theme => capture(theme, width)));
    }
  }
  if (new Set(report.map(({ sha256 }) => sha256)).size !== themes.length * widths.length) {
    throw new Error('Duplicate captures');
  }
  if (mobile) {
    for (const { file } of report) {
      await fs.copyFile(path.join(output, file), path.resolve('apps/mobile/assets/theme-previews', file));
    }
  }
  await fs.writeFile(path.join(output, fullPage ? 'full-report.json' : 'capture-report.json'), JSON.stringify(report, null, 2) + '\n');
} finally {
  await browser.close();
}

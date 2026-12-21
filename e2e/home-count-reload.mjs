// Home's count comes from Home's own list. After a reload on another view it
// was missing until Home was visited again, then popped in (live 2026-12-21).
// The last count is kept and shown from the first frame.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
const homeCount = () => page.evaluate(() => [...document.querySelector('gmail-bundles-panel')?.shadowRoot?.querySelectorAll('.bun') ?? []][0]?.querySelector('.c')?.textContent.trim() ?? null);
const bun = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(name)).click(), name);
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(3000);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')][0].click());
await page.waitForTimeout(2000);
const seen = await homeCount();
await bun('Newsletters');
await page.waitForTimeout(2500);
await page.reload();
// Sample the Home row from the panel's first frame for 1.5s, without visiting Home.
const samples = [];
for (let i = 0; i < 30; i++) { const c = await homeCount(); if (c !== null || samples.length) samples.push(c); await page.waitForTimeout(50); }
const hash = await page.evaluate(() => decodeURIComponent(location.hash));
console.log('Home count when seen', JSON.stringify(seen), '| after reload on', hash, JSON.stringify([...new Set(samples)]));
if (!seen) console.log('FAIL Home showed no count after a visit (test did not reach the case)');
if (/Home|starred|invites/i.test(hash)) console.log('FAIL the reload landed on Home (test did not reach the case)');
if (samples.some((c) => c !== seen)) console.log('FAIL Home count after a reload was not the last one seen from the first frame');
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close(); process.exit(0);

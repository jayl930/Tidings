// l once more a moment after Esc: the picker came up empty and its labels ~0.4s
// later, once Gmail's menu was in (live 2026-12-22, Q256). The labels as last
// read are there from the first frame, and stay the same as Gmail's come in.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-label-menu', '1'); localStorage.setItem('fake-label-menu-delay', '400'); localStorage.setItem('fake-more-news', '5'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(200);
await page.keyboard.press('l');
await page.waitForTimeout(1200);
await page.keyboard.press('Escape');
await page.waitForTimeout(500);
await page.evaluate(() => {
  window.__seen = [];
  const t0 = performance.now();
  const f = () => {
    const r = document.querySelector('gmail-bundles-labels')?.shadowRoot;
    if (r?.querySelector('.lp')) window.__seen.push(r.querySelector('.lp').innerText.replace(/\s+/g, ' ') + [...r.querySelectorAll('.lp-i')].map((i) => i.getAttribute('aria-checked') ?? i.className).join());
    if (performance.now() - t0 < 1800) requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
});
const rows = () => page.evaluate(() => document.querySelector('gmail-bundles-labels')?.shadowRoot?.querySelectorAll('.lp-i').length ?? 0);
await page.keyboard.press('l');
await page.waitForTimeout(150);
const early = await rows();
await page.waitForTimeout(1800);
const late = await rows(), seen = await page.evaluate(() => window.__seen), looks = [...new Set(seen)];
console.log('labels after 0.15s', early, 'at the end', late, '| frames', seen.length, 'looks', looks.length);
if (!late) console.log('FAIL no labels at all: the test proves nothing');
if (early !== late) console.log(`FAIL the picker had ${early} labels at first, ${late} later`);
// (Its first frame may still have the box without focus.)
if (looks.length > 1) console.log('FAIL the picker changed while Gmail’s menu came in: ' + looks.map((l) => l.slice(0, 160)).join(' || '));
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);

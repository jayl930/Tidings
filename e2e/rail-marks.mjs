// Right split, panel folded to its rail (Jay's picks 2026-12-16, P1 then R1):
// a short grey line per bundle, level with its row in the wide panel; only the
// open bundle is a square in its label colour; no letters. Home, the pinned
// bundles and the rest are split by a thin line, no "Pinned" / "Bundles"
// headings, at the same height in both. Hovering a mark shows the bundle's
// name beside it; clicking it opens that bundle.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8'), out = process.argv[4];
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => localStorage.setItem('fake-split', '1'));
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
// Pin Work, so there are both groups and their dividers.
const work = page.locator('gmail-bundles-panel .bun', { hasText: 'Work' });
await work.hover(); await page.waitForTimeout(300);
await work.locator('.pin').click(); await page.waitForTimeout(800);
await page.mouse.move(900, 600);

const rows = () => page.evaluate(() => {
  const root = document.querySelector('gmail-bundles-panel').shadowRoot;
  return {
    rail: !!root.querySelector('.panel.rail'),
    items: [...root.querySelectorAll('.bun:not(.leaving)')].map((b) => {
      const r = b.getBoundingClientRect();
      const m = b.querySelector('.mark');
      return {
        key: b.dataset.key, on: b.classList.contains('on'), home: b.classList.contains('home'),
        cy: Math.round(r.top + r.height / 2), text: b.textContent.trim(),
        mark: m ? m.className : '', bg: m ? getComputedStyle(m).backgroundColor : '',
      };
    }),
    seps: [...root.querySelectorAll('.sep')].map((s) => Math.round(s.getBoundingClientRect().top)),
    heads: [...root.querySelectorAll('.list *')].filter((e) => !e.closest('.bun') && /^(Pinned|Bundles)$/.test(e.textContent.trim())).length,
  };
});

const wide = await rows();
if (wide.rail) console.log('FAIL panel is not wide before opening an email');
console.log('dividers', JSON.stringify(wide.seps), 'headings', wide.heads);
if (wide.seps.length !== 2) console.log('FAIL want 2 dividers (after Home, after the pinned bundles)', wide.seps.length);
if (wide.heads) console.log('FAIL the wide panel still shows Pinned / Bundles headings');
const row = page.locator('tr.zA.btb');
await row.focus();
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(900);
const rail = await rows();
console.log('wide', JSON.stringify(wide.items.map((x) => [x.key.slice(-8), x.cy])));
console.log('rail', JSON.stringify(rail.items.map((x) => [x.key.slice(-8), x.cy, x.mark, x.bg])));
if (!rail.rail) console.log('FAIL panel did not fold to its rail');
if (JSON.stringify(rail.seps) !== JSON.stringify(wide.seps)) console.log('FAIL dividers not at the same height on the rail', JSON.stringify(wide.seps), JSON.stringify(rail.seps));
for (const x of rail.items) {
  if (x.text) console.log('FAIL rail shows text', x.key, JSON.stringify(x.text));
  if (!x.home && x.on && !x.mark.includes('sq')) console.log('FAIL open bundle is not a colour square', x.key, x.mark);
  if (!x.home && !x.on && !x.mark.includes('dash')) console.log('FAIL other bundle is not a short line', x.key, x.mark);
  const w = wide.items.find((y) => y.key === x.key);
  if (w && Math.abs(w.cy - x.cy) > 1) console.log('FAIL mark not level with its wide row', x.key, w.cy, x.cy);
}
if (rail.items.filter((x) => x.mark.includes('sq')).length !== 1) console.log('FAIL want exactly one colour square on the rail');
const sq = rail.items.find((x) => x.mark.includes('sq'));
const greys = new Set(rail.items.filter((x) => x.mark.includes('dash')).map((x) => x.bg));
if (greys.size > 1) console.log('FAIL the lines are not all the same grey', JSON.stringify([...greys]));
if (sq && greys.has(sq.bg)) console.log('FAIL the open square has a grey colour', sq.bg);

// Hover a mark: its name shows beside it, over Gmail's list.
const target = rail.items.find((x) => !x.home && !x.on);
const handle = await page.evaluateHandle((k) => document.querySelector('gmail-bundles-panel').shadowRoot.querySelector(`.bun[data-key="${k}"]`), target.key);
const box = await handle.asElement().boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.waitForTimeout(150);
const tip = await page.evaluate(() => { const t = document.querySelector('[data-gb-rail-tip]'); if (!t) return null; const r = t.getBoundingClientRect(); return { text: t.textContent, left: r.left, cy: r.top + r.height / 2 }; });
console.log('tip', JSON.stringify(tip), 'row', box.x + box.width, box.y + box.height / 2);
if (!tip) console.log('FAIL no tooltip on hover');
else {
  const name = await page.evaluate((k) => document.querySelector('gmail-bundles-panel').shadowRoot.querySelector(`.bun[data-key="${k}"]`).getAttribute('aria-label'), target.key);
  if (!name.startsWith(tip.text.split(' · ')[0])) console.log('FAIL tooltip names another bundle', tip.text, name);
  if (Math.abs(tip.cy - (box.y + box.height / 2)) > 2) console.log('FAIL tooltip not level with its mark');
  if (tip.left < box.x + box.width - 12) console.log('FAIL tooltip covers the rail');
}
if (out) await page.screenshot({ path: path.join(out, 'rail-marks.png'), clip: { x: 0, y: 0, width: 640, height: 560 } });
await page.mouse.move(700, 500);
await page.waitForTimeout(100);
if (await page.evaluate(() => !!document.querySelector('[data-gb-rail-tip]'))) console.log('FAIL tooltip stayed after the pointer left');

// Click: that bundle opens, and the tooltip is gone.
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
await page.waitForTimeout(2500);
const after = await rows();
const now = after.items.find((x) => x.key === target.key);
if (!now || !now.on) console.log('FAIL clicking a mark did not open its bundle', JSON.stringify(after.items.filter((x) => x.on)));
if (await page.evaluate(() => !!document.querySelector('[data-gb-rail-tip]'))) console.log('FAIL tooltip stayed after the click');
console.log('errors', JSON.stringify(errs));
await ctx.close();

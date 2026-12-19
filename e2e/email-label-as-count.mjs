// Gmail's own Labels menu on the open email, the bundle's label unticked,
// then Apply. The conversation stays in the inbox, with no label now. It was
// counted as archived when it left the list: the panel's inbox total went
// down by one and No label never got it (live 2026-12-19, Q66: no split; the
// same in the right split). Its categories, boxes in the same menu, are not
// labels: Promotions turned up as a bundle of its own.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-page-size', '100'); localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-split-late', '1'); localStorage.setItem('fake-more-news', '4'); localStorage.setItem('fake-row-menu-more', '1'); localStorage.setItem('fake-archive-delay', '900'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
const read = () => page.evaluate(() => {
  const sr = document.querySelector('gmail-bundles-panel').shadowRoot;
  const nl = [...sr.querySelectorAll('.bun')].find(b => /No label/.test(b.textContent));
  return { sum: sr.querySelector('.sum')?.textContent ?? '', noLabel: nl ? +(nl.textContent.match(/(\d+)\s*$/)?.[1] ?? 0) : null, promo: [...sr.querySelectorAll('.bun')].some(b => /Promotions/.test(b.textContent)) };
});
const total = (s) => +(s.match(/in (\d+)/)?.[1] ?? NaN);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3500);
const start = await read();
await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[2].classList.add('btb'); rows[2].focus(); });
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(1200);
await page.click('#fake-mtb-labels');
await page.waitForTimeout(200);
await page.click('.fake-sub [role=menuitemcheckbox][title="Newsletters"]');
await page.click('#fake-mtb-apply');
await page.waitForTimeout(2500);
await page.keyboard.press('Escape');
await page.waitForTimeout(2000);
const after = await read();
console.log('start', JSON.stringify(start), '/ after', JSON.stringify(after));
if (total(after.sum) !== total(start.sum)) console.log(`FAIL the conversation is still in the inbox: total ${total(start.sum)} -> ${total(after.sum)}`);
if (start.noLabel !== null && after.noLabel !== start.noLabel + 1) console.log(`FAIL No label should count it: ${start.noLabel} -> ${after.noLabel}`);
if (after.promo) console.log('FAIL Gmail\'s Promotions category (a box in its menu) became a bundle');
console.log('errors', JSON.stringify(errs));
await ctx.close();

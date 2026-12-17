// No split, an email open in a bundle: e archives it and goes back to the
// bundle list, like Gmail's inbox (Jay's pick A, 2026-12-17). Gmail keeps a
// search's open email on screen after e (QA D38), so we close it once the
// archive is done; the archived row slides out of the list (Gmail redraws
// the search later) and the cursor sits on the next row. Gmail's toast stays.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => { localStorage.setItem('fake-full-open', '1'); localStorage.setItem('fake-more-news', '4'); });
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
const state = () => page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && getComputedStyle(r).opacity > 0.5);
  const h2 = [...document.querySelectorAll('h2.hP')].find(h => h.offsetParent);
  return {
    open: h2 ? h2.dataset.threadPermId : null,
    ids: rows.map(r => r.querySelector('[data-thread-id]').getAttribute('data-thread-id').slice(1)),
    cur: rows.findIndex(r => r.classList.contains('btb')),
    toast: document.getElementById('fake-toast')?.style.display !== 'none' ? document.getElementById('fake-toast')?.textContent : '',
  };
});
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(300);
const before = await state();
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(700);
const opened = await state();
console.log('before', JSON.stringify(before), 'opened', opened.open);
if (!opened.open || opened.open !== before.ids[before.cur]) console.log('FAIL the cursor row did not open');
await page.keyboard.press('e');
await page.waitForTimeout(420); // archived (60ms), closed, list back; Gmail has not redrawn it yet (600ms)
const mid = await state();
await page.waitForTimeout(1500);
const after = await state();
console.log('mid', JSON.stringify(mid), 'after', JSON.stringify(after));
if (mid.open || after.open) console.log('FAIL the archived email stayed open');
if (mid.ids.includes(opened.open)) console.log('FAIL the archived row still shows before Gmail redrew the list');
if (after.ids.includes(opened.open) || after.ids.length !== before.ids.length - 1) console.log('FAIL the archived row should be gone, the others stay');
// (The fake redraws its list with the cursor on row 0: check the cursor before that.)
if (mid.ids[mid.cur] !== before.ids[before.cur + 1]) console.log('FAIL the cursor should be on the row after the archived one');
if (!/archived/i.test(after.toast)) console.log('FAIL Gmail\'s toast is gone');
// z still undoes it: going back by Gmail's u took its Undo away (live 2026-12-17).
await page.keyboard.press('z');
await page.waitForTimeout(2500);
const undone = await page.evaluate(() => !(window.__rm || []).length);
console.log('z after going back: undone', undone);
if (!undone) console.log('FAIL z after going back did not undo the archive');
// The bundle's last conversation: like e on its last row, the bundle is done
// and the next one shows (not Gmail's bare "No messages matched").
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Receipts')).click());
await page.waitForTimeout(3800);
const one = await state();
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(700);
const lastOpen = (await state()).open;
await page.keyboard.press('e');
await page.waitForTimeout(1200); // (in the fake, No label then starts a label fill that holds keys)
const moved = await state();
const hash = await page.evaluate(() => decodeURIComponent(location.hash));
console.log('last', JSON.stringify(one), 'opened', lastOpen, 'then', hash, JSON.stringify(moved));
if (one.ids.length !== 1 || !lastOpen) console.log('FAIL setup: Receipts should hold one conversation, opened');
if (moved.open) console.log('FAIL the last email stayed open');
if (/receipts/i.test(hash) || !moved.ids.length) console.log('FAIL the emptied bundle should give way to the next one');
// z: like the Undo of a cleared bundle, back to it with its conversation.
await page.keyboard.press('z');
await page.waitForTimeout(3000);
const back = await state();
const hash2 = await page.evaluate(() => decodeURIComponent(location.hash));
console.log('after z', hash2, JSON.stringify(back));
if (!/receipts/i.test(hash2) || !back.ids.includes(lastOpen)) console.log('FAIL z should bring the bundle and its conversation back');
console.log('errors', errs);
await ctx.close();

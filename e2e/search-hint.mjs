// Gmail's search box behind a bundle (QA 2026-12-13): it reads empty like
// Gmail's own label views ("Ask Gmail", no clear button) until clicked, then
// the query is there to edit.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2];
let fixture = fs.readFileSync(process.argv[3], 'utf8');
// Gmail's search form: back, advanced, clear, search buttons around the input.
// Like Gmail, the input is absolute inside a 0px-high box (the hint once drew 0px high there).
fixture = fixture.replace('<div class="top" style="display:flex;justify-content:flex-end;',
  '<div class="top" style="display:flex;justify-content:space-between;"><form id="qf" style="display:flex;align-items:center;gap:8px;font-family:sans-serif"><button type="button" aria-label="Go back" style="display:none">&lt;</button><div style="width:420px;height:20px"><div style="position:relative"><input name="q" placeholder="Ask Gmail" value="(has:yellow-star) OR (label:invites)" style="position:absolute;top:0;left:0;height:20px;font-size:16px;width:420px;border:0;padding:0"></div></div><button type="button" id="adv" aria-label="Advanced search options">≡</button><button type="button" id="clr" aria-label="Clear search">×</button><button type="button" aria-label="Search mail">⌕</button></form></div><div style="display:flex;justify-content:flex-end;');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(3000);
const look = () => page.evaluate(() => {
  const q = document.querySelector('input[name="q"]');
  const after = getComputedStyle(q.parentElement, '::after');
  const ar = after.content !== 'none' ? parseFloat(after.height) : 0;
  return { hintH: ar, inBundle: document.body.classList.contains('gb-in-bundle'), text: getComputedStyle(q).color, hint: after.content, clear: getComputedStyle(document.getElementById('clr')).visibility, adv: getComputedStyle(document.getElementById('adv')).visibility };
});
const idle = await look();
console.log('idle', JSON.stringify(idle));
if (!idle.inBundle) console.log('FAIL Home should be a bundle view');
if (idle.text !== 'rgba(0, 0, 0, 0)') console.log('FAIL the query should be hidden until the box is clicked');
if (idle.hint !== '"Ask Gmail"') console.log('FAIL the box should read Gmail\'s own placeholder');
if (!(idle.hintH >= 16)) console.log('FAIL the placeholder must have room to show (height ' + idle.hintH + ')');
if (idle.clear !== 'hidden') console.log('FAIL the clear button should be hidden while the box reads empty');
if (idle.adv !== 'visible') console.log('FAIL the advanced search button must stay');
await page.click('input[name="q"]');
const focused = await look();
console.log('focused', JSON.stringify(focused));
if (focused.text === 'rgba(0, 0, 0, 0)') console.log('FAIL the query should show once the box is clicked');
if (focused.hint !== 'none') console.log('FAIL the placeholder should go once the box is clicked');
if (focused.clear !== 'visible') console.log('FAIL the clear button should come back once the box is clicked');
await page.evaluate(() => document.activeElement.blur());
const back = await look();
if (back.hint !== '"Ask Gmail"') console.log('FAIL the box should read empty again after leaving it');
console.log('errors', errs);
await ctx.close();

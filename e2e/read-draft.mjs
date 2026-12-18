// Right split, reading with ↓: an email with a saved reply draft. Gmail puts
// the caret in the draft as soon as that email opens, so the next ↓ only
// moved the caret and reading stopped there (live 2026-12-16). Now the reader
// keeps the keys when ↓ / ↑ / → opened the email; a click on the draft still
// types in it.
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
await page.evaluate(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-more-news', '5'); });
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);

const state = () => page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main] tr.zA')].filter(r => r.offsetParent);
  const pane = document.querySelector('div[role=main] .Nu.S3');
  const a = document.activeElement;
  return {
    cur: rows.findIndex(r => r.classList.contains('btb')),
    name: rows.map(r => r.querySelector('[name]')?.getAttribute('name')),
    shown: pane?.querySelector('h2.hP')?.textContent ?? null,
    draft: !!pane?.querySelector('.fake-draft'),
    inDraft: !!a?.closest?.('.fake-draft'),
    focus: a ? a.tagName + '.' + String(a.className || '').slice(0, 20) : null,
  };
});

let s = await state();
const names = s.name;
// The third email of the bundle has a saved reply draft.
await page.evaluate((n) => localStorage.setItem('fake-draft', n), names[2]);

await page.locator('tr.zA.btb').focus();
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(600);
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(600);
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(800);
s = await state();
console.log('on the draft email', JSON.stringify({ cur: s.cur, shown: s.shown, draft: s.draft, inDraft: s.inDraft, focus: s.focus }));
if (s.shown !== names[2] || !s.draft) console.log('FAIL ↓ ↓ did not reach the email with the draft', JSON.stringify({ shown: s.shown, want: names[2] }));
if (s.inDraft) console.log('FAIL the draft took the keys after ↓ opened its email');

await page.keyboard.press('ArrowDown');
await page.waitForTimeout(800);
s = await state();
console.log('↓ past it', JSON.stringify({ cur: s.cur, shown: s.shown }));
if (s.shown !== names[3]) console.log('FAIL ↓ on the email with the draft did not go on to the next one', JSON.stringify({ shown: s.shown, want: names[3] }));

// ↑ back onto it: same.
await page.keyboard.press('ArrowUp');
await page.waitForTimeout(800);
s = await state();
if (s.shown !== names[2]) console.log('FAIL ↑ did not go back to the email with the draft');
if (s.inDraft) console.log('FAIL the draft took the keys after ↑ opened its email');

// A click on the draft types there: ↓ moves the caret, the email stays.
await page.click('.fake-draft [role=textbox]');
await page.waitForTimeout(800);
s = await state();
if (!s.inDraft) console.log('FAIL a click on the draft did not keep the caret there', s.focus);
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(600);
s = await state();
if (s.shown !== names[2] || !s.inDraft) console.log('FAIL ↓ in the draft left it', JSON.stringify({ shown: s.shown, inDraft: s.inDraft }));
console.log('click in draft', JSON.stringify({ shown: s.shown, inDraft: s.inDraft }));

// → on the row with the draft (list, nothing open): the reader keeps the keys too.
// Out of the draft with a click on the email's subject, then ← closes it.
await page.click('div[role=main] .Nu.S3 h2.hP');
await page.waitForTimeout(300);
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(700);
s = await state();
if (s.shown || s.cur !== 2) console.log('FAIL setup: wanted the list cursor on the draft row, nothing open', JSON.stringify({ shown: s.shown, cur: s.cur }));
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(900);
s = await state();
console.log('→ on the draft row', JSON.stringify({ shown: s.shown, inDraft: s.inDraft, focus: s.focus }));
if (s.shown !== names[2]) console.log('FAIL → did not open the email with the draft');
if (s.inDraft) console.log('FAIL the draft took the keys after → opened its email');
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(800);
s = await state();
if (s.shown !== names[3]) console.log('FAIL ↓ after → on the draft email did not go on', JSON.stringify({ shown: s.shown }));

// ↑ back to the draft email, a click in the draft, then focus on a button in the reply box (Gmail moves it to the
// "…" trimmed-content button on ↓ from the last line, live 2026-12-18, Q49): ← and Esc there are the reply box's,
// the email stays open.
await page.keyboard.press('ArrowUp');
await page.waitForTimeout(800);
await page.click('.fake-draft [role=textbox]');
await page.waitForTimeout(400);
for (const k of ['ArrowLeft', 'Escape']) {
  await page.focus('.fake-draft .ajR');
  await page.keyboard.press(k);
  await page.waitForTimeout(700);
  s = await state();
  console.log(k, 'on a reply box button', JSON.stringify({ shown: s.shown, focus: s.focus }));
  if (s.shown !== names[2]) console.log('FAIL', k, 'on a button in the reply box closed the email', JSON.stringify({ shown: s.shown }));
}

console.log('errors', JSON.stringify(errs));
await ctx.close();

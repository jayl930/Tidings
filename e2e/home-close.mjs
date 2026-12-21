// Closing an email in Home keeps the cursor on it, also when that email is
// Gmail's first (newest) row in a later section: ← sent it to the first row
// shown, as if Home had just been entered (live 2026-12-21: an Invites email,
// closed, put the cursor on Starred).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2];
let fixture = fs.readFileSync(process.argv[3], 'utf8');
// Same rows as home-cursor-first: the newest row (Linear) is in a later section.
fixture = fixture
  .replace("['Linear','3 issues',['Work'],1,1]", "['Linear','3 issues',['Work'],1,0,0,1,0,1]")
  .replace("['Priya','Roadmap',['Work','3.Clients/1. Active/Acme'],0]", "['Priya','Roadmap',['Work','3.Clients/1. Active/Acme'],0,0,0,0,1,1]")
  .replace("['Stripe','Receipt',['Receipts'],0]", "['Stripe','Receipt',['Receipts'],0,0,0,1,1,1]")
  .replace('<td><div class="ar as">${d[2]', '<td class="apU"><span aria-label="${d[6]?\'Starred\':\'Not starred\'}"></span></td><td>${d[7]?\'<div class="pG" aria-label="Important because of the people in the conversation."></div>\':\'\'}<div class="ar as">${d[8]?\'<div class="at" title="Inbox">Inbox</div>\':\'\'}${d[2]');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2000);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')][0].click());
await page.waitForTimeout(2000);
const cur = () => page.evaluate(() => { const rs = [...document.querySelectorAll('div[role=main] tr.zA')]; const i = rs.findIndex(r => r.classList.contains('btb')); return { dom: i, name: rs[i]?.querySelector('.bog')?.textContent ?? null }; });
console.log('entered Home, cursor', JSON.stringify(await cur()));
// Down to Gmail's first row (the newest, shown in a later section).
for (let i = 0; i < 6 && (await cur()).dom !== 0; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(400); }
const before = await cur();
console.log('on', JSON.stringify(before));
if (before.dom !== 0) console.log('FAIL could not reach Gmail\'s first row (test did not reach the case)');
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(1000);
const opened = await page.evaluate(() => !!document.querySelector('h2.hP'));
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(1500);
const after = await cur();
console.log('opened', opened, '| after ←', JSON.stringify(after));
if (!opened) console.log('FAIL → did not open the email');
if (after.name !== before.name) console.log(`FAIL closing the email moved the cursor from ${before.name} to ${after.name}`);
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close(); process.exit(0);

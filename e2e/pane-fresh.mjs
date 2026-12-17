// Right split: Gmail draws a new split row when it switches lists, and our
// read of the page comes a frame later. Its empty pane ("No conversations
// selected") showed for that frame on about half of the bundle switches
// (QA 2026-12-17, D2). Here a new row is put in the page the way Gmail does,
// and the frame it first paints in must not show its empty pane. Also: once
// an email opened in a row we have read, the pane stays while Gmail empties it
// on the way to the next one (that is holdReader's call, not this rule's).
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
await page.evaluate(() => localStorage.setItem('fake-split', '1'));
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);

const hidden = await page.evaluate(() => {
  const pane = document.querySelector('div[role=main] .Nu.S3');
  return pane.getBoundingClientRect().width === 0;
});
console.log('empty pane hidden before', hidden);
if (!hidden) console.log('FAIL the empty pane shows with no email open');

// A new row, as Gmail draws one for the next list: what does its first painted frame show?
const fresh = await page.evaluate(() => new Promise((done) => {
  const old = document.querySelector('div[role=main] .Nr');
  const nr = old.cloneNode(true);
  nr.className = 'Nr';
  nr.style.display = 'flex';
  nr.querySelector('.S3').style.height = '600px';
  old.style.display = 'none';
  old.after(nr);
  requestAnimationFrame(() => {
    // Styles as they will paint, before our read in this frame's rAF can change them... and after.
    const w = nr.querySelector('.S3').getBoundingClientRect().width;
    done({ w, cls: nr.className });
  });
}));
console.log('new row, first frame', JSON.stringify(fresh));
if (fresh.w > 0) console.log('FAIL a new split row showed its empty pane for a frame');

// The same new row with an email in it shows the pane (the rule hides empty panes only).
const withMail = await page.evaluate(() => {
  const nr = document.createElement('div');
  nr.className = 'Nr';
  nr.style.cssText = 'display:flex;height:300px';
  nr.innerHTML = '<div class="Nu tf" style="flex:1"></div><div class="Nt" style="width:3px"></div><div class="Nu S3" style="flex:1;height:300px"><h2 class="hP">x</h2></div>';
  document.querySelector('div[role=main]').append(nr);
  const w = nr.querySelector('.S3').getBoundingClientRect().width;
  nr.remove();
  return w;
});
console.log('row with an email, pane width', withMail);
if (!(withMail > 0)) console.log('FAIL a pane holding an email was hidden');
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);

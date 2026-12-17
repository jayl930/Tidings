// Right split, opening an email: every custom property we write on Gmail's
// column makes the browser restyle the whole column (list and email) before
// the next read, 3-5ms each in real Gmail. The open's frame wrote them over
// and over (five measures: the open, the fold, Gmail's resize, two
// observers): ~36ms of the ~60ms we added to Gmail's own open (QA 2026-12-17,
// item 8). Now one measure at the end of the task, none while nothing moved,
// and the custom properties sit on the toolbar and the subject, not the column
// (lab: 1034 -> 465 elements restyled in the open, 32 -> 25 forced restyles).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8'), out = process.argv[4] || '/tmp';
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1600, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => localStorage.setItem('fake-split', '1'));
await page.reload();
await page.evaluate(() => {
  window.__errs = [];
  addEventListener('error', (e) => window.__errs.push(e.message));
  // Gmail's toolbar: actions on the left, "Showing most recent" / pager / split toggle on the right (.Cr.aqJ).
  const t = document.createElement('div');
  t.className = 'G-atb';
  // The actions as Gmail draws them with an email open: 20px icons, 12px a side, groups 20px apart (536px).
  // Gmail's act ids (live 2026-12-16): Select | Archive, Spam, Delete | Unread, Snooze, Tasks | Move to, Labels (.mw), Automate | More (.nf).
  const b = (a) => `<div class="T-I ${a.startsWith('.') ? a.slice(1) : ''}"${a && !a.startsWith('.') ? ` act="${a}"` : ''} style="width:20px;height:20px;margin:0 12px;background:#888"></div>`;
  const grp = (acts, gap) => `<div class="G-Ni${gap ? ' G-aE' : ''}" style="display:flex;margin-left:-12px;margin-right:${gap ? 20 : 0}px;padding-right:8px">${acts.map(b).join('')}</div>`;
  // As nested live: .aqK > .Cq > .bzn > .G-tF > groups; Gmail hides Refresh's group while an email is open.
  t.innerHTML = `<div class="nH aqK" style="display:flex"><div class="Cq aqL" style="padding-left:12px"><div class="bzn"><div class="G-tF" style="display:flex">${grp([''])}${grp(['7', '9', '10'], 1)}${grp(['2', '290', '95'], 1)}${grp(['8', '.mw', '358'])}${grp(['20']).replace('display:flex', 'display:none')}${grp(['.nf'])}</div></div></div><div class="Cr aqJ" style="margin-left:auto;width:300px;height:20px;flex:none">1–2 of 2</div></div>`;
  document.querySelector('[role=main]').prepend(t);
});
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Work')).click());
await page.waitForTimeout(3800);

// Restyles and layouts our script forces in the open's frame (the browser's own one per frame not counted).
const cdp = await ctx.newCDPSession(page);
const events = [];
cdp.on('Tracing.dataCollected', (d) => events.push(...d.value));
const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
await page.locator('tr.zA.btb').focus();
await page.waitForTimeout(300);
await cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline.stack', transferMode: 'ReportEvents' });
await page.waitForTimeout(100);
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(800);
await cdp.send('Tracing.end');
await done;
const shown = await page.evaluate(() => !!document.querySelector('.Nu.S3 h2.hP') && document.body.classList.contains('gb-read-top'));
// Forced by script = it carries the script's stack. Only our content script's.
const ours = events.filter((e) => (e.name === 'Layout' || e.name === 'UpdateLayoutTree') && e.ph === 'X' && (e.args?.beginData?.stackTrace ?? e.args?.data?.stackTrace ?? []).some((f) => f.url.startsWith('chrome-extension://')));
const restyles = ours.filter((e) => e.name === 'UpdateLayoutTree');
// Elements restyled by them: the email and the list (~400 here, thousands live) each time they are in it.
const elements = restyles.reduce((n, e) => n + (e.args?.elementCount ?? 0), 0);
console.log('open shown', shown, 'restyles forced by us', restyles.length, 'elements restyled', elements);
if (!shown) console.log('FAIL the email did not open with the reading layout');
if (elements > 700) console.log('FAIL the open restyled', elements, 'elements in forced restyles (the list and the email again and again)');
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);

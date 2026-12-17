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

// While the split glides in (the email slides 16px, all of it with transforms),
// the layout is final: nothing is measured or written again (live 2026-12-17: the
// measure ran every frame of the glide, 6-46ms each, and its values followed the slide).
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(800);
await page.evaluate(() => {
  window.__w = [];
  new MutationObserver((recs) => { for (const r of recs) if (r.target.closest?.('.G-atb') || r.target.closest?.('.Nu.S3 .ha')) window.__w.push(Math.round(performance.now())); }).observe(document.querySelector('[role=main]'), { attributes: true, attributeFilter: ['style'], subtree: true });
  // Gmail touches the page while an email opens: a read of ours each frame.
  window.__touch = setInterval(() => document.querySelector('tr.zA')?.classList.toggle('zz-touch'), 16);
});
await page.locator('tr.zA.btb').focus();
const k2 = await page.evaluate(() => performance.now());
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(700);
const glide = await page.evaluate((k) => { clearInterval(window.__touch); return window.__w.map((t) => Math.round(t - k)); }, k2);
const late = glide.filter((t) => t > 120);
// Measured once while the email still slid in, the values must be those of where it ends.
const fit = await page.evaluate(() => {
  const subject = document.querySelector('.Nu.S3 .ha');
  const row = document.querySelector('.G-atb .G-tF');
  const lead = [...row.children].slice(1).find((c) => c.offsetWidth > 0 && !c.querySelector('[act="20"]'));
  if (!subject || !lead) return null;
  const want = subject.getBoundingClientRect().right - (parseFloat(getComputedStyle(subject).paddingRight) || 0) - lead.getBoundingClientRect().left + 12;
  return { want: Math.round(want), have: Math.round(parseFloat(subject.style.getPropertyValue('--gb-hf-w'))) };
});
console.log('subject wrap after the glide', JSON.stringify(fit));
if (fit && Math.abs(fit.want - fit.have) > 1) console.log('FAIL the subject wraps around where the actions were mid-glide, not where they are', JSON.stringify(fit));
console.log('style writes on the toolbar and subject after the open (ms)', JSON.stringify(glide));
if (late.length > 2) console.log('FAIL the reading layout was measured again during the glide:', late.length, 'writes after 120ms');
// A long email is laid out once, at the width it ends at. Our reads in the
// open's read came before the panel's fold to its rail (which widens the
// pane): the email was laid out at the old width, then again at the new one,
// twice Gmail's own cost (QA 2026-12-17, item 8).
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(800);
await page.evaluate(() => localStorage.setItem('fake-heavy', '150'));
await page.locator('tr.zA.btb').focus();
await page.waitForTimeout(300);
const ev3 = [];
const h3 = (d) => ev3.push(...d.value);
cdp.on('Tracing.dataCollected', h3);
const done3 = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
await cdp.send('Tracing.start', { categories: 'devtools.timeline', transferMode: 'ReportEvents' });
await page.waitForTimeout(100);
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(800);
await cdp.send('Tracing.end');
await done3;
cdp.off('Tracing.dataCollected', h3);
await page.evaluate(() => localStorage.removeItem('fake-heavy'));
const big = ev3.filter((e) => e.name === 'Layout' && e.ph === 'X' && (e.args?.beginData?.dirtyObjects ?? 0) > 800).map((e) => e.args.beginData.dirtyObjects);
console.log('layouts of the long email', JSON.stringify(big));
if (big.length > 1) console.log('FAIL the opening email was laid out', big.length, 'times (before and after the panel folded)');
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);

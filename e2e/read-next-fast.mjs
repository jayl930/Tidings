// Right split, ↓ on an open email: the email fades out moving up, the next
// one rises in. When Gmail empties the pane before the first frame of the
// fade (CI under load, read-next failed now and then), the email vanished at
// once and the pane sat blank for three frames. The fake here empties the pane
// as it takes the j (fake-pane-empty-now): the email on screen still fades out.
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
await page.evaluate(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-more-news', '5'); localStorage.setItem('fake-pane-stuck', '1'); localStorage.setItem('fake-pane-empty-now', '1'); });
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
await page.locator('tr.zA.btb').focus();
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(900);
const names = await page.evaluate(() => [...document.querySelectorAll('div[role=main] tr.zA')].filter(r => r.offsetParent).map(r => r.querySelector('[name]')?.getAttribute('name')));
// Pre-paint sampler: what the pane area shows (the still copy over it, or the pane), and how faded.
const p = page.evaluate(() => new Promise((done) => {
  const f = [];
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  const t0 = performance.now();
  const ro = new ResizeObserver(() => {
    const cover = document.getElementById('gb-pane-freeze');
    const pane = document.querySelector('div[role=main] .Nu.S3');
    const c = cover ? cover.firstElementChild : pane?.firstElementChild;
    const h2 = (cover ?? pane)?.querySelector('h2.hP')?.textContent ?? '-';
    const op = c ? +(+getComputedStyle(c).opacity).toFixed(2) : null;
    f.push({ t: Math.round(performance.now() - t0), h2, op, cover: !!cover });
  });
  ro.observe(probe);
  let n = 0;
  const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < 600) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); done(f); } };
  requestAnimationFrame(loop);
}));
await page.keyboard.press('ArrowDown');
const f = await p;
console.log('↓ frames', JSON.stringify(f.filter((x, i) => i === 0 || JSON.stringify({ ...x, t: 0 }) !== JSON.stringify({ ...f[i - 1], t: 0 }))).slice(0, 1200));
const firstNew = f.findIndex((x) => x.h2 === names[1]);
if (firstNew < 0) console.log('FAIL ↓ did not open the next email');
const blank = f.slice(0, firstNew < 0 ? f.length : firstNew).filter((x) => x.h2 === '-');
const fading = f.filter((x) => x.h2 === names[0] && x.op !== null && x.op < 1 && x.op > 0);
if (!fading.length) console.log('FAIL the first email did not fade out');
// Blank once it has faded (opacity 0) is the motion; blank at once is the email vanishing.
if (blank.length && !f.some((x) => x.h2 === names[0] && x.op === 0)) console.log('FAIL the pane went blank before the email had faded: ' + JSON.stringify(blank.slice(0, 3)));
console.log('errors', JSON.stringify(errs));
await ctx.close();

// Refresh while reading in the right split: the page read goes through the
// inbox pages, which closes the email, and back on the bundle it stayed
// closed (QA Q22, 2026-12-18), where Gmail's own refresh keeps it open. The
// email must stay on screen all along and be open again at the end.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-nav-closes', '1'); localStorage.setItem('fake-page-size', '4'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);
await page.keyboard.press('o');
await page.waitForTimeout(1200);
const subject = await page.evaluate(() => document.querySelector('div[role=main] .Nu.S3 h2.hP')?.textContent ?? null);
await page.evaluate(() => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  window.__s = []; const t0 = performance.now(); let f = 0;
  const ro = new ResizeObserver(() => {
    const real = document.querySelector('div[role=main] .Nu.S3 h2.hP');
    const copy = document.getElementById('gb-pane-freeze');
    const realShown = !!real && real.getBoundingClientRect().width > 0;
    // The list's copy stays beside the email: none of it under the email's copy.
    const snap = document.getElementById('gb-snap');
    let over = 0;
    // (Gmail's rows fill the copy's width; the fake's don't: the copy's box itself.)
    if (snap && copy && snap.getBoundingClientRect().right > copy.getBoundingClientRect().left + 2) over = 1;
    window.__s.push([Math.round(performance.now() - t0), realShown || !!copy, location.hash, over]);
  });
  ro.observe(probe);
  const loop = () => { f ^= 1; probe.style.width = 1 + f + 'px'; if (performance.now() - t0 < 7000) requestAnimationFrame(loop); else ro.disconnect(); };
  requestAnimationFrame(loop);
});
const box = await page.evaluate(() => { const b = [...document.querySelectorAll('div[act="20"]')].find(e => e.offsetParent).getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
await page.mouse.click(box.x, box.y);
await page.waitForTimeout(7500);
const s = await page.evaluate(() => window.__s);
const went = s.some(([, , h]) => /^#inbox/.test(h));
const gap = s.filter(([, shown]) => !shown).length;
const under = s.filter(([, , , over]) => over > 0).length;
console.log('frames with list rows under the email copy', under);
if (under) console.log('FAIL the list copy is drawn full width under the email');
const end = await page.evaluate(() => ({ subject: document.querySelector('div[role=main] .Nu.S3 h2.hP')?.textContent ?? null, copy: !!document.getElementById('gb-pane-freeze'), hash: location.hash }));
console.log('reading', subject, 'read went to the inbox pages', went, 'frames without the email', gap, 'of', s.length, 'at the end', JSON.stringify(end));
if (!subject) console.log('FAIL no email opened to start with');
if (!went) console.log('FAIL the refresh did not read the inbox pages (test set-up)');
if (gap) console.log('FAIL the email left the screen during the refresh');
if (end.subject !== subject) console.log('FAIL the email read before is not open again after the refresh');
if (end.copy) console.log('FAIL the still copy of the email is left on screen');
console.log('errors', errs);
await ctx.close();

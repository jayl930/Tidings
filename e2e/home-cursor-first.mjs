// Home's first section is reachable (QA 2026-12-11): entering Home puts the
// cursor on the first row shown, and quick ↑ presses get back to it even
// though Gmail moves its cursor a moment after each key.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2];
let fixture = fs.readFileSync(process.argv[3], 'utf8');
// Same rows as home.mjs: the newest row (Linear) is in a later section than Receipt.
fixture = fixture
  .replace("['Linear','3 issues',['Work'],1,1]", "['Linear','3 issues',['Work'],1,0,0,1,0,1]")
  .replace("['Priya','Roadmap',['Work','3.Clients/1. Active/Acme'],0]", "['Priya','Roadmap',['Work','3.Clients/1. Active/Acme'],0,0,0,0,1,1]")
  .replace("['Stripe','Receipt',['Receipts'],0]", "['Stripe','Receipt',['Receipts'],0,0,0,1,1,1]")
  .replace('<td><div class="ar as">${d[2]', '<td class="apU"><span aria-label="${d[6]?\'Starred\':\'Not starred\'}"></span></td><td>${d[7]?\'<div class="pG" aria-label="Important because of the people in the conversation."></div>\':\'\'}<div class="ar as">${d[8]?\'<div class="at" title="Inbox">Inbox</div>\':\'\'}${d[2]')
  // Like Gmail, j and k move the cursor a moment later, not at once.
  .replace("if(e.keyCode===74&&i<rows.length-1){rows[i].classList.remove('btb');rows[i+1].classList.add('btb');e.preventDefault()}", "if(e.keyCode===74||e.keyCode===75){e.preventDefault();const dd=e.keyCode===74?1:-1;setTimeout(()=>{const rs=[...document.querySelectorAll('tr.zA')];const j=rs.findIndex(r=>r.classList.contains('btb'));const n=j<0?0:j+dd;if(n<0||n>=rs.length)return;const base=(r)=>[...r.classList].filter(c=>/^(zA|zE|yO)$/.test(c)).join(' ');if(j>=0)rs[j].className=base(rs[j]);rs[n].className=base(rs[n])+' btb';rs[n].offsetHeight},40)}")
  // Gmail sets a row's classes whole when its cursor moves (ours go with them,
  // put back at once) and reads the layout right after (live 2026-12-19, Q89).
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2500);
// Gmail's list comes late, like live: Home's copy is up meanwhile (Q86).
await page.evaluate(() => localStorage.setItem('fake-route-delay', '400'));
// A bundle first, then Home (twice: the second visit starts from Home's saved copy).
for (const round of [1, 2]) {
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    window.__hf = []; const t0 = performance.now(); let n = 0;
    const probe = document.createElement('div'); probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px'; document.documentElement.append(probe);
    const ro = new ResizeObserver(() => {
      if (!document.body.classList.contains('gb-home-sections') && !document.querySelector('#gb-snap.gbh-snap')) return;
      const rows = [...document.querySelectorAll('tr.zA.gbh-row')].filter(r => r.offsetParent && r.getBoundingClientRect().height > 0 && +getComputedStyle(r.closest('#gb-snap') ?? r).opacity > 0.5);
      // What is on top at each row's spot: the copy while it is up, else Gmail's rows.
      const snap = rows.some(r => r.closest('#gb-snap'));
      const seen = rows.filter(r => !!r.closest('#gb-snap') === snap).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      // Fully drawn: a cursor fading back in (alpha < 1) had gone out for a moment (Q89).
      const full = (c) => c !== 'rgba(0, 0, 0, 0)' && !/rgba\([^)]*, 0(\.\d+)?\)$/.test(c);
      const lit = seen.map((r, i) => full(getComputedStyle(r, '::after').backgroundColor) ? i : -1).filter(i => i >= 0);
      window.__hf.push({ t: Math.round(performance.now() - t0), snap, n: seen.length, lit: lit.join(',') });
    });
    ro.observe(probe);
    const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < 2500) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); } };
    requestAnimationFrame(loop);
  });
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')][0].click());
  // Keys go to the list, as after a click on a row (the panel's focus hides the cursor).
  await page.waitForTimeout(50);
  await page.evaluate(() => document.activeElement?.blur());
  await page.waitForTimeout(2600);
  const f = await page.evaluate(() => window.__hf);
  const wrong = f.filter(x => x.lit && x.lit !== '0');
  const runs = []; for (const x of f) if (!runs.length || runs[runs.length - 1].k !== `${x.snap}|${x.n}|${x.lit}`) runs.push({ t: x.t, k: `${x.snap}|${x.n}|${x.lit}` });
  console.log(`round ${round}: frames`, f.length, '| lit on another row', wrong.length, '|', JSON.stringify(runs));
  if (!f.some(x => x.lit === '0')) console.log(`FAIL round ${round}: the first row shown never had the cursor (test did not reach the case)`);
  if (wrong.length) console.log(`FAIL round ${round}: the cursor was drawn on another row than the first shown in ${wrong.length} frames, first at ${wrong[0].t}ms`);
  // Once drawn, it stays: the copy's cursor faded out under the wait rule and
  // no row had one for ~0.4s until Gmail's list came (live 2026-12-19, Q86).
  const first = f.findIndex(x => x.lit === '0');
  const gone = first < 0 ? [] : f.slice(first).filter(x => x.n && !x.lit);
  if (gone.length) console.log(`FAIL round ${round}: no row had the cursor in ${gone.length} frames after it was drawn, first at ${gone[0].t}ms`);
}
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);

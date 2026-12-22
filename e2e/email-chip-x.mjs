// Right split, in a bundle, an email open: the x on its label chips. Our
// action row reaches over the chips' line, and its empty part took the click:
// neither a chip nor its x could be clicked (live 2026-12-22, Q162). With the
// click through, Gmail takes the label off and keeps the email open, and the
// row stayed in the list ~0.9s, then popped out. Off the bundle's label or off
// Inbox the row must leave at once; another label's x keeps it.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 2000, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => { for (const [k, v] of Object.entries({ 'fake-split': '1', 'fake-more-news': '4', 'fake-chip-x': '1' })) localStorage.setItem(k, v); });
for (const [name, leaves] of [['Newsletters', true], ['Inbox', true], ['Work', false]]) {
  await page.reload();
  await page.evaluate(() => {
    // Gmail's toolbar with an email open, nested as live (as in read-top.mjs).
    const b = (a) => `<div class="T-I ${a.startsWith('.') ? a.slice(1) : ''}"${a && !a.startsWith('.') ? ` act="${a}"` : ''} style="width:20px;height:20px;margin:0 12px;background:#888"></div>`;
    const grp = (acts, gap) => `<div class="G-Ni${gap ? ' G-aE' : ''}" style="display:flex;margin-left:-12px;margin-right:${gap ? 20 : 0}px;padding-right:8px">${acts.map(b).join('')}</div>`;
    const t = document.createElement('div');
    t.className = 'G-atb';
    t.innerHTML = `<div class="nH aqK" style="display:flex"><div class="Cq aqL" style="padding-left:12px"><div class="bzn"><div class="G-tF" style="display:flex">${grp([''])}${grp(['7', '9', '10'], 1)}${grp(['2', '290', '95'], 1)}${grp(['8', '.mw', '358'])}${grp(['20']).replace('display:flex', 'display:none')}${grp(['.nf'])}</div></div></div><div class="Cr aqJ" style="margin-left:auto;width:300px;height:20px;flex:none">1–2 of 2</div></div>`;
    document.querySelector('[role=main]').prepend(t);
  });
  await page.waitForTimeout(4500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(3500);
  const open = await page.evaluate((extra) => {
    const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent);
    rows.forEach(r => r.classList.remove('btb')); rows[2].classList.add('btb'); rows[2].focus();
    const id = +rows[2].querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':')[1] - 1000;
    if (extra && !data[id][2].includes(extra)) data[id][2].push(extra);
    return rows[2].querySelector('[name]').getAttribute('name');
  }, leaves ? null : name);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(1500);
  const at = await page.evaluate((name) => {
    const on = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); const x = b.left + b.width / 2, y = b.top + b.height / 2; return { x, y, top: document.elementFromPoint(x, y) === el, over: document.elementFromPoint(x, y)?.className }; };
    // The row of actions, on the chips' line: where its empty part lies.
    const row = document.querySelector('.G-atb .G-tF').getBoundingClientRect();
    const x = document.querySelector(`.Nu.S3 .hO[data-name="${name}"]`);
    return { x: on(x), chip: on(x?.previousElementSibling), act: on(document.querySelector('.G-atb [act="7"]')), covered: !!x && row.top < x.getBoundingClientRect().bottom && row.bottom > x.getBoundingClientRect().top && row.right > x.getBoundingClientRect().right };
  }, name);
  console.log(name, 'open', open, JSON.stringify(at));
  if (!at.covered) console.log(`FAIL ${name}: the test's action row does not lie over the chips, nothing is tested`);
  if (!at.x?.top) console.log(`FAIL ${name}: the chip's x is under .${at.x?.over}`);
  if (!at.chip?.top) console.log(`FAIL ${name}: the chip is under .${at.chip?.over}`);
  if (!at.act?.top) console.log(`FAIL ${name}: Archive no longer takes a click`);
  await page.evaluate((open) => {
    window.__f = []; const t0 = performance.now();
    const loop = () => {
      const row = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(r => r.querySelector('[name]')?.getAttribute('name') === open);
      window.__f.push([Math.round(performance.now() - t0), !row || !row.offsetParent ? 'x' : +getComputedStyle(row).opacity > 0.5 ? 'V' : 'f']);
      if (performance.now() - t0 < 1600) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }, open);
  if (at.x?.top) await page.mouse.click(at.x.x, at.x.y);
  await page.waitForTimeout(1900);
  const f = await page.evaluate(() => window.__f);
  const fullUntil = Math.max(0, ...f.filter(([, s]) => s === 'V').map(([t]) => t)), gone = f.find(([, s]) => s === 'x')?.[0];
  const shown = await page.evaluate(() => [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent)?.querySelector('h2.hP')?.textContent ?? null);
  console.log(name, 'x → shows', shown, '| row fully shown until', fullUntil, 'ms, gone at', gone);
  if (leaves && fullUntil > 350) console.log(`FAIL ${name}: the row stayed in the list ${fullUntil}ms`);
  if (leaves && gone === undefined) console.log(`FAIL ${name}: the row never left`);
  if (!leaves && gone !== undefined) console.log(`FAIL ${name}: the row left though it keeps the bundle's label`);
  if (shown !== open) console.log(`FAIL ${name}: the pane shows ${shown}, not ${open}`);
}
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);

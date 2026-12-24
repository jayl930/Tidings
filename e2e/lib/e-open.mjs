// What e-open-slow and e-open-end share: an email open in the right split, in a bundle, a key that takes it out of the
// list, and where Gmail and the pane are afterwards. The stand-in page's Gmail takes its own step to the next email
// and acts on a j or k of a script as late as each run says.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './close-welcome.mjs';
// step: Gmail's own step to the next email, ms after it got the key. j: a j is acted on that many ms after it was sent.
export const QUICK = { step: 60, j: 0 }, LIVE = { step: 180, j: 40 }, SLOW = { step: 260, j: 200 };

/**
 * runs: [key, how, gmail, at]. at: which row is open. 'mid' (when left out): the third, with rows above and below it.
 * 'end': the last one. 'top': the first one. Ends the process: 0 when every run did what it should.
 */
export async function eOpen(RUNS) {
  const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  const errs = [], fails = []; page.on('pageerror', e => errs.push(String(e)));
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  for (const [key, how, gmail, at = 'mid'] of RUNS) {
    await page.evaluate(({ step, j }) => {
      for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-late': 1, 'fake-more-news': 4, 'fake-split-step-ms': step, 'fake-j-ms': j })) v ? localStorage.setItem(k, String(v)) : localStorage.removeItem(k);
    }, gmail);
    await page.reload();
    await page.waitForTimeout(4500);
    await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
    await page.waitForTimeout(3500);
    // The third row: two rows above it, and two or more below. Or the last row, or the first.
    const names = await page.evaluate((at) => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); const row = rows[at === 'end' ? rows.length - 1 : at === 'top' ? 0 : 2]; rows.forEach(r => r.classList.remove('btb')); row.classList.add('btb'); row.focus(); return rows.map(r => r.querySelector('[name]').getAttribute('name')); }, at);
    const i = at === 'end' ? names.length - 1 : at === 'top' ? 0 : 2;
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(1200);
    const before = await page.evaluate(() => ({ gone: data.filter(d => d[5]).length, jk: window.__jkSent || 0 }));
    await page.keyboard.press(key);
    await page.waitForTimeout(gmail.step + gmail.j + 2400);
    const end = await page.evaluate(() => ({
      shown: [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent)?.querySelector('h2.hP')?.textContent ?? null,
      gone: data.filter(d => d[5]).map(d => d[0]),
      // How many times Gmail was sent on to another email with one in its pane (a j or a k).
      jk: window.__jkSent || 0,
      cursor: [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA.btb')].filter(r => r.offsetParent).map(r => r.querySelector('[name]').getAttribute('name')),
    }));
    // Where Gmail goes by itself: the email below (above, for ]). Where it has none that way, the one on the other side comes by our key.
    const open = names[i], own = key === ']' ? names[i - 1] : names[i + 1], want = own ?? (key === ']' ? names[i + 1] : names[i - 1]);
    const name = `${key}${at === 'mid' ? '' : ' on the ' + (at === 'end' ? 'last' : 'first') + ' row'}, Gmail ${how}`;
    const sent = end.jk - before.jk;
    console.log(name, '| open', open, '→ shows', end.shown, '| cursor on', JSON.stringify(end.cursor), '| archived', JSON.stringify(end.gone), '| sent on', sent, 'time(s)');
    if (end.shown !== want) fails.push(`${name}: the pane shows ${end.shown}, not ${want}`);
    if (end.cursor.join() !== want) fails.push(`${name}: Gmail's cursor is on ${JSON.stringify(end.cursor)}, not on ${want} alone`);
    if (end.gone.length !== before.gone + 1 || !end.gone.includes(open)) fails.push(`${name}: archived ${JSON.stringify(end.gone)}, not ${open} alone`);
    if (own !== undefined && sent) fails.push(`${name}: Gmail was sent on to another email ${sent} time(s), which it does by itself`);
    if (own === undefined && sent !== 1) fails.push(`${name}: Gmail was sent on to another email ${sent} time(s), not once: it has none to go on to by itself`);
    if (at === 'mid') continue;
    // One step from there goes one email on: nothing is passed over.
    await page.keyboard.press(at === 'end' ? 'ArrowUp' : 'ArrowDown');
    await page.waitForTimeout(1500);
    const then = await page.evaluate(() => [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent)?.querySelector('h2.hP')?.textContent ?? null);
    const next = at === 'end' ? names[i - 2] : names[i + 2];
    console.log(name, '| then', at === 'end' ? '↑' : '↓', '→ shows', then);
    if (then !== next) fails.push(`${name}: one step on the pane shows ${then}, not ${next}`);
  }
  if (errs.length) fails.push(...errs);
  console.log(fails.length ? `FAIL\n${fails.join('\n')}` : 'PASS');
  await ctx.close(); process.exit(fails.length ? 1 : 0);
}

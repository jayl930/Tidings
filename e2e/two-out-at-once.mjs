// e, e in a list 0.15s apart, Gmail's cursor still on the row before (live 0.2-0.3s).
// - The second row leaves at once: it waited for that cursor, two moves with a stop in between (live 2026-12-23, Q291).
// - Gmail archives exactly the rows that left, e e e too, and nothing but them.
// - z before Gmail got the second e: that row is back and Gmail never archives it. The first stays archived.
// - Another bundle clicked before Gmail got the second e: it goes there after it. The email was back the next time (Q292).
// - On that bundle's copy, coming back: e, ←, z, with and without a click on the email first. z is for that e; it undid
//   one Gmail had done before (Q293).
// node e2e/two-out-at-once.mjs <extension dir> <fixture.html>
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const [extDir, fixturePath] = process.argv.slice(2);
const fixture = fs.readFileSync(fixturePath, 'utf8');
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`],
  viewport: { width: 1280, height: 800 },
});
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage(), errs = [], fails = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript(() => {
  for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-more-news': 30, 'fake-late-out': 1700 })) localStorage.setItem(k, String(v));
  const id = (r) => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id');
  window.__out = [];
  window.__sent = [];
  // Gmail is busy with each key it gets, and takes its time.
  document.addEventListener('keydown', (e) => {
    if (!['x', 'e', '*', 'n', 'j'].includes(e.key)) return;
    if (e.key === 'e') window.__sent.push(performance.now());
    for (const end = performance.now() + 60; performance.now() < end;);
  });
  addEventListener('keydown', (e) => { if (e.isTrusted) window.__last = performance.now(); }, true);
  new MutationObserver((ms) => {
    for (const m of ms) if (m.target.matches?.('tr.zA[data-gb-out]') && m.oldValue === null) window.__out.push([id(m.target), Math.round(performance.now() - window.__last)]);
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-gb-out'], attributeOldValue: true });
});
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
const bundle = async (t) => {
  const [x, y] = await page.evaluate((t) => {
    const b = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes(t)).getBoundingClientRect();
    return [b.x + 40, b.y + b.height / 2];
  }, t);
  await page.mouse.click(x, y);
};
await bundle('Newsletters');
await page.waitForTimeout(3500);
for (let i = 0; i < 2; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(300); }

const list = () => page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main]:not([id]) tr.zA')].filter((r) => r.offsetParent && !r.hasAttribute('data-gb-out'));
  const id = (r) => r?.querySelector('[data-thread-id]')?.getAttribute('data-thread-id');
  return { ids: rows.map(id), at: id(rows.find((r) => r.classList.contains('btb'))) };
});
async function round(name, keys, gone, ahead) {
  const was = await list(), i = was.ids.indexOf(was.at);
  await page.evaluate(() => { window.__out = []; window.__sent = []; });
  // ms null: the next key is on its way before this one is answered. On a slow machine the answer took so long that the second e had reached Gmail before the z.
  const sent = [];
  for (const [k, ms] of keys) {
    sent.push(page.keyboard.press(k));
    if (ms === null) continue;
    await sent.at(-1);
    await page.waitForTimeout(ms);
  }
  await Promise.all(sent);
  await page.waitForTimeout(4200);
  const now = await list(), out = await page.evaluate(() => ({ out: window.__out, sent: window.__sent.length }));
  const want = was.ids.filter((_, n) => n < i || n >= i + gone);
  console.log(name, JSON.stringify(out));
  if (i < 0) fails.push(`${name}: no cursor to start from`);
  if (now.ids.join() !== want.join()) fails.push(`${name}: gone ${was.ids.filter((x) => !now.ids.includes(x))}, not the ${gone} from the cursor on`);
  if (out.sent !== gone) fails.push(`${name}: Gmail got e ${out.sent} times, not ${gone}`);
  if (now.at !== want[i]) fails.push(`${name}: cursor on ${now.at}, not ${want[i]}`);
  if (ahead && out.out[1]?.[1] > 60) fails.push(`${name}: the second row left ${out.out[1][1]}ms after its key`);
  if (ahead && out.out.length < 2) fails.push(`${name}: only ${out.out.length} rows left`);
}
await round('e e', [['e', 150], ['e', 0]], 2, true);
await round('e e, sooner', [['e', 70], ['e', 0]], 2, true);
await round('e e e', [['e', 150], ['e', 150], ['e', 0]], 3, true);
await round('e e z', [['e', 90], ['e', null], ['z', 0]], 1, false);

const start = await list(), i = start.ids.indexOf(start.at);
await page.keyboard.press('e');
await page.waitForTimeout(90);
await page.keyboard.press('e');
await page.waitForTimeout(40);
const copyRow = (id) => page.evaluate((id) => {
  const c = [...document.querySelectorAll('#gb-snap tr.zA')].find((r) => r.querySelector('[data-thread-id]').getAttribute('data-thread-id') === id)?.lastElementChild.getBoundingClientRect();
  return c && [c.x + c.width / 2, c.y + c.height / 2];
}, id);
for (const click of [false, true]) {
  const name = `e e, another bundle, back, ${click ? 'click ' : ''}e ← z`;
  await bundle('Work');
  await page.waitForTimeout(2500);
  // Gmail takes its time over the next list.
  await page.evaluate(() => localStorage.setItem('fake-route-delay', '1200'));
  await bundle('Newsletters');
  await page.waitForSelector('#gb-snap tr.zA', { timeout: 3000 });
  await page.waitForTimeout(250);
  const id = start.ids[click ? 1 : 0];
  if (click) {
    await page.mouse.click(...(await copyRow(id)));
    await page.waitForTimeout(80);
  }
  for (const k of ['e', 'ArrowLeft', 'z']) {
    if (!(await page.evaluate(() => !!document.getElementById('gb-snap')))) fails.push(`${name}: the copy was gone before ${k}, nothing checked`);
    await page.keyboard.press(k);
    await page.waitForTimeout(60);
  }
  await page.waitForTimeout(4000);
  await page.evaluate(() => localStorage.removeItem('fake-route-delay'));
  const end = await list(), left = start.ids.filter((x) => !end.ids.includes(x));
  console.log(name, JSON.stringify({ left, at: end.at, id }));
  if (left.join() !== start.ids.slice(i, i + 2).join()) fails.push(`${name}: gone at the end ${left}, not ${start.ids.slice(i, i + 2)}`);
  if (end.at !== id) fails.push(`${name}: the cursor is on ${end.at}, not on the email back, ${id}`);
}
if (errs.length) fails.push(...errs);
await ctx.close();
console.log(fails.length ? `FAIL\n${fails.join('\n')}` : 'PASS');
process.exit(fails.length ? 1 : 0);

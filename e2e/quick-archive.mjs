// e and what comes at once after it, in a real browser on the stand-in for Gmail's page (e2e/lib/v2.mjs).
// - e and then a click of the mouse on another bundle, at once: that bundle is on screen, and the mail that was archived in
//   Gmail is the one the cursor was on, and no other. In the list and with an email up, and right after a step of the
//   cursor. At several paces.
// - e, e and e on ticked rows, in a short list and in a long one: the browser works out styles and layout no more often for
//   the long one. (Each row below was once sent on its way with a layout of its own: 57 rows froze real Gmail for 0.23 s at
//   the second e, live 2026-12-22.) Counted by the browser itself, over CDP. The two lists are held against each other: how
//   often it is in all goes by the machine.
import { begun, check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, header, idOf, launch, mail, report, sight, stageIs, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();

/** A tab with this mail, the bundle of `label` on screen. */
async function open(mails, label, more = {}) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  b.serve(await fakeGmail({ quirks: { bySelf: 0 }, mails, ...more }));
  await page.goto(GMAIL + '#inbox');
  await until(page, () => /^list/.test(document.documentElement.getAttribute('data-tidings-stage') ?? ''), null, 30_000);
  await begun(page);
  await onto(label);
  await page.mouse.move(0, 0);
}
const onto = async (label) => {
  await clickBundle(page, 'label:' + label);
  await until(page, (l) => document.querySelector('#tidings-list > .tidings-head')?.shadowRoot?.querySelector('h1')?.textContent === l, label);
};
const did = () => page.evaluate(() => window.gmail.did.map((d) => [d.op.type, ...d.ids]));

// ---- e, and a click on a bundle ----
const MAILS = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(n, { unread: false, labels: [n > 4 ? 'Work' : 'News'] }));
const NEWS = [4, 3, 2, 1].map(idOf);
for (const split of [false, true]) {
  await open(MAILS, 'Work', { split });
  let left = [8, 7, 6, 5];
  const gone = [];
  for (const [how, keys, pace] of [
    ['e', ['e'], 0],
    ['j, e', ['j', 'e'], 0],
    ['an email up, e', ['Enter', 'e'], 60],
  ]) {
    const what = `${split ? 'split, ' : ''}${how}, a click on a bundle`;
    // (The cursor starts on the first row of the bundle each time.)
    const meant = left[keys[0] === 'j' ? 1 : 0];
    if (keys[0] === 'Enter') {
      await page.keyboard.press('Enter');
      await until(page, (id) => window.gmail.opened === id, idOf(meant));
      await stageIs(page, split ? 'read-split' : 'read');
      await page.waitForTimeout(500);
      await page.keyboard.press('e');
    } else for (const key of keys) await page.keyboard.press(key);
    if (pace) await page.waitForTimeout(pace);
    await clickBundle(page, 'label:News');
    await page.mouse.move(0, 0);
    gone.push(meant);
    left = left.filter((n) => n !== meant);
    await until(page, (id) => !window.gmail.box.get(id).inbox, idOf(meant), 20_000).catch(() => {});
    await page.waitForTimeout(1500);
    const s = await sight(page);
    check(`${what}: the bundle is on screen with its mail, and no email is up`, [(await header(page)).name, s.stage, s.rows, s.email], ['News', 'list', NEWS, null]);
    check(`${what}: Gmail archived the mail that was meant, and did nothing else`, (await did()).filter(([op]) => op !== 'read'), gone.map((n) => ['archive', idOf(n)]));
    await onto('Work');
    await page.mouse.move(0, 0);
    check(`${what}: back on the first bundle it is without that mail`, (await sight(page)).rows, left.map(idOf));
  }
}

// ---- what e costs the browser ----
const cdp = await b.ctx.newCDPSession(page);
await cdp.send('Performance.enable');
const count = async () => {
  const { metrics } = await cdp.send('Performance.getMetrics');
  return ['RecalcStyleCount', 'LayoutCount'].map((name) => metrics.find((m) => m.name === name).value);
};
/** The keys pressed before the counting starts, and those that are counted. */
const WAYS = { 'e, e': [[], ['e', 'e']], 'e on two ticked rows': [['x', 'j', 'x'], ['e']] };
/** How often styles and layout were worked out for each of these in a list of so many rows, until the rows stand again: the lesser of two times, for what else the page does in that time is not the keys' doing. */
async function passes(rows) {
  await open(Array.from({ length: rows }, (_, i) => mail(rows - i, { unread: false, labels: ['Work'] })), 'Work');
  const least = {};
  for (let run = 0; run < 2; run++)
    for (const [how, [before, keys]] of Object.entries(WAYS)) {
      for (const key of before) await page.keyboard.press(key);
      await page.waitForTimeout(1000);
      const from = await count();
      for (const [i, key] of keys.entries()) {
        if (i) await page.waitForTimeout(100);
        await page.keyboard.press(key);
      }
      await page.waitForTimeout(500);
      const now = (await count()).map((n, i) => n - from[i]);
      least[how] = now.map((n, i) => Math.min(n, least[how]?.[i] ?? Infinity));
      await page.waitForTimeout(2000);
    }
  return { out: rows - (await sight(page)).rows.length, least };
}
const [few, many] = [await passes(10), await passes(70)];
console.log(`     [styles, layouts]: ${JSON.stringify({ few, many })}`);
check('all rows are out, of the short list and of the long one', [few.out, many.out], [8, 8]);
// (60 rows more: a pass for each would be 60 more, one for each row in sight some 10.)
for (const how of Object.keys(WAYS))
  check(`${how}: styles and layout are worked out no more often for a long list`, many.least[how].map((n, i) => n - few.least[how][i] <= 6 || [few.least[how][i], n]), [true, true]);
report(b.errs);
await b.close();

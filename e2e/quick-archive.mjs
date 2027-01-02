// e and what comes at once after it, in a real browser on the stand-in for Gmail's page (e2e/lib/v2.mjs).
// - e and then a click of the mouse on another bundle, at once: that bundle is on screen, and the mail that was archived in
//   Gmail is the one the cursor was on, and no other. In the list and with an email up, and right after a step of the
//   cursor. At several paces.
// - e, e and e on ticked rows, in a short list and in a long one: our script never has the browser work out styles or
//   layout row by row. (Each row below was once sent on its way with a layout of its own: 57 rows froze real Gmail for
//   0.23 s at the second e, live 2026-12-22.) Read from the browser's own trace, which says of each pass what script asked
//   for it. The passes nobody asked for, one for each frame painted while the rows glide, go by the pace of the machine and
//   are not judged.
import { begun, check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, header, idOf, launch, mail, report, resting, sight, stageIs, until } from './lib/v2.mjs';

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
    // (With an email up Gmail brings up the next one by itself a second after e, and ours closes that: judged once Gmail is back where it is to be.)
    await page.waitForTimeout(1500);
    await resting(page);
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
/** What the browser did during this, as its trace has it. */
async function traced(during) {
  const events = [];
  const got = ({ value }) => events.push(...value);
  cdp.on('Tracing.dataCollected', got);
  const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
  const includedCategories = ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.stack'];
  await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories } });
  await during();
  await cdp.send('Tracing.end');
  await done;
  cdp.off('Tracing.dataCollected', got);
  return events;
}
/** How often each place in our script (all the calls that lead to it) had styles or layout worked out within one task of the browser, the most first: [times, what, the last calls]. */
function forced(events) {
  const tasks = events.filter((e) => e.name === 'RunTask' && e.ph === 'X');
  const times = new Map();
  for (const e of events) {
    if (!/^(UpdateLayoutTree|Layout)$/.test(e.name)) continue;
    const calls = e.args.beginData?.stackTrace ?? e.args.data?.stackTrace ?? [];
    if (!calls.some((c) => c.url.startsWith('chrome-extension:'))) continue;
    const task = tasks.findIndex((t) => t.pid === e.pid && t.tid === e.tid && e.ts >= t.ts && e.ts < t.ts + t.dur);
    const key = JSON.stringify([task, e.name, calls.map((c) => `${c.functionName}:${c.lineNumber}:${c.columnNumber}`).join(' < ')]);
    times.set(key, (times.get(key) ?? 0) + 1);
  }
  return [...times]
    .map(([key, n]) => [n, JSON.parse(key)])
    .map(([n, [, what, where]]) => [n, what, where.split(' < ').slice(0, 4).join(' < ')])
    .sort((a, b) => b[0] - a[0]);
}
/** The keys pressed before the counting starts, and those that are counted. */
const WAYS = { 'e, e': [[], ['e', 'e']], 'e on two ticked rows': [['x', 'j', 'x'], ['e']] };
/** What our script had worked out for each of these, twice over, in a list of so many rows, until the rows stand again. */
async function passes(rows) {
  await open(Array.from({ length: rows }, (_, i) => mail(rows - i, { unread: false, labels: ['Work'] })), 'Work');
  const runs = Object.fromEntries(Object.keys(WAYS).map((how) => [how, []]));
  for (let run = 0; run < 2; run++)
    for (const [how, [before, keys]] of Object.entries(WAYS)) {
      for (const key of before) await page.keyboard.press(key);
      await page.waitForTimeout(1000);
      const events = await traced(async () => {
        for (const [i, key] of keys.entries()) {
          if (i) await page.waitForTimeout(100);
          await page.keyboard.press(key);
        }
        await page.waitForTimeout(500);
      });
      runs[how].push(forced(events));
      await page.waitForTimeout(2000);
    }
  return { out: rows - (await sight(page)).rows.length, runs };
}
// (A place asks once or twice in a task, however long the list is. Asked row by row it is once for each row that moves.)
const OFTEN = 4;
for (const rows of [10, 70]) {
  const { out, runs } = await passes(rows);
  check(`${rows} rows: all that were archived are out`, out, 8);
  for (const [how, each] of Object.entries(runs)) {
    console.log(`     ${rows} rows, ${how}: at most ${each.map((places) => places[0]?.[0])} from one place in one task`);
    check(`${rows} rows, ${how}: the trace has what our script asked for`, each.map((places) => places.length > 0), [true, true]);
    check(`${rows} rows, ${how}: styles and layout are not worked out row by row`, each.flat().filter(([n]) => n >= OFTEN), []);
  }
}
report(b.errs);
await b.close();

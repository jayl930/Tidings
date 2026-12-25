// The label chips on our own rows in the new structure (lib/engine/chips.ts), in a real browser with the extension
// loaded and the tab switched to it, on the stand-in of the unit tests in a real tab (e2e/lib/v2.mjs):
// - the chip is on our row in the first frame after the key that puts the label on, in the label's own colours, and
//   gone in the first frame after the key that takes it off;
// - nothing about the row changes when Gmail draws its own a moment later (with an email open: once that is closed);
// - every row stays as high as it was and stands where it stood, with wide rows and with the narrow ones beside an
//   email.
// It says how long both take, from the key. (What the picker and Gmail's menu do meanwhile is v2-label.mjs's.)
import { begun, check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, stageIs, switchTab, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
await b.ctx.addInitScript(() => window.addEventListener('keydown', (e) => window.__enter?.(e), true));
const page = await b.ctx.newPage();
const HAVE = { 8: ['Alpha'], 6: ['Beta'], 2: ['Alpha', 'Beta'] };
const MAILS = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(n, { unread: false, labels: HAVE[n] ?? [] }));
// The colours of the labels: of the chip, and of its text.
const TINTS = { Alpha: ['#16a765', '#04502e'], Beta: ['#fb4c2f', '#ffffff'], 'Projects/Atlas': ['#4986e7', '#ffffff'] };
const GREEN = ['rgb(22, 167, 101)', 'rgb(4, 80, 46)'];
const BLUE = ['rgb(73, 134, 231)', 'rgb(255, 255, 255)'];
const GREY = ['rgb(221, 221, 221)', 'rgb(102, 102, 102)'];

/** A tab on Gmail's page with these settings, switched to the new structure, our list up and the inbox read. */
async function open(setup) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, tints: TINTS, labels: ['Projects/Atlas'], ...setup }));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await begun(page);
}
const press = async (...keys) => {
  for (const k of keys) await page.keyboard.press(k);
};
/** Everything asked of Gmail has been answered, and drawn. */
const settled = () => page.waitForTimeout(2600);
const frames = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

/** The next Enter is timed: from the key to `label`'s chip on our row (or its going, with `on` false) and to the same on Gmail's own, and whether the first frame after the key has it. */
const timeEnter = (id, label, on) =>
  page.evaluate(
    ([id, label, on]) => {
      window.__watch?.disconnect();
      const has = (row) => !!row && [...row.querySelectorAll('.at')].some((c) => c.getAttribute('title') === label) === on;
      const ours = () => has(document.querySelector(`#tidings-list [data-tidings-row="${id}"]`));
      const theirs = () => has(document.querySelector(`div.nH.bkK tr.zA:has([data-thread-id="#${id}"])`));
      const t = (window.__chip = { key: null, ours: null, frame: null, theirs: null });
      window.__enter = (e) => {
        if (e.key !== 'Enter' || t.key !== null) return;
        t.key = e.timeStamp;
        requestAnimationFrame(() => (t.frame = ours()));
      };
      window.__watch = new MutationObserver(() => {
        if (t.key === null) return;
        const now = performance.now() - t.key;
        if (t.ours === null && ours()) t.ours = now;
        if (t.theirs === null && theirs()) t.theirs = now;
      });
      window.__watch.observe(document.body, { childList: true, subtree: true });
    },
    [id, label, on],
  );
const timed = async () => {
  await frames();
  return page.evaluate(() => window.__chip);
};
/** Our row's line with the chips as it is written, how the chips are drawn, how high every row of ours is, and where this one stands. */
const rowNow = (id) =>
  page.evaluate((id) => {
    const row = document.querySelector(`#tidings-list [data-tidings-row="${id}"]`);
    return {
      line: row.querySelector('.xT').innerHTML,
      chips: [...row.querySelectorAll('.at')].map((c) => [c.getAttribute('title'), c.textContent, getComputedStyle(c).backgroundColor, getComputedStyle(c.querySelector('.av')).color]),
      high: [...new Set([...document.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => r.getBoundingClientRect().height))],
      top: row.getBoundingClientRect().top,
    };
  }, id);

for (const split of [false, true]) {
  await open({ split });
  const how = split ? 'narrow rows, an email up beside them' : 'wide rows';
  const id = idOf(7);
  /** Gmail's own row is drawn anew: at once in its list, with an email open once that is closed. */
  const drawn = async () => {
    await settled();
    if (!split) return;
    await press('Escape');
    await until(page, () => window.gmail.opened === null);
    await settled();
  };
  const read = async () => {
    if (!split) return;
    await press('Enter');
    await until(page, (want) => window.gmail.opened === want, id);
    await stageIs(page, 'read-split');
    await settled();
  };
  await press('j');
  await read();
  const was = await rowNow(id);
  await timeEnter(id, 'Alpha', true);
  await press('l', 'a', 'l', 'Enter', 'Escape');
  const at = await rowNow(id);
  check(`${how}: the first frame after the key has the chip`, (await timed()).frame, true);
  check(`${how}: in the label's own colours`, at.chips, [['Alpha', 'Alpha', ...GREEN]]);
  check(`${how}: every row is as high as before, and this one stands where it stood`, [at.high, at.top], [was.high, was.top]);
  await drawn();
  const t = await timed();
  console.log(`${how}: from the key to the chip on our row ${t.ours?.toFixed(1)}ms, on Gmail's own ${t.theirs?.toFixed(0)}ms`);
  check(`${how}: nothing about the row's line changes when Gmail has drawn its own`, [t.theirs !== null, (await rowNow(id)).line], [true, at.line]);
  // Off it again.
  await read();
  await timeEnter(id, 'Alpha', false);
  await press('l', 'a', 'l', 'Enter', 'Escape');
  check(`${how}: taken off, the row is as it was, in the first frame`, [await rowNow(id), (await timed()).frame], [was, true]);
  // One that no row has: grey until Gmail says its colours.
  await settled();
  await press('l', 'a', 't', 'l', 'Enter', 'Escape');
  check(`${how}: a label no row had yet`, (await rowNow(id)).chips, [['Projects/Atlas', 'Atlas', ...GREY]]);
  await drawn();
  check(`${how}: and once Gmail has drawn it`, (await rowNow(id)).chips, [['Projects/Atlas', 'Atlas', ...BLUE]]);
}

report(b.errs);
await b.close();

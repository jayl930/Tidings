// An email read in Gmail's split layout stands in the new structure exactly where it stands in the structure in
// use, which is the approved look: the same email is opened in both, in the same window on the same page
// (e2e/lib/v2.mjs), and every box is compared (1px at the most): the subject, each of Gmail's buttons for the
// email, its label chips, the start of the email's text, the divider, our list and its header, the folded panel.
// - For a subject of one line, one of several lines, a short one with more labels than fit beside the buttons,
//   and one without any label. On a window as wide as the one measured live, and a wider one.
// - Whether Gmail's own reader starts an email 46px from the column's edge or 72px, where the split layout's pane has
//   it: both were seen live.
// - Scrolled, the buttons go up with the email in both.
// - A window that changes its width while an email is up leaves everything in its place.
// - An email that comes after another is laid out as if it had come up first.
// - So is one that comes up because the one before was archived, while the rows of our list close up (v2-motion.mjs
//   looks at the frames of that).
// - In a window of 1024px, where the buttons are a little too wide for the column, they stand closer and stay on one line
//   (the structure in use puts them over its list there, where ours has a toolbar): the email starts no further down than
//   in a wide window. Made wide again everything is in its place.
// - An email that has the screen to itself stands as Gmail has it, the same in both.
// With BOXES=1 every box is printed.
import { check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, idOf, inUse, launch, mail, report, stageIs, switchTab, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const LONG = 'A subject with enough words in it that it goes on for more than one line in any window we look at here';
const kinds = {
  12: { subject: 'Short', labels: ['Work'] },
  2: { subject: 'The one after it', labels: ['Work'] },
  9: { subject: LONG, labels: ['Work'] },
  6: { subject: 'Labels', labels: ['Work', 'Receipts/Of a long name', 'Travel/Of a long name', 'Family'] },
  3: { subject: 'Bare', bare: true },
};
/** (All of them are Work's: in both structures it is read from that bundle, whose list has the header above it.) */
const MAILS = Array.from({ length: 12 }, (_, i) => mail(12 - i, { unread: false, labels: ['Work'], ...kinds[12 - i] }));

/** Gmail's reader as it was seen another time: it starts an email as far in as the split layout's pane does. */
const AT_72 = 'div.fake-top, div.bh { padding-left: 72px; }';

/** The page in one structure ('0' the one in use, '1' the new one), its list up. `css`: more rules of Gmail's. */
async function open(mode, split, css = '') {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, mode);
  b.serve(await fakeGmail({ mails: MAILS, split, quirks: { bySelf: 0 } }, css));
  await page.goto(GMAIL + '#inbox');
  if (mode === '0') return inUse(page, 'Work');
  await until(page, () => /^list/.test(document.documentElement.getAttribute('data-tidings-stage') ?? ''), null, 30_000);
  await clickBundle(page, 'label:Work');
}
/** The email `n` up, and everything at rest. */
async function read(mode, n, split) {
  const row = mode === '1' ? `#tidings-list [data-tidings-row="${idOf(n)}"] .bog` : `div[role="main"] tr.zA:has([data-thread-id="#${idOf(n)}"]) .bog >> visible=true`;
  await page.locator(row).first().click();
  await upNow(mode, n, split);
}
async function upNow(mode, n, split) {
  await until(page, (id) => [...document.querySelectorAll('div[role="main"] h2.hP')].some((h) => h.offsetWidth && h.getAttribute('data-thread-perm-id') === id), idOf(n));
  if (mode === '1') await stageIs(page, split ? 'read-split' : 'read');
  await page.waitForTimeout(700);
}
/** Without the label chips Gmail shows on it: an email that has none. */
const bare = () => page.evaluate(() => {
  document.querySelector('div[role="main"] h2.hP + *')?.remove();
  dispatchEvent(new Event('resize'));
});
const boxesOf = (mode) => page.evaluate((mode) => {
  const seen = (s) => [...document.querySelectorAll(s)].filter((e) => e.getBoundingClientRect().width > 0);
  const box = (e, only) => {
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return (only ?? ['left', 'top', 'width', 'height']).map((k) => Math.round(r[k] * 10) / 10);
  };
  const one = (s, only) => box(seen(s)[0], only);
  const old = mode === '0';
  const out = {
    subject: one('div[role="main"] h2.hP'),
    body: one('div[role="main"] .a3s'),
    panel: one(old ? 'gmail-bundles-panel' : '#tidings-panel'),
    divider: one(old ? 'div[role="main"] .Nt' : '#tidings-divide'),
    // (The structure in use has Gmail's own list there, which reaches up behind the header.)
    list: one(old ? 'div[role="main"] .Nu.tf' : '#tidings-list'),
    header: one(old ? '.gmail-bundles-header-slot' : '#tidings-list > .tidings-head'),
  };
  seen('div[role="main"] .ahR').forEach((e, i) => (out['chip ' + i] = box(e)));
  for (const e of seen(old ? 'div[role="main"] .G-atb .T-I, div.aeH .T-I' : 'div.aeH .T-I')) if (!['', 'Select', 'Refresh', 'Back to Inbox', 'Toggle split pane mode', 'Input tools', 'Select input tool'].includes(e.title)) out[e.title] = box(e);
  return out;
}, mode);
const scroll = (y) => page.evaluate(async (y) => {
  for (let e = document.querySelector('div[role="main"] h2.hP'); e; e = e.parentElement) if (/auto|scroll/.test(getComputedStyle(e).overflowY)) { e.scrollTop = y; break; }
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}, y);

/** What differs by more than 1px, of what `was` has: nothing, it should be. */
const apart = (was, is) => Object.fromEntries(Object.keys({ ...was, ...is }).filter((k) => (was[k] || is[k]) && (!was[k] || !is[k] || was[k].some((v, i) => Math.abs(v - is[k][i]) > 1))).map((k) => [k, [was[k] ?? null, is[k] ?? null]]));
const show = (what, was, is) => process.env.BOXES && console.log(what, JSON.stringify({ was, is }));

for (const [width, css] of [[1275, ''], [1600, ''], [1275, AT_72]]) {
  await page.setViewportSize({ width, height: 800 });
  const all = {};
  const wide = `${width} wide${css && ', the reader starting at 72'}`;
  for (const mode of ['0', '1']) {
    await open(mode, true, css);
    // (One after the other on the same page: each next one is laid out as if it had come up first.)
    for (const n of [9, 12, 6, 3]) {
      await read(mode, n, true);
      if (kinds[n].bare) {
        await bare();
        await page.waitForTimeout(200);
      }
      const at = (all[n] ??= {});
      at[mode] = await boxesOf(mode);
      await scroll(50);
      at['scrolled' + mode] = await boxesOf(mode);
      await scroll(0);
    }
  }
  for (const [n, at] of Object.entries(all)) {
    const what = `${wide}, "${kinds[n].subject.slice(0, 20)}"`;
    show(what, at[0], at[1]);
    check(`${what}: the buttons are there`, Object.keys(at[1]).filter((k) => /Archive|Labels|More/.test(k)), ['Archive', 'Labels', 'More']);
    check(`${what}: everything stands where it stands in the structure in use`, apart(at[0], at[1]), {});
    check(`${what}: and so it does scrolled`, apart(at.scrolled0, at.scrolled1), {});
  }
  // By the keys, on from an email with no labels to one that has some.
  await page.keyboard.press('j');
  await upNow('1', 2, true);
  const next = await boxesOf('1');
  check(`${wide}: the next email by the keys stands like the others`, [next.subject.slice(0, 2), next.Archive], [all[12][1].subject.slice(0, 2), all[12][1].Archive]);
  // The window gets another width while an email is up: the same as if it had been so from the start.
  await read('1', 9, true);
  await page.setViewportSize({ width: width - 100, height: 800 });
  await page.waitForTimeout(300);
  await page.setViewportSize({ width, height: 800 });
  await page.waitForTimeout(300);
  check(`${wide}: a window made narrower and wide again`, apart(all[9][0], await boxesOf('1')), {});
  // The email before it is archived while it is up.
  await read('1', 10, true);
  await page.keyboard.press('e');
  await upNow('1', 9, true);
  check(`${wide}: the next email after e on the one before it`, apart(all[9][0], await boxesOf('1')), {});
}

// A column a little too narrow for all the buttons.
await page.setViewportSize({ width: 1275, height: 800 });
await open('1', true);
await read('1', 12, true);
const roomy = await boxesOf('1');
/** The buttons over the email from the left: their tops, and where the last one ends, from the card's right. */
const line = async (width) => {
  const all = Object.entries(await boxesOf('1')).filter(([k]) => /^(Archive|Report spam|Delete|Mark as unread|Snooze|Add to Tasks|Move to|Labels|Automate|More)$/.test(k)).map(([, at]) => at);
  const steps = all.slice(1).map((at, i) => at[0] - all[i][0]);
  return { many: all.length, tops: [...new Set(all.map((at) => Math.round(at[1])))], end: Math.round(width - all.at(-1)[0] - 20), least: Math.min(...steps) };
};
const was = await line(1275);
await page.setViewportSize({ width: 1024, height: 800 });
await page.waitForTimeout(400);
const narrow = await line(1024);
check('1024 wide: all the buttons are on the one line they have in a wide window, and end where they end there', { ...narrow, least: 0 }, { ...was, least: 0 });
check('1024 wide: closer together than there, and not on top of each other', [was.least, narrow.least >= 28 && narrow.least < 40], [40, true]);
check('1024 wide: the text of the email starts as far down as in a wide window', (await boxesOf('1')).body[1], roomy.body[1]);
await page.setViewportSize({ width: 1275, height: 800 });
await page.waitForTimeout(400);
check('and made wide again: as if it had been so from the start', apart(roomy, await boxesOf('1')), {});

// The email alone on the screen: Gmail's reader is its own there.
await page.setViewportSize({ width: 1275, height: 800 });
const alone = {};
for (const mode of ['0', '1']) {
  await open(mode, false);
  await read(mode, 9, false);
  alone[mode] = await boxesOf(mode);
}
show('alone', alone[0], alone[1]);
check('alone: everything stands where it stands in the structure in use', apart(alone[0], alone[1]), {});
check("alone: Gmail's toolbar stands across the top, and the email under it", [alone[1].Archive[1], alone[1].subject[1] - 64 > 48], [78, true]);

report(b.errs);
await b.close();

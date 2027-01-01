// An email read in Gmail's split layout stands exactly where it was approved (e2e/lib/approved.mjs), in the same window
// on the same page (e2e/lib/v2.mjs). Every box is compared (1px at the most): the subject, each of Gmail's buttons for
// the email, its label chips, the start of the email's text, the divider, our list and its header, the folded panel.
// - For a subject of one line, one of several lines, one with many labels,
//   and one without any label. On a window as wide as the one measured live, and a wider one.
// - Whether Gmail's own reader starts an email 46px from the column's edge or 72px, where the split layout's pane has
//   it: both were seen live.
// - Scrolled, and from one email to the next, the bar with the buttons and Gmail's own icons stays as it is (A: the owner,
//   2026-12-29): the subject stands under it, on two lines at most, its first line level with the buttons over our list
//   (the owner, 2027-01-01).
// - A window that changes its width while an email is up leaves everything in its place.
// - An email that comes after another is laid out as if it had come up first.
// - So is one that comes up because the one before was archived, while the rows of our list close up (v2-motion.mjs
//   looks at the frames of that).
// - In a window of 1024px, where the buttons are a little too wide for the column, they stand closer and stay on one
//   line: the email starts no further down than in a wide window. Made wide again everything is in its place.
// - An email that has the screen to itself stands as Gmail has it.
// With BOXES=1 every box is printed.
import { unlike } from './lib/approved.mjs';
import { check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, stageIs, until } from './lib/v2.mjs';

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
/** (All of them are Work's: it is read from that bundle, whose list has the header above it.) */
const MAILS = Array.from({ length: 12 }, (_, i) => mail(12 - i, { unread: false, labels: ['Work'], ...kinds[12 - i] }));

/** Gmail's reader as it was seen another time: it starts an email as far in as the split layout's pane does. */
const AT_72 = 'div.fake-top, div.bh { padding-left: 72px; }';

/** The page, its list up. `css`: more rules of Gmail's. */
async function open(split, css = '') {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  b.serve(await fakeGmail({ mails: MAILS, split, quirks: { bySelf: 0 } }, css));
  await page.goto(GMAIL + '#inbox');
  await until(page, () => /^list/.test(document.documentElement.getAttribute('data-tidings-stage') ?? ''), null, 30_000);
  await clickBundle(page, 'label:Work');
}
/** The email `n` up, and everything at rest. */
async function read(n, split) {
  await page.locator(`#tidings-list [data-tidings-row="${idOf(n)}"] .bog`).first().click();
  await upNow(n, split);
}
async function upNow(n, split) {
  await until(page, (id) => [...document.querySelectorAll('div[role="main"] h2.hP')].some((h) => h.offsetWidth && h.getAttribute('data-thread-perm-id') === id), idOf(n));
  await stageIs(page, split ? 'read-split' : 'read');
  await page.waitForTimeout(700);
}
/** Without the label chips Gmail shows on it: an email that has none. */
const bare = () => page.evaluate(() => {
  document.querySelector('div[role="main"] h2.hP + *')?.remove();
  dispatchEvent(new Event('resize'));
});
/** Every part on show: [left, top, width, height, and what else `at` in e2e/lib/approved.mjs says of it]. */
const boxesOf = () => page.evaluate(() => {
  const seen = (s) => [...document.querySelectorAll(s)].filter((e) => e.getBoundingClientRect().width > 0);
  const one = (s) => window.at(seen(s)[0]);
  const out = {
    subject: one('div[role="main"] h2.hP'),
    body: one('div[role="main"] .a3s'),
    panel: one('#tidings-panel'),
    divider: one('#tidings-divide'),
    list: one('#tidings-list'),
    header: one('#tidings-list > .tidings-head'),
  };
  seen('div[role="main"] .ahR').forEach((e, i) => (out['chip ' + i] = window.at(e)));
  // (How many lines a subject has is a matter of the letters: how far under it the text begins is not.)
  if (out.subject && out.body) out['from the subject to the text'] = [out.body[1] - out.subject[1] - out.subject[3]];
  for (const e of seen('div[role="main"] .bHJ > div')) out[e.getAttribute('aria-label')] = window.at(e);
  for (const e of seen('div.aeH .T-I')) if (!['', 'Select', 'Refresh', 'Back to Inbox', 'Toggle split pane mode', 'Input tools', 'Select input tool'].includes(e.title)) out[e.title] = window.at(e);
  return out;
});
const scroll = (y) => page.evaluate(async (y) => {
  for (let e = document.querySelector('div[role="main"] h2.hP'); e; e = e.parentElement) if (/auto|scroll/.test(getComputedStyle(e).overflowY)) { e.scrollTop = y; break; }
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}, y);

/** What differs by more than 1px, of what `was` has: nothing, it should be. */
const apart = (was, is) => Object.fromEntries(Object.keys({ ...was, ...is }).filter((k) => (was[k] || is[k]) && (!was[k] || !is[k] || was[k].some((v, i) => Math.abs(v - is[k][i]) > 1))).map((k) => [k, [was[k] ?? null, is[k] ?? null]]));
const show = (what, is) => process.env.BOXES && console.log(what, JSON.stringify(is));

for (const [width, css] of [[1275, ''], [1600, ''], [1275, AT_72]]) {
  await page.setViewportSize({ width, height: 800 });
  const all = {};
  const wide = `${width} wide${css && ', the reader starting at 72'}`;
  await open(true, css);
  // (One after the other on the same page: each next one is laid out as if it had come up first.)
  for (const n of [9, 12, 6, 3]) {
    await read(n, true);
    if (kinds[n].bare) {
      await bare();
      await page.waitForTimeout(200);
    }
    all[n] = { up: await boxesOf() };
    await scroll(50);
    all[n].scrolled = await boxesOf();
    await scroll(0);
  }
  for (const [n, at] of Object.entries(all)) {
    const what = `${wide}, "${kinds[n].subject.slice(0, 20)}"`;
    show(what, at);
    check(`${what}: the buttons are there`, Object.keys(at.up).filter((k) => /Archive|Labels|More/.test(k)), ['Archive', 'Labels', 'More']);
    check(`${what}: everything stands where it was approved`, unlike(what, at.up, 1), []);
    check(`${what}: and so it does scrolled`, unlike(`${what}, scrolled`, at.scrolled, 1), []);
  }
  const bars = Object.values(all).flatMap(({ up, scrolled }) => [up, scrolled]).map((at) => JSON.stringify(Object.entries(at).filter(([k]) => !/^(subject|body|chip|from|panel|divider|list|header)/.test(k))));
  check(`${wide}: the bar over the email is the same for all of them, scrolled or not`, [new Set(bars).size, JSON.parse(bars[0]).length], [1, 12]);
  // By the keys, on from an email with no labels to one that has some.
  await page.keyboard.press('j');
  await upNow(2, true);
  const next = await boxesOf();
  check(`${wide}: the next email by the keys stands like the others`, [next.subject.slice(0, 2), next.Archive], [all[12].up.subject.slice(0, 2), all[12].up.Archive]);
  // The window gets another width while an email is up: the same as if it had been so from the start.
  await read(9, true);
  await page.setViewportSize({ width: width - 100, height: 800 });
  await page.waitForTimeout(300);
  await page.setViewportSize({ width, height: 800 });
  await page.waitForTimeout(300);
  check(`${wide}: a window made narrower and wide again`, apart(all[9].up, await boxesOf()), {});
  // The email before it is archived while it is up.
  await read(10, true);
  await page.keyboard.press('e');
  await upNow(9, true);
  check(`${wide}: the next email after e on the one before it`, apart(all[9].up, await boxesOf()), {});
}

// A column a little too narrow for all the buttons.
await page.setViewportSize({ width: 1275, height: 800 });
await open(true);
await read(12, true);
const roomy = await boxesOf();
/** The buttons over the email from the left: their tops, and how much is free between the last one and Gmail's own icons. */
const line = async () => {
  const boxes = await boxesOf();
  const all = Object.entries(boxes).filter(([k]) => /^(Archive|Report spam|Delete|Mark as unread|Snooze|Add to Tasks|Move to|Labels|Automate|More)$/.test(k)).map(([, at]) => at);
  const steps = all.slice(1).map((at, i) => at[0] - all[i][0]);
  return { many: all.length, tops: [...new Set(all.map((at) => Math.round(at[1])))], free: boxes['Print all'][0] - all.at(-1)[0] - 20 >= 12, least: Math.min(...steps) };
};
const was = await line();
await page.setViewportSize({ width: 1024, height: 800 });
await page.waitForTimeout(400);
const narrow = await line();
check("1024 wide: all the buttons are on the one line they have in a wide window, and clear of Gmail's own icons", { ...narrow, least: 0 }, { ...was, least: 0 });
check('1024 wide: closer together than there, and not on top of each other', [was.least, narrow.least >= 28 && narrow.least < 40], [40, true]);
check('1024 wide: the text of the email starts as far down as in a wide window', (await boxesOf()).body[1], roomy.body[1]);
const still = await page.evaluate(async () => {
  const places = (bar) => bar && [...bar.querySelectorAll('.T-I')].map((e) => e.getBoundingClientRect()).filter((r) => r.width).map((r) => [r.left, r.top].map(Math.round));
  const up = places(document.querySelector('div.nH.bkK div.aeH'));
  document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', code: 'KeyJ', keyCode: 74, bubbles: true, cancelable: true }));
  await new Promise((r) => setTimeout(r, 150));
  return { up, picture: places(document.querySelector('#tidings-email-still div.aeH')) };
});
check('1024 wide: and so they stand in the picture of the email while the next one is on its way', still.picture, still.up);
await upNow(11, true);
await page.keyboard.press('k');
await upNow(12, true);
await page.setViewportSize({ width: 1275, height: 800 });
await page.waitForTimeout(400);
/** Of each button: its line, and whether a click on its middle would be for another one. */
const pressed = () => page.evaluate(() => {
  const all = [...document.querySelectorAll('div.nH.bkK div.aeH .T-I, div.nH.bkK .bHJ > div')].filter((e) => e.getBoundingClientRect().width);
  const card = document.querySelector('div.nH.bkK > div.nH').getBoundingClientRect();
  const at = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const box = document.querySelector('div.nH.bkK div.aeH').getBoundingClientRect();
  const middles = all.map((e) => Math.round(at(e)[1] - card.top));
  return {
    many: all.length,
    lines: [...new Set(middles)],
    others: all.filter((e) => !e.contains(document.elementFromPoint(...at(e)))).length,
    out: all.filter((e) => e.getBoundingClientRect().bottom > box.bottom - 10).length,
    bar: box.height,
    subject: document.querySelector('div[role="main"] h2.hP').getBoundingClientRect().top - card.top,
  };
});
const lines = (n) => ({ many: 12, lines: Array.from({ length: n }, (_, i) => 30 + 40 * i), others: 0, out: 0, bar: 20 + 40 * n, subject: 18 + 40 * n });
// Too narrow for one line however close they stand: the bar is higher by the others.
for (const [width, n] of [[1000, 2], [860, 3]]) {
  await page.setViewportSize({ width, height: 800 });
  await page.waitForTimeout(400);
  check(`${width} wide: the buttons are on ${n} lines, each to be pressed, and the email begins under them`, await pressed(), lines(n));
  await page.keyboard.press('j');
  await upNow(11, true);
  check(`${width} wide: and so they are for the next email`, await pressed(), lines(n));
  await page.keyboard.press('k');
  await upNow(12, true);
}
await page.setViewportSize({ width: 1275, height: 800 });
await page.waitForTimeout(400);
// (The shares are Gmail's own: from its divider, as the user has pulled it.)
const share = async (pane) => {
  const was = await page.evaluate((to) => {
    const { style } = document.documentElement;
    const names = ['--tidings-list-grow', '--tidings-pane-grow'];
    const own = names.map((n) => style.getPropertyValue(n));
    names.forEach((n, i) => style.setProperty(n, to[i]));
    return own;
  }, pane);
  await page.waitForTimeout(400);
  return was;
};
const shares = await share(['64', '36']);
check('a column pulled narrow in a wide window: the same', await pressed(), lines(3));
await share(shares);
check('and made wide again: as if it had been so from the start', apart(roomy, await boxesOf()), {});

// The email alone on the screen: Gmail's reader is its own there.
await page.setViewportSize({ width: 1275, height: 800 });
await open(false);
await read(9, false);
const alone = await boxesOf();
show('alone', alone);
check('alone: everything stands where it was approved', unlike('alone', alone, 1), []);
check("alone: Gmail's toolbar stands across the top, and the email under it", [alone.Archive[1], alone.subject[1] - 64 > 48], [78, true]);

report(b.errs);
await b.close();

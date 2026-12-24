// Where our own list stands on Gmail's page in the new structure (lib/engine/column.ts), to the pixel, in a
// real browser with the extension loaded. Gmail's page is the stand-in of the unit tests, laid out as Gmail
// lays its own out (e2e/lib/v2.mjs). Each tab is measured against the same page without anything of ours on
// it (a tab switched to run neither structure):
// - our list stands exactly where Gmail's card with its list stands, row for row, and the page is never
//   higher than the window, however long the list is;
// - the keys scroll our own list and nothing else, and the cursor's row stays in sight;
// - with an email up, or with something else of Gmail's on show, Gmail's column is where it is without us;
// - in Gmail's split layout our list has the whole width until an email is up; then it stands beside the
//   email with the share of the width Gmail's own split list has, a divider between them, and the row the
//   user is on stays where it was while the rows change their shape;
// - the empty pane beside the list is there when the user set it so, also while the tab is open, and the
//   shares follow Gmail's divider;
// - a tab opened with no address at all starts on our list like any other.
import { boxes, check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, sight, stageIs, stages, switchTab, until } from './lib/v2.mjs';

const ext = process.argv[2];
const b = await launch(ext);
const page = await b.ctx.newPage();
// More mail than fits the window, so that the list has to scroll.
const N = 30;
const MAILS = Array.from({ length: N }, (_, i) => mail(N - i, { unread: false }));
const W = 1280;
const H = 800;

/** A tab on Gmail's page: switched to the new structure ('1') or to neither ('none'). */
async function open(mode, setup = {}, address = '#inbox') {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, mode);
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, ...setup }));
  await page.goto(GMAIL + address);
  if (mode === 'none') await until(page, (n) => document.querySelectorAll('div[role="main"] tr.zA').length === n, N);
  else await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, N);
  // (Gmail's script marks its split list as a narrow one a moment after it drew it.)
  if (setup.split && mode === 'none') await until(page, () => !!document.querySelector('div[role="main"] .ae4.Zs'));
}
const press = (key) => page.keyboard.press(key);
const emailIs = (id) => until(page, (want) => window.gmail.opened === want && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === want, id);
/** How far down in the part of our list in sight the cursor's row stands. */
const cursorAt = (x) => Math.round((x.cursorRow[1] - x.scroller[1]) * 10) / 10;
const right = (box) => Math.round((box[0] + box[2]) * 10) / 10;

// ---- Gmail without us: where its own things stand ----
await open('none');
const plain = await boxes(page);
check('plain: the page is as Gmail lays it out (row, column, card, list, first row)', [plain.row, plain.column, plain.card, plain.gList, plain.gRow], [
  [0, 64, W, H - 64],
  [84, 64, W - 68 - 16 - 56, H - 64],
  [84, 64, W - 68 - 16 - 56, H - 80],
  [84, 112, W - 68 - 16 - 56, H - 80 - 48],
  [84, 112, W - 68 - 16 - 56, 40],
]);
check('plain: nothing of ours is on the page', [await page.evaluate(() => document.documentElement.getAttribute('data-tidings-stage')), plain.host], [null, null]);
// Somewhere else in Gmail, for later.
await page.evaluate(() => window.gmail.visit('sent'));
await until(page, () => window.gmail.onShow === 'other');
const plainSent = await boxes(page);

// ---- our list, in Gmail's usual layout ----
await open('1');
await stageIs(page, 'list');
let x = await boxes(page);
check("our list stands exactly where Gmail's card stands", [x.host, x.hostCorners], [plain.card, '16px']);
check("its part that scrolls stands where Gmail's list does", x.scroller, plain.gList);
check("its first row stands exactly where Gmail's first row stands", x.firstRow, plain.gRow);
check("Gmail's row is as high as it is without us, and the page no higher than the window", [x.row, x.over], [plain.row, 0]);
check("Gmail's column takes no room", x.column[2], 0);

// The keys scroll our own list, and nothing else.
for (let i = 0; i < 25; i++) await press('j');
x = await boxes(page);
check('after 25 j the cursor is on the 26th row', (await sight(page)).cursor, [idOf(N - 25)]);
check("the cursor's row is in sight, at the bottom of our list", [cursorAt(x) >= 0, Math.round(x.cursorRow[1] + x.cursorRow[3]), Math.round(x.scroller[1] + x.scroller[3])], [true, H - 16, H - 16]);
check('the page itself was not scrolled, and is no higher than the window', [x.scrolled, x.over, x.host], [[0, 0], 0, plain.card]);
for (let i = 0; i < 25; i++) await press('k');
x = await boxes(page);
check('back up: the first row is where it was', x.firstRow, plain.gRow);

// An email: Gmail's column where it is without us.
for (let i = 0; i < 20; i++) await press('j');
const before = await boxes(page);
await press('Enter');
await emailIs(idOf(N - 20));
await stageIs(page, 'read');
x = await boxes(page);
check("with an email up Gmail's column and card stand where they are without us", [x.column, x.card, x.host], [plain.column, plain.card, null]);
await press('u');
await stageIs(page, 'list');
x = await boxes(page);
check('closed: our list is where it was scrolled to, the cursor on the row it was on', [x.host, cursorAt(x)], [plain.card, cursorAt(before)]);
// The user goes on to further emails while our list is not on show: its row is in sight when the list is back.
await press('Enter');
await emailIs(idOf(N - 20));
await stageIs(page, 'read');
for (let n = N - 21; n >= N - 27; n--) {
  await press('j');
  await emailIs(idOf(n));
}
await press('u');
await stageIs(page, 'list');
x = await boxes(page);
check('closed after going on to further emails: the row of the last one is in sight', [(await sight(page)).cursor, cursorAt(x) >= 0 && x.cursorRow[1] + x.cursorRow[3] <= x.scroller[1] + x.scroller[3] + 0.1], [[idOf(N - 27)], true]);

// Something else of Gmail's: its column where it is without us.
await page.evaluate(() => window.gmail.visit('sent'));
await stageIs(page, 'native');
await until(page, () => window.gmail.onShow === 'other');
x = await boxes(page);
check("on another list of Gmail's its column stands where it is without us", [x.column, x.card, x.gList, x.host], [plainSent.column, plainSent.card, plainSent.gList, null]);
await page.evaluate(() => window.gmail.visit('inbox'));
await stageIs(page, 'list');
x = await boxes(page);
check('back on the inbox: our list where it was', [x.host, (await sight(page)).cursor], [plain.card, [idOf(N - 27)]]);

// ---- Gmail's split layout, without us ----
await open('none', { split: true });
const split = await boxes(page);
const all = W - 68 - 16 - 56;
const listW = Math.round((all - 5) * 0.394107 * 10) / 10;
check('plain split: list, divider and pane share the width by the ratio on them', [split.gList, split.gDivide, split.gPane], [
  [84, 112, listW, H - 80 - 48],
  [84 + listW, 112, 5, H - 80 - 48],
  [Math.round((84 + listW + 5) * 10) / 10, 112, Math.round((all - 5 - listW) * 10) / 10, H - 80 - 48],
]);
check('plain split: the rows are the narrow ones', split.gRow[3], 80);

// ---- our list in the split layout: the whole width until an email is up ----
await open('1', { split: true });
await stageIs(page, 'list');
x = await boxes(page);
check('split: with no email up our list has the whole width, its rows on one line', [x.host, x.firstRow, x.divide, x.pane, x.column[2]], [plain.card, plain.gRow, null, null, 0]);
for (let i = 0; i < 11; i++) await press('j');
const one = await boxes(page);
await press('Enter');
await emailIs(idOf(N - 11));
await stageIs(page, 'read-split');
x = await boxes(page);
check("split: beside the email our list stands at the share of the width Gmail's own split list has", [x.host, x.hostCorners], [[84, 64, split.gList[2], H - 80], '16px 0px 0px 16px']);
check('split: the divider stands where Gmail has its own, from top to bottom', x.divide, [split.gDivide[0], 64, 5, H - 80]);
check("split: Gmail's column with the email takes the pane's place, its card square on the side of our list", [x.column[0], right(x.column), x.card[1], x.card[3], x.cardLeft], [split.gPane[0], right(split.gPane), 64, H - 80, ['0px', '0px']]);
check('split: beside the email the rows are the narrow ones, as wide as Gmail has them', [x.cursorRow[2], x.cursorRow[3]], [split.gRow[2], 80]);
check('split: the row the user is on stands where it stood while the rows changed their shape', cursorAt(x), cursorAt(one));
check('split: the page itself is not scrolled and no higher than the window', [x.scrolled, x.over, x.row], [[0, 0], 0, plain.row]);
await press('Escape');
await stageIs(page, 'list');
x = await boxes(page);
check('split: closed, our list has the whole width again and the row is where it stood', [x.host, cursorAt(x), x.cursorRow[3]], [plain.card, cursorAt(one), 40]);

// ---- the empty pane beside the list, when the user set it so: followed while the tab is open ----
await b.keep('prefs', { hideEmptyPane: false });
await stageIs(page, 'list-split');
x = await boxes(page);
check("split, empty pane kept: our list at its share, the divider, and the empty pane where Gmail's own stand", [x.host, x.divide, x.pane, x.column[2]], [
  [84, 64, split.gList[2], H - 80],
  [split.gDivide[0], 64, 5, H - 80],
  [split.gPane[0], 64, split.gPane[2], H - 80],
  0,
]);
check('split, empty pane kept: the row the user is on stays where it stood', cursorAt(x), cursorAt(one));
// The user moves Gmail's divider (in another tab's Gmail, say): the shares follow.
await page.evaluate(() => window.gmail.moveDivider(46.65, 53.35));
const wide = Math.round((all - 5) * 0.4665 * 10) / 10;
await until(page, (w) => Math.abs(document.getElementById('tidings-list').getBoundingClientRect().width - w) < 0.2, wide);
x = await boxes(page);
check("split: our list follows Gmail's divider", [x.host[2], x.divide[0], right(x.pane)], [wide, Math.round((84 + wide) * 10) / 10, W - 56]);
await press('Enter');
await emailIs(idOf(N - 11));
await stageIs(page, 'read-split');
x = await boxes(page);
check('split, empty pane kept: the email comes up where the empty pane stood', [x.host[2], x.column[0], right(x.column), x.pane], [wide, Math.round((84 + wide + 5) * 10) / 10, W - 56, null]);
await press('Escape');
await stageIs(page, 'list-split');
// A tab opened after that starts with it: no other layout shows on the way.
await open('1', { split: true });
await stageIs(page, 'list-split');
check('split, empty pane kept: a new tab starts in that layout, with nothing else on the way', (await stages(page)).filter((s) => s !== null), ['boot', 'list-split']);
await b.keep('prefs', { hideEmptyPane: true });
await stageIs(page, 'list');

// ---- a tab opened with no address at all ----
await open('1', {}, '');
await stageIs(page, 'list');
x = await boxes(page);
const s = await sight(page);
check('no address: the tab starts on our list, with nothing of Gmail\'s own on show on the way', [(await stages(page)).filter((v) => v !== null), s.rows.length, s.address, x.host], [['boot', 'list'], N, '', plain.card]);
await press('Enter');
await emailIs(idOf(N));
await stageIs(page, 'read');
await page.goBack();
await stageIs(page, 'list');
await until(page, () => window.gmail.opened === null);
check("no address: the browser's Back from an email comes back to the list", (await sight(page)).stage, 'list');

report(b.errs);
await b.close();

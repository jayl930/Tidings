// Where our own things stand on Gmail's page in the new structure (lib/engine/column.ts), to the pixel, in a
// real browser with the extension loaded. Gmail's page is the stand-in of the unit tests, laid out as Gmail
// lays its own out (e2e/lib/v2.mjs). Each tab is measured against the same page without anything of ours on
// it (a tab switched to run neither structure):
// - the panel of bundles stands right after Gmail's menu, as high as Gmail's card; our list stands from the
//   panel to where Gmail's card ends, with its header, a band and then the rows; the page is never higher
//   than the window, however long the list is;
// - the keys scroll our own list and nothing else, and the cursor's row stays in sight;
// - with an email up, or with something else of Gmail's on show, Gmail's column stands where our list stood,
//   the panel beside it;
// - in Gmail's split layout our list has the whole width until an email is up; then the panel is folded to
//   its rail and our list stands beside the email with the share of the room Gmail's own split list has, a
//   divider between them, and the row the user is on stays where it was while the rows change their shape;
// - the empty pane beside the list is there when the user set it so, also while the tab is open, and the
//   shares follow Gmail's divider;
// - a tab opened with no address at all starts on our list like any other.
// What is in the panel and the header, and what the keys and clicks do there: e2e/v2-panel.mjs.
import { begun, boxes, check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, sight, stageIs, stages, switchTab, toInbox, until } from './lib/v2.mjs';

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
  else if (address) {
    if (address === '#inbox') await toInbox(page);
    await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, N);
  }
  // (Gmail's script marks its split list as a narrow one a moment after it drew it.)
  if (setup.split && mode === 'none') await until(page, () => !!document.querySelector('div[role="main"] .ae4.Zs'));
}
const press = (key) => page.keyboard.press(key);
const emailIs = (id) => until(page, (want) => window.gmail.opened === want && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === want, id);
/** How far down in the part of our list in sight the cursor's row stands. */
const cursorAt = (x) => Math.round((x.cursorRow[1] - x.scroller[1]) * 10) / 10;
const r1 = (v) => Math.round(v * 10) / 10;
const right = (box) => r1(box[0] + box[2]);

// ---- Gmail without us: where its own things stand ----
await open('none');
const plain = await boxes(page);
check('plain: the page is as Gmail lays it out (row, menu, column, card, list, first row)', [plain.row, plain.menu, plain.column, plain.card, plain.gList, plain.gRow], [
  [0, 64, W, H - 64],
  [0, 64, 68, H - 64],
  [84, 64, W - 68 - 16 - 56, H - 64],
  [84, 64, W - 68 - 16 - 56, H - 80],
  [84, 112, W - 68 - 16 - 56, H - 80 - 48],
  [84, 112, W - 68 - 16 - 56, 40],
]);
check('plain: nothing of ours is on the page', [await page.evaluate(() => document.documentElement.getAttribute('data-tidings-stage')), plain.host, plain.panel, plain.panelWord], [null, null, null, null]);

// Where ours stand, from that: the panel right after Gmail's menu, as high as Gmail's card, 264 wide or 64
// as its rail; our list (or Gmail's column, when that is on show) from the panel to where Gmail's card ends.
// In our list the header (60), a band (38), then the rows: as in the structure in use (measured live).
const PANEL = 264;
const RAIL = 64;
const HEAD = 60;
const BAND = 38;
// The rows stand 8px in from both sides of our list, and the divider beside a pane is 3px (Gmail's own
// without its two borders): as in the structure in use.
const INSET = 8;
const DIVIDE = 3;
const [, top, , tall] = plain.card;
const start = right(plain.menu);
const end = right(plain.card);
const panelAt = (w) => [start, top, w, tall];
/** Beside a panel `w` wide: `width` of the room, or all of it. */
const listAt = (w, width = r1(end - start - w)) => [start + w, top, width, tall];
const firstRowAt = (w) => [start + w + INSET, top + HEAD + BAND, end - start - w - 2 * INSET, plain.gRow[3]];
/** The share of `room` our list has beside a pane, by Gmail's ratio (never under the 360 Gmail gives its own). */
const share = (room, ratio = 0.394107) => Math.max(360, r1((room - DIVIDE) * ratio));
// Somewhere else in Gmail, for later.
await page.evaluate(() => window.gmail.visit('sent'));
await until(page, () => window.gmail.onShow === 'other');
const plainSent = await boxes(page);

// ---- our list, in Gmail's usual layout ----
await open('1');
await stageIs(page, 'list');
let x = await boxes(page);
check("the panel stands right after Gmail's menu, as high as Gmail's card, round on its left", [x.panelWord, x.panel, x.panelCorners], ['wide', panelAt(PANEL), '16px 0px 0px 16px']);
check("our list stands from the panel to where Gmail's card ends, as high as the card", [x.host, x.hostCorners], [listAt(PANEL), '16px']);
check('in it the header, a band, and the part that scrolls, one under the other', [x.head, x.band, x.scroller], [
  [start + PANEL, top, end - start - PANEL, HEAD],
  [start + PANEL, top + HEAD, end - start - PANEL, BAND],
  [start + PANEL, top + HEAD + BAND, end - start - PANEL, tall - HEAD - BAND],
]);
check("its first row stands right under the band, as high as Gmail's rows", x.firstRow, firstRowAt(PANEL));
check("Gmail's row is as high as it is without us, and the page no higher than the window", [x.row, x.over], [plain.row, 0]);
check("Gmail's column takes no room", x.column[2], 0);

// The keys scroll our own list, and nothing else.
/** Our list has gone after the cursor: it does so in a glide of 0.2s. */
const glided = () => page.waitForTimeout(400);
/** How far down our list the cursor's row stands after so many steps from the top: a row that is not in sight as a whole comes to the middle, or as near to it as the list goes. */
const wayDown = (steps, sight, end) => {
  let scroll = 0;
  for (let i = 1; i <= steps; i++) if (i * 40 + 40 > scroll + sight) scroll = Math.min(end, Math.round(i * 40 - (sight - 40) / 2));
  return steps * 40 - scroll;
};
const endOf = () => page.evaluate(() => { const s = document.querySelector('#tidings-list .tf'); return s.scrollHeight - s.clientHeight; });
for (let i = 0; i < 25; i++) await press('j');
await glided();
x = await boxes(page);
check('after 25 j the cursor is on the 26th row', (await sight(page)).cursor, [idOf(N - 25)]);
check("the cursor's row is in sight, where the list goes for it", [cursorAt(x), x.cursorRow[1] + x.cursorRow[3] <= x.scroller[1] + x.scroller[3]], [wayDown(25, x.scroller[3], await endOf()), true]);
check('the page itself was not scrolled, and is no higher than the window', [x.scrolled, x.over, x.host, x.panel], [[0, 0], 0, listAt(PANEL), panelAt(PANEL)]);
for (let i = 0; i < 25; i++) await press('k');
await glided();
x = await boxes(page);
check('back up: the first row is where it was', x.firstRow, firstRowAt(PANEL));

// An email: Gmail's column where it is without us.
for (let i = 0; i < 20; i++) await press('j');
await glided();
const before = await boxes(page);
await press('Enter');
await emailIs(idOf(N - 20));
await stageIs(page, 'read');
x = await boxes(page);
check("with an email up Gmail's column and card stand where our list stood, the panel beside them", [x.column, x.card, x.host, x.panelWord, x.panel], [
  [start + PANEL, top, end - start - PANEL, plain.column[3]],
  listAt(PANEL),
  null,
  'wide',
  panelAt(PANEL),
]);
await press('u');
await stageIs(page, 'list');
x = await boxes(page);
check('closed: our list is where it was scrolled to, the cursor on the row it was on', [x.host, cursorAt(x)], [listAt(PANEL), cursorAt(before)]);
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
check("on another list of Gmail's its column stands where our list stood, as it is without us but for that, the panel beside it", [x.column, x.card, x.gList, x.host, x.panelWord, x.panel], [
  [start + PANEL, plainSent.column[1], end - start - PANEL, plainSent.column[3]],
  [start + PANEL, plainSent.card[1], end - start - PANEL, plainSent.card[3]],
  [start + PANEL, plainSent.gList[1], end - start - PANEL, plainSent.gList[3]],
  null,
  'wide',
  panelAt(PANEL),
]);
await page.evaluate(() => window.gmail.visit('inbox'));
await stageIs(page, 'list');
x = await boxes(page);
check('back on the inbox: our list where it was', [x.host, (await sight(page)).cursor], [listAt(PANEL), [idOf(N - 27)]]);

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
check('split: with no email up our list has the whole width, its rows on one line, the panel wide', [x.host, x.firstRow, x.divide, x.pane, x.column[2], x.panelWord, x.panel], [listAt(PANEL), firstRowAt(PANEL), null, null, 0, 'wide', panelAt(PANEL)]);
for (let i = 0; i < 11; i++) await press('j');
const one = await boxes(page);
await press('Enter');
await emailIs(idOf(N - 11));
await stageIs(page, 'read-split');
x = await boxes(page);
const beside = share(end - start - RAIL);
check('split: beside the email the panel is folded to its rail', [x.panelWord, x.panel], ['rail', panelAt(RAIL)]);
check("split: beside the email our list has the share of the room Gmail's own split list has of its own", [x.host, x.hostCorners, r1(split.gList[2] / (split.gList[2] + split.gPane[2])) === r1(beside / (end - start - RAIL - DIVIDE))], [listAt(RAIL, beside), '16px 0px 0px 16px', true]);
check("split: the divider stands right after it, from top to bottom, as wide as Gmail's own is without its two borders", [x.divide, split.gDivide[2]], [[r1(start + RAIL + beside), top, DIVIDE, tall], DIVIDE + 2]);
check("split: Gmail's column with the email takes the rest up to where the pane ends, its card square on the side of our list", [x.column[0], right(x.column), x.card[1], x.card[3], x.cardLeft], [r1(start + RAIL + beside + DIVIDE), right(split.gPane), top, tall, ['0px', '0px']]);
check('split: beside the email the rows are the narrow ones, as high as Gmail has them, across our list but for the 8px on both sides', [x.cursorRow[2], x.cursorRow[3], split.gRow[3]], [r1(beside - 2 * INSET), 80, 80]);
check('split: the row the user is on stands where it stood while the rows changed their shape', cursorAt(x), cursorAt(one));
check('split: the page itself is not scrolled and no higher than the window', [x.scrolled, x.over, x.row], [[0, 0], 0, plain.row]);
await press('Escape');
await stageIs(page, 'list');
x = await boxes(page);
check('split: closed, our list has the whole width again, the panel is wide and the row is where it stood', [x.host, cursorAt(x), x.cursorRow[3], x.panelWord, x.panel], [listAt(PANEL), cursorAt(one), 40, 'wide', panelAt(PANEL)]);

// ---- the empty pane beside the list, when the user set it so: followed while the tab is open ----
await b.keep('prefs', { hideEmptyPane: false });
await stageIs(page, 'list-split');
x = await boxes(page);
// (In this window the share comes to less than the 360 Gmail gives its own list at the least: 360 it is.)
const kept = share(end - start - PANEL);
check('split, empty pane kept: beside the wide panel our list at its share, the divider, and the empty pane up to where Gmail\'s card ends', [x.panelWord, x.host, x.divide, x.pane, x.column[2]], [
  'wide',
  listAt(PANEL, kept),
  [r1(start + PANEL + kept), top, DIVIDE, tall],
  [r1(start + PANEL + kept + DIVIDE), top, r1(end - start - PANEL - kept - DIVIDE), tall],
  0,
]);
check('split, empty pane kept: the row the user is on stays where it stood', cursorAt(x), cursorAt(one));
// The user moves Gmail's divider (in another tab's Gmail, say): the shares follow.
await page.evaluate(() => window.gmail.moveDivider(46.65, 53.35));
const wide = share(end - start - PANEL, 0.4665);
await until(page, (w) => Math.abs(document.getElementById('tidings-list').getBoundingClientRect().width - w) < 0.2, wide);
x = await boxes(page);
check("split: our list follows Gmail's divider", [wide > 360, x.host[2], x.divide[0], right(x.pane)], [true, wide, r1(start + PANEL + wide), end]);
await press('Enter');
await emailIs(idOf(N - 11));
await stageIs(page, 'read-split');
x = await boxes(page);
const wideBeside = share(end - start - RAIL, 0.4665);
check('split, empty pane kept: the email comes up in place of the empty pane, the panel folded to its rail', [x.panelWord, x.host, x.column[0], right(x.column), x.pane], ['rail', listAt(RAIL, wideBeside), r1(start + RAIL + wideBeside + DIVIDE), end, null]);
await press('Escape');
await stageIs(page, 'list-split');
// A tab opened after that starts with it: no other layout shows on the way.
await open('1', { split: true });
await stageIs(page, 'list-split');
check('split, empty pane kept: a new tab starts in that layout, with nothing else on the way', (await stages(page)).filter((s) => s !== null), ['boot', 'list-split']);
await b.keep('prefs', { hideEmptyPane: true });
await stageIs(page, 'list');

// ---- a tab opened with no address at all ----
// (It starts on Home, which has the newest conversation, the one with a star. Gmail is asked for Home's mail once, and
// goes back to its inbox from there: from then on the address says so.)
await open('1', { mails: MAILS.map((f, i) => ({ ...f, starred: !i })) }, '');
await until(page, () => document.querySelectorAll('#tidings-list [data-tidings-row]').length === 1);
await stageIs(page, 'list');
await begun(page);
x = await boxes(page);
const s = await sight(page);
check('no address: the tab starts on our list, with nothing of Gmail\'s own on show on the way', [(await stages(page)).filter((v) => v !== null), s.rows.length, s.address, x.host, x.panel], [['boot', 'list'], 1, 'inbox', listAt(PANEL), panelAt(PANEL)]);
await press('Enter');
await emailIs(idOf(N));
await stageIs(page, 'read');
await page.goBack();
await stageIs(page, 'list');
await until(page, () => window.gmail.opened === null);
check("no address: the browser's Back from an email comes back to the list", (await sight(page)).stage, 'list');

report(b.errs);
await b.close();

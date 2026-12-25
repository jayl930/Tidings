// The panel of bundles and the header of our list in the new structure (lib/widgets, lib/screen/around.ts),
// in a real browser with the extension loaded and the tab switched to it. Gmail's page is the stand-in of
// the unit tests in a real tab (e2e/lib/v2.mjs).
// - the panel stands and looks as the panel of the structure in use does, to the pixel (measured live): its
//   title, Home first, a line, the pinned bundles, a line, the others, its footer; each bundle
//   with its colour, its name, a dot when something is unread, and how much is in it;
// - the tab starts on Home, whose rows are the mail that is starred or important; the whole inbox has no entry:
//   Gmail's own "Inbox" in its menu leads to it, no bundle is marked then, and the keys begin at the first one;
// - a click on a bundle puts its mail in our list at once, under a header that names it, the keys with the
//   list; Gmail stays where it is and hears nothing;
// - the left arrow takes the keys to the panel: the arrows (and j, k, Home, End) go from bundle to bundle,
//   the list following; the right arrow, Enter or Esc hand them back to the list;
// - through twenty moves from bundle to bundle, by clicks and by keys, no frame shows an empty list, a list
//   under another bundle's header, or anything of Gmail's own;
// - an email read in Gmail's usual layout leaves the panel as it is; in the split layout the panel is folded
//   to its rail while the email is up (unless the user turned that off), its marks level with the rows of
//   the wide panel; the user's width and "folded" are followed while the tab is open;
// - beside a view of Gmail's own no bundle is marked, and a click on one sends Gmail back to its inbox;
// - the counts follow the mail, the bundles stay in their order, and when the bundle on screen has nothing
//   left the next one comes on screen;
// - the bundle settings (pinned, hidden) are followed while the tab is open;
// - what the panel does by itself, and keeps beside everything else in the settings: it folds and unfolds by
//   the backslash, by the button in its head and by the left arrow, gliding there in the time the structure in
//   use takes; p and the pin on a row pin a bundle; r reads the inbox afresh and sorts the bundles by it;
// - the buttons in its head and the pins on its rows stand where the structure in use has them, to the pixel,
//   wide and folded, and so do the menu at its foot and the sheet of keys: both are opened on the same page
//   (screenshots: panel-old.png and panel-new.png, and the same folded, with the menu and with the sheet, in
//   the folder given as the last argument);
// - its edge gives it another width as it does there: the same place, look and pointer, the panel and what is
//   beside it with the mouse at every step, between the same least and most width, and kept once at the end;
// - the name of a bundle beside its mark on the rail stands, looks and says what it does there;
// - the bundles move as there when one is pinned; one that is gone fades and one that comes in shows by the
//   motions its style sheet has for them, and no row jumps in any frame;
// - Tab reaches the buttons of the panel, Enter and the space bar press them, and Gmail does not hear of it;
// - the menu takes the keys while it is open and goes to Gmail's other views; the sheet names the keys that
//   work here.
import { ACCOUNT, boxes, check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, header, idOf, launch, mail, panel, report, sight, stageIs, switchTab, toInbox, until } from './lib/v2.mjs';

const ext = process.argv[2];
const b = await launch(ext);
const page = await b.ctx.newPage();

// Fourteen conversations: five under Work, two under Alpha, three under Newsletters, two under Receipts, two
// with no label; four of them unread. One has a star, that one and another are important. Newsletters has Gmail's
// plain grey chip.
const LABEL = { 14: 'Work', 13: 'Newsletters', 12: 'Work', 10: 'Receipts', 9: 'Alpha', 8: 'Work', 7: 'Newsletters', 6: 'Receipts', 5: 'Work', 3: 'Alpha', 2: 'Newsletters', 1: 'Work' };
const COLOR = { Work: 'rgb(66, 133, 244)', Alpha: 'rgb(244, 180, 0)', Receipts: 'rgb(15, 157, 88)', Newsletters: 'rgb(221, 221, 221)' };
const UNREAD = [14, 12, 9, 4];
const NUMBERS = [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
const MAILS = NUMBERS.map((n) => mail(n, { unread: UNREAD.includes(n), starred: n === 11, important: n === 4 || n === 11, labels: LABEL[n] ? [LABEL[n]] : [], labelColors: LABEL[n] ? { [LABEL[n]]: COLOR[LABEL[n]] } : {} }));
const SETTINGS = 'settings:' + ACCOUNT;
/** The mail of each screen, newest first, and what the panel and the header call it. */
const idsOf = (label) => NUMBERS.filter((n) => (label === null ? !LABEL[n] : LABEL[n] === label)).map(idOf);
const SCREENS = {
  // (The one with the star first, then the important one: section by section.)
  home: { name: 'Home', rows: [11, 4].map(idOf) },
  'label:Work': { name: 'Work', rows: idsOf('Work') },
  'label:Alpha': { name: 'Alpha', rows: idsOf('Alpha') },
  'label:Newsletters': { name: 'Newsletters', rows: idsOf('Newsletters') },
  'label:Receipts': { name: 'Receipts', rows: idsOf('Receipts') },
  nolabel: { name: 'No label', rows: idsOf(null) },
};
const ORDER = Object.keys(SCREENS);
const W = 1280;
const H = 800;

/** A tab on Gmail's page, switched to the new structure, the panel there with all its bundles. */
async function open(setup = {}, entries = ORDER) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, ...setup }));
  await page.goto(GMAIL + '#inbox');
  await stageIs(page, 'list');
  await entriesAre(entries);
  await screenIs('home');
  // The keys Gmail gets to hear: what reaches its page.
  await page.evaluate(() => {
    window.__heard = [];
    document.addEventListener('keydown', (e) => window.__heard.push(e.key));
  });
}
const heard = () => page.evaluate(() => window.__heard.splice(0));
const press = (key) => page.keyboard.press(key);
const emailIs = (id) => until(page, (want) => window.gmail.opened === want && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === want, id);
/** Waits until the panel lists these bundles, in this order. */
const entriesAre = (keys) => until(page, (want) => [...(document.getElementById('tidings-panel')?.shadowRoot?.querySelectorAll('[data-key]:not(.leaving)') ?? [])].map((r) => r.getAttribute('data-key')).join(' ') === want, keys.join(' '));
/** Waits until the bundle `key` is the one marked in the panel, our list has `rows`, and the header says `name`. */
const screenIs = (key, rows = SCREENS[key].rows, name = SCREENS[key].name) =>
  until(
    page,
    ([k, ids, title]) => {
      const on = document.getElementById('tidings-panel')?.shadowRoot?.querySelector('.bun.on')?.getAttribute('data-key') ?? null;
      const got = [...document.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => r.getAttribute('data-tidings-row'));
      const said = document.querySelector('#tidings-list > .tidings-head')?.shadowRoot?.querySelector('h1')?.textContent ?? null;
      return on === k && got.join(' ') === ids.join(' ') && said === title;
    },
    [key, rows, name],
  );
const r1 = (v) => Math.round(v * 10) / 10;
const keysOf = (p) => p.rows.map((r) => r.key);
const onOf = (p) => p.rows.filter((r) => r.on).map((r) => r.key);
const curOf = (p) => p.rows.filter((r) => r.cur).map((r) => r.key);
const topsOf = (p) => p.rows.map((r) => r.box[1]);

// ---- the panel as it stands: the user pinned Work and Alpha ----
await b.keep(SETTINGS, { pinned: ['Work', 'Alpha'] });
await open();
let p = await panel(page);
check('the panel has Home first, then the pinned bundles in the order they were pinned, then the others by how much is in them, then "No label"', keysOf(p), ORDER);
check('each says its name and how much is in it, with a dot where something is unread', p.rows.map((r) => [r.name, r.count, r.fresh]), [
  ['Home', '2', true],
  ['Work', '5', true],
  ['Alpha', '2', true],
  ['Newsletters', '3', false],
  ['Receipts', '2', false],
  ['No label', '2', true],
]);
check('Home has the house, each bundle a square in the colour of its label (none for a plain grey label)', p.rows.map((r) => [r.mark, r.color]), [
  ['house', null],
  ['square', COLOR.Work],
  ['square', COLOR.Alpha],
  ['square', p.rows[5].color],
  ['square', COLOR.Receipts],
  ['square', p.rows[5].color],
]);
check('Home is what is on screen, the keys are with the list', [p.word, onOf(p), curOf(p), p.focused], ['wide', ['home'], [], false]);
// To the pixel, as the panel of the structure in use stands (measured live, 2026-12-24): the title 52 high,
// the rows 244 x 34 from 10 in and 2 down, a line 17 high between the groups, the footer 40 high.
check('the title, the list of bundles and the footer stand one under the other', [p.title, p.head, p.list, p.foot, p.sum], ['Inbox', [68, 64, 264, 52], [68, 116, 264, H - 80 - 52 - 40], [68, H - 16 - 40, 264, 40], '4 unread in 14']);
check('the rows stand as in the structure in use, a line after Home and one after the pinned bundles', [p.rows.map((r) => r.box), p.lines], [
  [118, 169, 204, 255, 290, 325].map((y) => [78, y, 244, 34]),
  [
    [90, 160, 220, 1],
    [90, 246, 220, 1],
  ],
]);
let h = await header(page);
check('the header of our list names Home, with the house and what is new', h, { box: [332, 64, W - 56 - 332, 60], name: 'Home', fresh: '1 new', home: true });

// ---- the whole inbox, by Gmail's own menu ----
await toInbox(page);
p = await panel(page);
h = await header(page);
check("a click on Inbox in Gmail's own menu puts the whole inbox in our list, its first row marked", [(await sight(page)).rows, (await sight(page)).cursor], [NUMBERS.map(idOf), [idOf(14)]]);
check('its header has the house too, and no entry of the panel is marked', [h, onOf(p), curOf(p), p.focused], [{ box: [332, 64, W - 56 - 332, 60], name: 'Inbox', fresh: '4 new', home: true }, [], [], false]);
await press('ArrowLeft');
await until(page, () => !!document.getElementById('tidings-panel')?.shadowRoot?.querySelector('aside.focused'));
check('with the keys in the panel none is marked either', [onOf(await panel(page)), curOf(await panel(page))], [[], []]);
await press('ArrowDown');
await screenIs('home');
check('and the first step lands on the first one', curOf(await panel(page)), ['home']);
await press('ArrowRight');

// ---- a click on a bundle ----
await clickBundle(page, 'label:Work');
await screenIs('label:Work');
let s = await sight(page);
p = await panel(page);
h = await header(page);
check('a click on a bundle puts its mail in our list, the cursor on its first row', [s.stage, s.rows, s.cursor], ['list', SCREENS['label:Work'].rows, [idOf(14)]]);
check('the bundle is the one marked in the panel, the keys are with the list', [onOf(p), curOf(p), p.focused], [['label:Work'], [], false]);
check('the header names the bundle, with what is new in it', [h.name, h.fresh, h.home], ['Work', '2 new', false]);
check('Gmail stays on its inbox', [s.address, s.steps], ['inbox', await page.evaluate(() => history.length)]);
await clickBundle(page, 'label:Newsletters');
await screenIs('label:Newsletters');
h = await header(page);
check('a bundle with nothing unread says nothing of new mail', [h.name, h.fresh], ['Newsletters', null]);
await press('j');
check('the keys move the cursor in the list', (await sight(page)).cursor, [idOf(7)]);

// ---- the keys in the panel ----
await press('ArrowLeft');
await until(page, () => !!document.getElementById('tidings-panel')?.shadowRoot?.querySelector('aside.focused'));
p = await panel(page);
check('the left arrow takes the keys to the panel: the bundle on screen carries their mark', [p.focused, onOf(p), curOf(p)], [true, ['label:Newsletters'], ['label:Newsletters']]);
// (As in the structure in use: the list shows no cursor while the keys are with the panel.)
check('the list is as it was, with no row marked as the one the keys are on', [(await sight(page)).rows, (await sight(page)).cursor], [SCREENS['label:Newsletters'].rows, []]);
await press('ArrowDown');
await screenIs('label:Receipts');
p = await panel(page);
check('down: the next bundle is on screen, the keys still with the panel, no row of the list marked', [onOf(p), curOf(p), p.focused, (await sight(page)).cursor], [['label:Receipts'], ['label:Receipts'], true, []]);
await press('ArrowUp');
await screenIs('label:Newsletters');
await press('k');
await screenIs('label:Alpha');
await press('j');
await screenIs('label:Newsletters');
await press('End');
await screenIs('nolabel');
await press('ArrowDown');
await page.waitForTimeout(150);
check('at the last bundle down goes no further', onOf(await panel(page)), ['nolabel']);
await press('Home');
await screenIs('home');
await press('ArrowUp');
await page.waitForTimeout(150);
check('at the first entry up goes no further', onOf(await panel(page)), ['home']);
// A key of the list does nothing while the keys are with the panel.
await press('x');
await page.waitForTimeout(100);
check('a key of the list does nothing in the panel', [(await sight(page)).rows.length, await page.evaluate(() => document.querySelectorAll('#tidings-list [data-tidings-row].x7').length), (await panel(page)).focused], [2, 0, true]);
await press('ArrowDown');
await screenIs('label:Work');
await press('ArrowRight');
await until(page, () => !document.getElementById('tidings-panel')?.shadowRoot?.querySelector('aside.focused'));
p = await panel(page);
check('the right arrow hands the keys back to the list, on the bundle the panel went to, its first row marked', [p.focused, onOf(p), curOf(p), (await sight(page)).email, (await sight(page)).stage, (await sight(page)).cursor.length], [false, ['label:Work'], [], null, 'list', 1]);
await press('ArrowDown');
check('and the arrows move the cursor again', (await sight(page)).cursor, [idOf(12)]);
for (const back of ['Enter', 'Escape']) {
  await press('ArrowLeft');
  await until(page, () => !!document.getElementById('tidings-panel')?.shadowRoot?.querySelector('aside.focused'));
  await press(back);
  await until(page, () => !document.getElementById('tidings-panel')?.shadowRoot?.querySelector('aside.focused'));
  s = await sight(page);
  check(`${back} hands the keys back too, and opens nothing`, [s.stage, s.email, s.cursor], ['list', null, [idOf(12)]]);
}
check('Gmail heard none of those keys', await heard(), []);

// ---- twenty moves from bundle to bundle: never an empty list, never another bundle's header, never Gmail's own list ----
await page.evaluate(() => {
  window.__frames = [];
  const tick = () => {
    const on = document.getElementById('tidings-panel')?.shadowRoot?.querySelector('.bun.on')?.getAttribute('data-key') ?? null;
    const name = document.querySelector('#tidings-list > .tidings-head')?.shadowRoot?.querySelector('h1')?.textContent ?? null;
    const rows = [...document.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => r.getAttribute('data-tidings-row')).join(' ');
    const stage = document.documentElement.getAttribute('data-tidings-stage');
    const column = document.querySelector('div.nH.bkK').getBoundingClientRect().width;
    const frame = JSON.stringify([stage, on, name, rows, column]);
    if (window.__frames.at(-1) !== frame) window.__frames.push(frame);
    window.__ticks = (window.__ticks ?? 0) + 1;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
await until(page, () => window.__ticks > 2);
/** [how the user gets there, the bundle that comes on screen] */
const MOVES = [
  ['click', 'label:Alpha'],
  ['click', 'nolabel'],
  ['click', 'home'],
  ['click', 'label:Receipts'],
  ['click', 'label:Work'],
  ['ArrowLeft ArrowDown', 'label:Alpha'],
  ['ArrowDown', 'label:Newsletters'],
  ['ArrowDown', 'label:Receipts'],
  ['ArrowDown', 'nolabel'],
  ['ArrowUp', 'label:Receipts'],
  ['Home', 'home'],
  ['End', 'nolabel'],
  ['k', 'label:Receipts'],
  ['k', 'label:Newsletters'],
  ['click', 'label:Work'],
  ['click', 'label:Newsletters'],
  ['ArrowLeft ArrowUp', 'label:Alpha'],
  ['j', 'label:Newsletters'],
  ['ArrowRight j ArrowLeft ArrowUp', 'label:Alpha'],
  ['click', 'home'],
];
for (const [how, key] of MOVES) {
  if (how === 'click') await clickBundle(page, key);
  else for (const k of how.split(' ')) await press(k);
  await screenIs(key);
  // Long enough for the browser to have drawn it, and whatever came after.
  await page.waitForTimeout(60);
}
const seen = (await page.evaluate(() => window.__frames)).map((f) => JSON.parse(f));
const good = new Set(ORDER.map((k) => JSON.stringify(['list', k, SCREENS[k].name, SCREENS[k].rows.join(' '), 0])));
check('twenty moves: every frame has one bundle marked, named in the header, and its mail in our list', [seen.filter((f) => !good.has(JSON.stringify(f))), await page.evaluate(() => window.__ticks > 60)], [[], true]);
check('twenty moves: each came on screen, one after the other', seen.map((f) => f[1]).slice(1), MOVES.map(([, key]) => key));
check('twenty moves: Gmail heard no key and stayed on its inbox', [await heard(), (await sight(page)).address], [[], 'inbox']);

// ---- reading, in Gmail's usual layout: the panel stays as it is ----
await clickBundle(page, 'label:Work');
await screenIs('label:Work');
await press('j');
await press('Enter');
await emailIs(idOf(12));
await stageIs(page, 'read');
p = await panel(page);
let x = await boxes(page);
check('an email is up: the panel is as it was, its bundle marked', [p.word, x.panel, onOf(p), p.focused, x.column[0]], ['wide', [68, 64, 264, H - 80], ['label:Work'], false, 332]);
await press('ArrowLeft');
await stageIs(page, 'list');
await until(page, () => window.gmail.opened === null);
p = await panel(page);
check('the left arrow closes the email first: back on the bundle, the keys with the list', [(await sight(page)).rows, (await sight(page)).cursor, onOf(p), p.focused], [SCREENS['label:Work'].rows, [idOf(12)], ['label:Work'], false]);
await press('Enter');
await emailIs(idOf(12));
await stageIs(page, 'read');
await clickBundle(page, 'label:Alpha');
await screenIs('label:Alpha');
await until(page, () => window.gmail.opened === null);
s = await sight(page);
check('a click on a bundle while an email is up closes it and shows the bundle', [s.stage, s.rows, s.email], ['list', SCREENS['label:Alpha'].rows, null]);

// ---- beside a view of Gmail's own ----
await page.evaluate(() => window.gmail.visit('sent'));
await stageIs(page, 'native');
await until(page, () => window.gmail.onShow === 'other');
p = await panel(page);
x = await boxes(page);
check("beside a view of Gmail's own the panel stands as it was, with no bundle marked", [p.word, x.panel, keysOf(p), onOf(p), p.focused], ['wide', [68, 64, 264, H - 80], ORDER, [], false]);
await clickBundle(page, 'label:Receipts');
await screenIs('label:Receipts');
s = await sight(page);
check('a click on a bundle there sends Gmail back to its inbox and shows the bundle', [s.stage, s.address, s.rows], ['list', 'inbox', SCREENS['label:Receipts'].rows]);

// ---- the counts follow the mail, the order stays ----
await page.evaluate((m) => {
  window.gmail.arrive(m);
  window.gmail.retitle('Inbox (4) - someone@example.com - Gmail');
}, mail(15, { labels: ['Receipts'], labelColors: { Receipts: COLOR.Receipts } }));
await screenIs('label:Receipts', [idOf(15), ...SCREENS['label:Receipts'].rows]);
p = await panel(page);
h = await header(page);
check('new mail: its bundle counts it, the footer too, and the header of the bundle on screen', [p.rows.map((r) => [r.key, r.count, r.fresh]), p.sum, h.fresh], [
  [
    ['home', '2', true],
    ['label:Work', '5', true],
    ['label:Alpha', '2', true],
    ['label:Newsletters', '3', false],
    ['label:Receipts', '3', true],
    ['nolabel', '2', true],
  ],
  // (One of the four unread emails was read above.)
  '4 unread in 15',
  '1 new',
]);
check('the bundles stay in their order, though Receipts now has more unread than Newsletters', keysOf(p), ORDER);
// The mail of the bundle on screen is archived somewhere else: the next bundle comes on screen.
await page.evaluate((ids) => {
  for (const id of ids) window.gmail.elsewhere(id, { type: 'archive' });
  window.gmail.retitle('Inbox (3) - someone@example.com - Gmail');
}, [idOf(15), ...SCREENS['label:Receipts'].rows]);
await screenIs('nolabel');
p = await panel(page);
check('the bundle on screen has nothing left: it leaves the panel, and the next one below is on screen', [keysOf(p), onOf(p), (await sight(page)).stage], [ORDER.filter((k) => k !== 'label:Receipts'), ['nolabel'], 'list']);
// A pinned bundle with nothing left stays in the panel, struck through with a tick; the screen goes on all the same.
await clickBundle(page, 'label:Alpha');
await screenIs('label:Alpha');
await page.evaluate((ids) => {
  for (const id of ids) window.gmail.elsewhere(id, { type: 'archive' });
  window.gmail.retitle('Inbox (2) - someone@example.com - Gmail');
}, SCREENS['label:Alpha'].rows);
await screenIs('label:Newsletters');
p = await panel(page);
check('a pinned bundle with nothing left stays in the panel with a tick, and the next one below is on screen', [keysOf(p), p.rows.map((r) => [r.count, r.done, r.fresh])[2], onOf(p)], [ORDER.filter((k) => k !== 'label:Receipts'), ['✓', true, false], ['label:Newsletters']]);
await clickBundle(page, 'label:Alpha');
await screenIs('label:Alpha', []);
h = await header(page);
check('gone to by hand, the empty bundle stays on screen, and its header says all is clear', [(await sight(page)).stage, h.name, h.fresh], ['list', 'Alpha', 'All clear']);

// ---- the bundle settings are followed while the tab is open ----
await b.keep(SETTINGS, { pinned: ['Alpha'], hidden: ['Newsletters'], showNoLabel: true });
await entriesAre(['home', 'label:Alpha', 'label:Work', 'nolabel']);
await until(page, () => [...document.getElementById('tidings-panel').shadowRoot.querySelectorAll('[data-key] .c')].at(-1)?.textContent === '5');
p = await panel(page);
check('pinned and hidden labels are followed: one pinned bundle, the hidden label\'s mail under "No label"', [p.rows.map((r) => [r.key, r.count]), p.lines.length, onOf(p)], [
  [
    ['home', '2'],
    ['label:Alpha', '✓'],
    ['label:Work', '5'],
    ['nolabel', '5'],
  ],
  2,
  ['label:Alpha'],
]);
await clickBundle(page, 'nolabel');
await screenIs('nolabel', [13, 11, 7, 4, 2].map(idOf));
await b.keep(SETTINGS, { pinned: ['Work', 'Alpha'] });
await entriesAre(ORDER.filter((k) => k !== 'label:Receipts'));

// ---- Gmail's split layout: the rail while an email is up ----
await open({ split: true });
const wide = await panel(page);
await clickBundle(page, 'label:Alpha');
await screenIs('label:Alpha');
await press('Enter');
await emailIs(idOf(9));
await stageIs(page, 'read-split');
p = await panel(page);
x = await boxes(page);
h = await header(page);
const room = W - 56 - 68 - 64;
const beside = r1((room - 3) * 0.394107);
check('split: while an email is up the panel is folded to its rail, our list right after it', [p.word, x.panel, x.host, h.box, h.name], ['rail', [68, 64, 64, H - 80], [132, 64, beside, H - 80], [132, 64, beside, 60], 'Alpha']);
check('the rail has a mark for every bundle, level with its row in the wide panel, and no title or footer', [keysOf(p), topsOf(p), p.rows.map((r) => r.box[2]), p.lines, p.foot], [
  ORDER,
  topsOf(wide),
  ORDER.map(() => 64),
  [
    [90, 160, 20, 1],
    [90, 246, 20, 1],
  ],
  null,
]);
check('on the rail Home has the house, the bundle on screen its square, the others a short line', [p.rows.map((r) => r.mark), onOf(p)], [['house', 'line', 'square', 'line', 'line', 'line'], ['label:Alpha']]);
await press('ArrowDown');
await emailIs(idOf(3));
check('split: the arrows go on through the bundle beside the email', [(await sight(page)).cursor, (await sight(page)).stage, (await panel(page)).word], [[idOf(3)], 'read-split', 'rail']);
await press('Escape');
await stageIs(page, 'list');
p = await panel(page);
check('split: closed, the panel is wide again, on the same bundle', [p.word, topsOf(p), onOf(p), (await sight(page)).rows], ['wide', topsOf(wide), ['label:Alpha'], SCREENS['label:Alpha'].rows]);

// The user turned the folding off: the panel stays wide beside the email.
await b.keep('prefs', { autoCollapse: false });
await press('Enter');
await emailIs(idOf(3));
await stageIs(page, 'read-split');
x = await boxes(page);
check('split, folding turned off: the panel stays wide while an email is up', [(await panel(page)).word, x.panel, x.host[0]], ['wide', [68, 64, 264, H - 80], 332]);
await press('Escape');
await stageIs(page, 'list');
// Folded by hand, and another width: followed while the tab is open.
await b.keep('prefs', { collapsed: true });
await until(page, () => document.documentElement.getAttribute('data-tidings-panel') === 'rail' && document.getElementById('tidings-panel').getBoundingClientRect().width === 64);
x = await boxes(page);
check('folded by hand: the rail beside our list, which has the room it leaves', [x.panel, x.host, (await sight(page)).stage], [[68, 64, 64, H - 80], [132, 64, W - 56 - 132, H - 80], 'list']);
await b.keep('prefs', { width: 320 });
await until(page, () => document.documentElement.getAttribute('data-tidings-panel') === 'wide' && document.getElementById('tidings-panel').getBoundingClientRect().width === 320);
x = await boxes(page);
p = await panel(page);
check("the user's width: the panel that wide, its rows with it, our list after it", [x.panel, p.rows[0].box, x.host], [[68, 64, 320, H - 80], [78, 118, 300, 34], [388, 64, W - 56 - 388, H - 80]]);
await b.keep('prefs', {});
await until(page, () => Math.abs(document.getElementById('tidings-panel').getBoundingClientRect().width - 264) < 0.2);

// ---- what the panel does by itself ----
await b.keep(SETTINGS, { pinned: ['Work', 'Alpha'], colors: { kept: 'as it is' } });
await b.keep('prefs', { hideEmptyPane: true, other: 'kept' });
await open();
const wordIs = (word) => until(page, (w) => document.documentElement.getAttribute('data-tidings-panel') === w, word);
const widthIs = (w) => until(page, (want) => Math.abs(document.getElementById('tidings-panel').getBoundingClientRect().width - want) < 0.2, w);
const inPanel = (sel) => page.evaluate((s) => {
  const r = document.getElementById('tidings-panel').shadowRoot.querySelector(s).getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
}, sel);
/** The widths the panel had from the moment it was asked to fold, frame by frame, until it stood. */
const glide = async (act) => {
  await page.evaluate(() => {
    const panel = document.getElementById('tidings-panel');
    window.__glide = [];
    const from = panel.getBoundingClientRect().width;
    let since = 0;
    const tick = (at) => {
      const w = panel.getBoundingClientRect().width;
      if (w !== from && !since) since = at;
      window.__glide.push([since ? at - since : 0, w]);
      if (!since || at - since < 400) requestAnimationFrame(tick);
      else window.__glided = true;
    };
    window.__glided = false;
    requestAnimationFrame(tick);
  });
  await act();
  await until(page, () => window.__glided);
  return page.evaluate(() => window.__glide);
};
const steps = await glide(() => press('\\'));
const moving = steps.filter(([, w]) => w > 64.2 && w < 263.8);
const done = steps.find(([, w]) => w <= 64.2)?.[0] ?? null;
check('the backslash folds the panel: it glides to its rail and stands there within the time it has', [moving.length >= 3, done !== null && done <= 200, steps.at(-1)[1]], [true, true, 64]);
// (The browser gives the fields back in the order of their names.)
check('it is kept, beside what else is in the settings', await b.kept('prefs'), { collapsed: true, hideEmptyPane: true, other: 'kept' });
check('the keys are with the list, and Gmail heard nothing', [(await panel(page)).focused, (await sight(page)).cursor, await heard()], [false, [idOf(11)], []]);
await page.mouse.click(...(await inPanel('.head > button:last-child')));
await wordIs('wide');
await widthIs(264);
check('the button in its head unfolds it, and the keys stay with the list', [(await b.kept('prefs')).collapsed, (await panel(page)).focused, await page.evaluate(() => document.activeElement === document.body || document.activeElement?.id !== 'tidings-panel')], [false, false, true]);
await press('j');
check('the arrows of the list go on', (await sight(page)).cursor, [idOf(4)]);
await page.mouse.click(...(await inPanel('.head > button:last-child')));
await wordIs('rail');
await press('ArrowLeft');
await wordIs('wide');
await widthIs(264);
check('the left arrow unfolds the panel it hands the keys to', [(await b.kept('prefs')).collapsed, (await panel(page)).focused], [false, true]);

// A pin: by the key, and by the mouse on a row.
await press('End');
await press('ArrowUp');
await screenIs('label:Receipts');
await press('p');
await entriesAre(['home', 'label:Work', 'label:Alpha', 'label:Receipts', 'label:Newsletters', 'nolabel']);
p = await panel(page);
check('p pins the bundle on screen below the ones pinned before; it stays on screen, the keys with the panel', [onOf(p), p.focused, p.lines.length], [['label:Receipts'], true, 2]);
check('it is kept, beside what else is in the settings', await b.kept(SETTINGS), { colors: { kept: 'as it is' }, pinned: ['Work', 'Alpha', 'Receipts'] });
await page.mouse.move(...(await inPanel('[data-key="label:Work"] .name')));
await page.waitForTimeout(250);
check('under the mouse a row shows its pin in the place of the dot', await page.evaluate(() => {
  const row = document.getElementById('tidings-panel').shadowRoot.querySelector('[data-key="label:Work"]');
  return ['.pin', '.new'].map((s) => getComputedStyle(row.querySelector(s)).opacity);
}), ['1', '0']);
await page.mouse.click(...(await inPanel('[data-key="label:Work"] .pin')));
await entriesAre(['home', 'label:Alpha', 'label:Receipts', 'label:Work', 'label:Newsletters', 'nolabel']);
check('a click on the pin unpins that bundle, and leaves the screen as it is', [onOf(await panel(page)), (await b.kept(SETTINGS)).pinned], [['label:Receipts'], ['Alpha', 'Receipts']]);
await press('p');
await entriesAre(['home', 'label:Alpha', 'label:Work', 'label:Newsletters', 'label:Receipts', 'nolabel']);

// The mail of a bundle goes elsewhere: it keeps its place until the user asks for the inbox to be read afresh.
// (The first time is for the places themselves: one unpinned since they were last set has none to keep.)
const read = () => until(page, () => !document.querySelector('#tidings-list > .tidings-band > *'));
await press('r');
await read();
await page.evaluate((ids) => {
  for (const id of ids) window.gmail.elsewhere(id, { type: 'archive' });
  window.gmail.retitle('Inbox (2) - someone@example.com - Gmail');
}, SCREENS['label:Newsletters'].rows.slice(0, 2));
await until(page, () => document.getElementById('tidings-panel').shadowRoot.querySelector('[data-key="label:Newsletters"] .c')?.textContent === '1');
check('the bundles stay in their order as their mail goes', keysOf(await panel(page)), ['home', 'label:Alpha', 'label:Work', 'label:Newsletters', 'label:Receipts', 'nolabel']);
await press('r');
await entriesAre(['home', 'label:Alpha', 'label:Work', 'label:Receipts', 'label:Newsletters', 'nolabel']);
await read();
check('r sorts them by what is in them now; the bundle on screen stays, and the keys with the panel', [onOf(await panel(page)), (await panel(page)).focused], [['label:Receipts'], true]);
check('Gmail heard none of those keys', await heard(), []);

// ---- the head and the pins, held against the structure in use on the same page ----
const shots = process.argv[4];
const furniture = (tag) => page.evaluate((name) => {
  const root = document.querySelector(name).shadowRoot;
  const box = (el) => {
    const r = el?.getBoundingClientRect();
    return r && r.width ? [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10) : null;
  };
  const look = (el) => {
    if (!el) return null;
    const cs = getComputedStyle(el);
    const svg = el.querySelector('svg');
    return { title: el.title, says: el.getAttribute('aria-label'), box: box(el), color: cs.color, back: cs.backgroundColor, round: cs.borderRadius, svg: box(svg), draws: [...svg.querySelectorAll('path')].map((d) => [d.getAttribute('d'), getComputedStyle(d).fill, getComputedStyle(d).stroke]) };
  };
  const row = (key) => root.querySelector(`[data-key="${key}"]`);
  return {
    head: [...root.querySelectorAll('.head > button')].filter((el) => el.offsetWidth).map(look),
    title: box(root.querySelector('.head .title')),
    // Home, where the panel begins, and the line under it. (What it counts goes by a search there, which this page has none of.)
    first: ((el) => ({ word: el.querySelector('.name')?.textContent, box: box(el), house: box(el.querySelector('svg')), name: box(el.querySelector('.name')), draws: [...el.querySelectorAll('path')].map((d) => [d.getAttribute('d'), getComputedStyle(d).fill, getComputedStyle(d).stroke]), line: box(el.nextElementSibling), looks: ['font', 'color', 'backgroundColor', 'borderRadius'].map((k) => getComputedStyle(el)[k]) }))(root.querySelector('.bun.home')),
    pinned: look(row('label:Work')?.querySelector('.pin')),
    pin: look(row('label:Newsletters')?.querySelector('.pin')),
    count: box(row('label:Work')?.querySelector('.c')),
    dot: box(row('label:Work')?.querySelector('.new')),
    list: box(root.querySelector('.list')),
    foot: box(root.querySelector('.foot')),
  };
}, tag);
/** The menu at the foot, then the sheet of keys, opened by the mouse: where they stand and what they say. */
const opened = async (tag, shot) => {
  const at = (sel, n = 0) => page.evaluate(([name, s, i]) => {
    const r = document.querySelector(name).shadowRoot.querySelectorAll(s)[i].getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  }, [tag, sel, n]);
  const look = (sel) => page.evaluate(([name, s]) => {
    const el = document.querySelector(name).shadowRoot.querySelector(s);
    const box = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10); };
    const cs = getComputedStyle(el);
    const parts = [...el.querySelectorAll('.mi, .msep, svg')].map((e) => [e.textContent, box(e), getComputedStyle(e)[e.className === 'msep' ? 'backgroundColor' : 'color']]);
    return { box: box(el), back: cs.backgroundColor, round: cs.borderRadius, shadow: cs.boxShadow, parts };
  }, [tag, sel]);
  await page.mouse.click(...(await at('.foot .dots')));
  await page.waitForTimeout(300);
  const menu = await look('.menu');
  if (shot) await page.screenshot({ path: `${shot}-menu.png`, clip: { x: 56, y: 480, width: 420, height: 320 } });
  await page.mouse.click(...(await at('.mi', 4)));
  await page.waitForTimeout(300);
  const sheet = await look('.sheet');
  const words = await page.evaluate((name) => [...document.querySelector(name).shadowRoot.querySelectorAll('.sheet h2, .sheet .kr, .sheet .close')].map((e) => {
    const cs = getComputedStyle(e.querySelector('dt') ?? e);
    return [e.textContent, cs.color, cs.fontSize, Math.round(e.getBoundingClientRect().height * 10) / 10];
  }), tag);
  if (shot) await page.screenshot({ path: `${shot}-sheet.png`, clip: { x: 56, y: 380, width: 420, height: 420 } });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  const shut = await page.evaluate((name) => !document.querySelector(name).shadowRoot.querySelector('.sheet, .menu'), tag);
  return { menu, sheet: { left: sheet.box[0], width: sheet.box[2], bottom: Math.round((sheet.box[1] + sheet.box[3]) * 10) / 10, back: sheet.back, round: sheet.round, shadow: sheet.shadow }, words, shut };
};
/** Where the middle of an element in a panel is, for the mouse. */
const middle = (tag, sel) => page.evaluate(([name, s]) => {
  const r = document.querySelector(name).shadowRoot.querySelector(s).getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
}, [tag, sel]);
/** The edge dragged by the mouse: how it looks, and at every step how wide the panel is and where what is beside it begins. */
const dragged = async (tag, shot) => {
  const edge = () => page.evaluate((name) => {
    const el = document.querySelector(name).shadowRoot.querySelector('.resize');
    const r = el.getBoundingClientRect();
    const line = getComputedStyle(el, '::after');
    return [[r.left, r.top, r.width, r.height], el.title, getComputedStyle(el).cursor, line.width, line.backgroundColor, line.opacity];
  }, tag);
  const stands = () => page.evaluate((name) => new Promise((done) => {
    const look = () => {
      const beside = [...document.querySelectorAll('#tidings-list, div.nH.bkK')].map((e) => e.getBoundingClientRect()).find((r) => r.width);
      done([document.querySelector(name).shadowRoot.querySelector('aside').getBoundingClientRect().width, beside.left]);
    };
    // (The width follows the mouse in the next frame: this is looked at in the one after it.)
    requestAnimationFrame(() => requestAnimationFrame(look));
  }), tag);
  const [x, y] = await middle(tag, '.resize');
  const out = { still: await edge() };
  await page.mouse.move(x, y);
  await page.waitForTimeout(300);
  out.under = await edge();
  await page.mouse.down();
  out.steps = [];
  for (const by of [6, 25, 61, 60, -20, -400, -30, 500, 90]) {
    await page.mouse.move(x + by, y + 3);
    out.steps.push([by, ...(await stands())]);
  }
  if (shot) await page.screenshot({ path: `${shot}-drag.png`, clip: { x: 56, y: 56, width: 520, height: 320 } });
  await page.mouse.up();
  await page.waitForTimeout(400);
  out.end = [await stands(), (await b.kept('prefs')).width];
  return out;
};
/** The name beside a mark of the rail, with the mouse on it and off it again. */
const named = async (tag, tip, shot) => {
  const look = () => page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return [el.textContent, el.getAttribute('role'), [r.left, r.top, r.width, r.height], ...['font', 'letterSpacing', 'color', 'backgroundColor', 'padding', 'borderRadius', 'boxShadow', 'zIndex', 'pointerEvents'].map((k) => cs[k])];
  }, tip);
  const out = [];
  for (const key of ['label:Work', 'label:Newsletters']) {
    await page.mouse.move(...(await middle(tag, `[data-key="${key}"]`)));
    await page.waitForTimeout(60);
    out.push(await look());
    if (shot && key === 'label:Work') await page.screenshot({ path: `${shot}-name.png`, clip: { x: 56, y: 56, width: 420, height: 320 } });
  }
  await page.mouse.move(600, 500);
  await page.waitForTimeout(60);
  out.push(await look());
  return out;
};
/** What moves in the panel, and how, right after a click on the pin of a bundle. */
const pinning = async (tag, key) => {
  const [x, y] = await middle(tag, `[data-key="${key}"]`);
  await page.mouse.move(x, y);
  await page.waitForTimeout(250);
  await page.evaluate((name) => {
    window.__moved = null;
    const list = document.querySelector(name).shadowRoot.querySelector('.list');
    const tick = () => {
      const runs = [...list.children].flatMap((el) => el.getAnimations().filter((a) => !(a instanceof CSSTransition)).map((a) => {
        const { duration, delay, easing, fill } = a.effect.getTiming();
        return [el.getAttribute('data-key') ?? 'line', a.effect.getKeyframes().map((k) => k.transform), duration, delay, easing, fill];
      }));
      if (runs.length) window.__moved = runs;
      else requestAnimationFrame(tick);
    };
    tick();
  }, tag);
  await page.mouse.click(...(await middle(tag, `[data-key="${key}"] .pin`)));
  await until(page, () => window.__moved);
  return page.evaluate(() => window.__moved);
};
/** The motions the structure in use has for a bundle that is gone and for one that comes in, by its style sheet. */
const sheets = (rail) => page.evaluate((folded) => {
  const list = document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.list');
  const out = {};
  for (const word of ['leaving', 'arriving']) {
    const el = list.appendChild(document.createElement('div'));
    el.className = `bun label ${word}`;
    const run = el.getAnimations().find((a) => a instanceof CSSAnimation);
    const { duration, delay } = run.effect.getTiming();
    // (The ease is on each keyframe of an animation of a style sheet.)
    out[word] = [duration, delay, run.effect.getKeyframes()[0].easing, run.effect.getKeyframes().map((k) => k.opacity), folded];
    el.remove();
  }
  return out;
}, rail);
const looks = {};
const opens = {};
const drags = {};
const names = {};
const pinned = {};
const motions = {};
for (const [mode, tag] of [['0', 'gmail-bundles-panel'], ['1', '#tidings-panel']])
  for (const collapsed of [false, true]) {
    await b.keep(SETTINGS, { pinned: ['Work', 'Alpha'] });
    await b.keep('prefs', { collapsed });
    b.serve('<!doctype html><title>Gmail</title>');
    await page.goto(ELSEWHERE);
    await switchTab(page, mode);
    b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 } }));
    await page.goto(GMAIL + '#inbox');
    await until(page, ([name, folded]) => {
      const root = document.querySelector(name)?.shadowRoot;
      return root?.querySelectorAll('[data-key]').length >= 6 && root.querySelector('aside').classList.contains('rail') === folded;
    }, [tag, collapsed], 30_000);
    await page.mouse.move(600, 500);
    await page.waitForTimeout(500);
    looks[mode + (collapsed ? ' rail' : ' wide')] = await furniture(tag);
    if (shots) await page.screenshot({ path: `${shots}/panel-${mode === '1' ? 'new' : 'old'}${collapsed ? '-rail' : ''}.png`, clip: { x: 56, y: 56, width: 420, height: 320 } });
    const shot = shots && `${shots}/panel-${mode === '1' ? 'new' : 'old'}`;
    if (mode === '0') motions[collapsed ? 'rail' : 'wide'] = await sheets(collapsed);
    if (collapsed) names[mode] = await named(tag, mode === '1' ? '[data-tidings-tip]' : '[data-gb-rail-tip]', shot);
    else {
      opens[mode] = await opened(tag, shot);
      pinned[mode] = await pinning(tag, 'label:Newsletters');
      await page.waitForTimeout(400);
      drags[mode] = await dragged(tag, shot);
    }
  }
check('the edge of the panel stands and looks as in the structure in use, and the panel and what is beside it are with the mouse at every step', drags[1], drags[0]);
check('from the least width there is to the most, and the last is kept', [drags[1].steps.map(([, w]) => w), drags[1].end], [[270, 289, 325, 324, 244, 208, 234, 440, 354], [[354, 68 + 354], 354]]);
check('the name beside a mark of the rail stands, looks and says what it does in the structure in use, and is gone with the mouse', names[1], names[0]);
check('(and it was there)', names[1].map((n) => n?.[0] ?? null), ['Work · 5', 'Newsletters · 3', null]);
check('a bundle that is pinned glides to its place, and the others make room, as in the structure in use', pinned[1], pinned[0]);
check('the menu at the foot stands, looks and says what it does in the structure in use', opens[1].menu, opens[0].menu);
check('the sheet of keys stands and looks as there, and Esc closes it', [opens[1].sheet, opens[1].shut], [opens[0].sheet, opens[0].shut]);
if (process.env.WORDS) console.log(JSON.stringify([opens[0].words, opens[1].words]));
check('it says less than there, in the same words: the keys that work here', [opens[1].words.map(([w]) => w), opens[1].words.filter((w) => !opens[0].words.some((o) => JSON.stringify(o) === JSON.stringify(w)))], [
  ['Keyboard', 'Bundles panel←', 'Next, previous↑↓', 'Open→', 'Collapse panel\\', 'Archive bundlee', 'Trash bundled', 'Archive the row under the cursore', 'Delete the row under the cursord#', 'Labelsl', 'Pinp', 'Refreshr', 'Esc or ? closes'],
  [],
]);
check('the buttons in the head, the pins, the counts and the dots stand and look as in the structure in use', looks['1 wide'], looks['0 wide']);
check('and so does what is left of them on the rail', looks['1 rail'], looks['0 rail']);

// ---- the words under the bundles, held against the structure in use on the same page ----
const words = {};
/** The words that stand in the panel under `sel`: what they say, where they stand and how they look, part by part. */
const said = (tag, sel) => page.evaluate(([name, s]) => {
  const el = document.querySelector(name).shadowRoot.querySelector(s);
  return [el, ...el.children].map((e) => {
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    return [e.textContent, [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10), ...['font', 'color', 'backgroundColor', 'borderRadius', 'border', 'padding', 'textAlign', 'cursor', 'animationDuration'].map((k) => cs[k])];
  });
}, [tag, sel]);
for (const [mode, tag] of [['0', 'gmail-bundles-panel'], ['1', '#tidings-panel']]) {
  await b.keep(SETTINGS, { pinned: ['Work'], showNoLabel: false });
  await b.keep('prefs', {});
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, mode);
  b.serve(await fakeGmail({ mails: [mail(2), mail(1)], quirks: { bySelf: 0 } }));
  const comes = async (at, sel) => {
    await page.goto('about:blank');
    await page.goto(GMAIL + at);
    await until(page, ([name, s]) => document.querySelector(name)?.shadowRoot?.querySelector(s), [tag, sel], 30_000);
    await page.mouse.move(600, 500);
    await page.waitForTimeout(600);
    if (shots) await page.screenshot({ path: `${shots}/panel-${mode === '1' ? 'new' : 'old'}-${at.slice(1)}-words.png`, clip: { x: 56, y: 56, width: 420, height: 320 } });
  };
  await comes('#inbox', '.zero');
  words[mode + ' zero'] = await said(tag, '.zero');
  if (mode === '1') await comes('#sent', '.words:not(.zero)');
  // (The structure in use remembers the inbox from one load to the next, so it has no reason to say this here: its
  // style sheet shows how it would.)
  else
    await page.evaluate(([name, [text, button]]) => {
      const zero = document.querySelector(name).shadowRoot.querySelector('.zero');
      const el = document.createElement('div');
      el.className = 'empty';
      el.append(Object.assign(document.createElement('p'), { textContent: text }), Object.assign(document.createElement('button'), { className: 'pillbtn', textContent: button }));
      zero.replaceWith(el);
    }, [tag, ['Open your inbox once so bundles can be built from it.', 'Go to Inbox']]);
  words[mode + ' unread'] = await said(tag, mode === '1' ? '.words' : '.empty');
}
check('with nothing left in any bundle the panel says so as the structure in use does', [words['1 zero'], words['1 zero'][0][0]], [words['0 zero'], '✓Inbox zeroEvery bundle is clear.']);
check("in a tab that came up on another view of Gmail's it says that the inbox has to be opened once, in the look the structure in use has for that", words['1 unread'], words['0 unread']);

// ---- a bundle that is gone, and one that comes in ----
/** What every frame shows of the list of bundles from a change on, for as long as something moves there. */
const watched = async (act, shot) => {
  await page.evaluate(() => {
    const list = document.getElementById('tidings-panel').shadowRoot.querySelector('.list');
    window.__seen = [];
    window.__runs = null;
    let still = 0;
    const tick = () => {
      const all = [...list.children].filter((el) => el.hasAttribute('data-key'));
      const runs = all.flatMap((el) => el.getAnimations().filter((a) => !(a instanceof CSSTransition)).map((a) => {
        const { duration, delay, easing } = a.effect.getTiming();
        const k = a.effect.getKeyframes();
        return [el.getAttribute('data-key'), k[0].transform ? 'glides' : 'shows', duration, delay, easing, k.map((f) => f.opacity ?? null)];
      }));
      if (runs.length) {
        window.__runs ??= runs;
        window.__seen.push(all.map((el) => [el.getAttribute('data-key'), Math.round(el.getBoundingClientRect().top * 10) / 10, Number(getComputedStyle(el).opacity)]));
      } else if (window.__runs) still++;
      if (still < 3) requestAnimationFrame(tick);
      else window.__over = true;
    };
    window.__over = false;
    requestAnimationFrame(tick);
  });
  await act();
  if (shot) {
    await until(page, () => window.__runs);
    await page.screenshot({ path: shot, clip: { x: 56, y: 56, width: 420, height: 320 } });
  }
  await until(page, () => window.__over);
  return page.evaluate(() => ({ runs: window.__runs, seen: window.__seen }));
};
const alpha = SCREENS['label:Alpha'].rows.map((id, i) => mail([9, 3][i], { labels: ['Alpha'], labelColors: { Alpha: COLOR.Alpha } }));
for (const collapsed of [false, true]) {
  await b.keep(SETTINGS, {});
  await b.keep('prefs', { collapsed });
  const all = ['home', 'label:Work', 'label:Alpha', 'label:Newsletters', 'label:Receipts', 'nolabel'];
  await open({}, all);
  const before = await panel(page);
  const top = (key) => before.rows.find((r) => r.key === key).box[1];
  const how = motions[collapsed ? 'rail' : 'wide'];
  const where = collapsed ? 'on the rail, ' : '';
  const left = await watched(() => page.evaluate((ids) => {
    for (const id of ids) window.gmail.elsewhere(id, { type: 'archive' });
    window.gmail.retitle('Inbox (3) - someone@example.com - Gmail');
  }, SCREENS['label:Alpha'].rows), shots && `${shots}/panel-new${collapsed ? '-rail' : ''}-leaving.png`);
  const below = all.slice(3);
  check(`${where}a bundle that is gone fades by the motion the structure in use has for it; the ones below wait for that, and glide`, left.runs, [
    ['label:Alpha', 'shows', ...how.leaving.slice(0, 4)],
    ...below.map((key) => [key, 'glides', 250, 200, 'cubic-bezier(0.2, 0, 0, 1)', [null, null]]),
  ]);
  /** Whether a row went from one place to the other with no step back, and began at the first. */
  const smooth = (frames, key, from, to) => {
    const tops = frames.map((f) => f.find(([k]) => k === key)?.[1]).filter((v) => v !== undefined);
    const way = Math.sign(to - from);
    return Math.abs(tops[0] - from) < 1 && tops.every((v, i) => !i || (v - tops[i - 1]) * way >= -0.1) && tops.every((v) => (v - from) * way >= -0.1 && (to - v) * way >= -0.1);
  };
  check(`${where}no row jumps on the way, and what is above stands still`, [below.map((key) => smooth(left.seen, key, top(key), top(key) - 35)), left.seen.every((f) => ['home', 'label:Work', 'label:Alpha'].every((key) => { const at = f.find(([k]) => k === key); return !at || (at[1] === top(key) || collapsed); }))], [[true, true, true], true]);
  await entriesAre(all.filter((k) => k !== 'label:Alpha'));
  const came = await watched(() => page.evaluate((mails) => {
    for (const m of mails) window.gmail.arrive(m);
    window.gmail.retitle('Inbox (4) - someone@example.com - Gmail');
  }, alpha));
  await entriesAre(['home', 'label:Work', 'label:Alpha', 'label:Newsletters', 'label:Receipts', 'nolabel']);
  check(`${where}one that comes in shows by the motion the structure in use has for it, once the others made room`, came.runs.sort((a, b) => a[1].localeCompare(b[1])), [
    ...below.map((key) => [key, 'glides', 220, 0, 'cubic-bezier(0.2, 0, 0, 1)', [null, null]]),
    ['label:Alpha', 'shows', ...how.arriving.slice(0, 4)],
  ]);
  check(`${where}no row jumps on that way either`, below.map((key) => smooth(came.seen, key, top(key) - 35, top(key))), [true, true, true]);
}

// ---- folded with the mouse on a row: one step from one look to the other ----
await b.keep(SETTINGS, { pinned: ['Work', 'Alpha'] });
await b.keep('prefs', {});
await open();
await page.mouse.move(...(await inPanel('[data-key="label:Newsletters"]')));
await page.waitForTimeout(300);
const colours = () => page.evaluate(() => {
  const root = document.getElementById('tidings-panel').shadowRoot;
  return [root.querySelector('aside').className, root.querySelector('aside').getAnimations({ subtree: true }).length, getComputedStyle(root.querySelector('[data-key="label:Newsletters"]')).backgroundColor];
});
const lit = await colours();
await press('\\');
const folded = await colours();
await press('\\');
check('no colour fades as the panel folds and unfolds under the mouse', [lit[2] !== 'rgba(0, 0, 0, 0)', folded, await colours()], [true, ['panel rail', 0, 'rgba(0, 0, 0, 0)'], ['panel', 0, lit[2]]]);
await page.mouse.move(600, 500);

// ---- the buttons, reached with Tab ----
const focusIs = (says) => until(page, (want) => (document.activeElement?.shadowRoot?.activeElement?.getAttribute('aria-label') ?? null) === want, says);
/** Tab, until the button that says `says` has the browser's focus. */
const tabTo = async (says) => {
  for (let i = 0; i < 40; i++) {
    if ((await page.evaluate(() => document.activeElement?.shadowRoot?.activeElement?.getAttribute('aria-label') ?? null)) === says) return;
    await press('Tab');
  }
  await focusIs(says);
};
await tabTo('Collapse panel');
if (shots) await page.screenshot({ path: `${shots}/panel-new-tab.png`, clip: { x: 56, y: 56, width: 420, height: 120 } });
await heard();
await press('Enter');
await wordIs('rail');
await press('Space');
await wordIs('wide');
check('Enter and the space bar press the button that folds the panel; nothing opens, and Gmail hears nothing', [(await sight(page)).stage, (await sight(page)).email, await heard()], ['list', null, []]);
await tabTo('More');
await heard();
await press('Enter');
await until(page, () => document.getElementById('tidings-panel').shadowRoot.querySelector('.mi.lit')?.textContent === 'Sent');
await press('ArrowDown');
await press('Escape');
await until(page, () => !document.getElementById('tidings-panel').shadowRoot.querySelector('.menu'));
await press('j');
await press('Enter');
await emailIs(idOf(4));
check("the menu opened by Enter shows where the keys are; after the next key of the list Enter opens the cursor's email", [(await sight(page)).stage, await heard()], ['read', []]);

// ---- the menu's own keys ----
await b.keep('prefs', {});
await open();
await page.mouse.click(...(await inPanel('.foot .dots')));
const litIs = (name) => until(page, (want) => (document.getElementById('tidings-panel').shadowRoot.querySelector('.mi.lit')?.textContent ?? null) === want, name);
await press('ArrowDown');
await litIs('Drafts');
await press('ArrowUp');
await litIs('Sent');
const steps0 = await page.evaluate(() => history.length);
await press('Enter');
await stageIs(page, 'native');
check('the menu goes to Gmail\'s other views, one step on in the history, and is closed; Gmail heard none of its keys', [(await sight(page)).address, (await page.evaluate(() => history.length)) - steps0, await page.evaluate(() => !!document.getElementById('tidings-panel').shadowRoot.querySelector('.menu')), await heard()], ['sent', 1, false, []]);
await page.goBack();
await stageIs(page, 'list');

report(b.errs);
await b.close();

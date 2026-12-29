// Gmail has three densities (Default, Comfortable, Compact), and our own list takes the height of its rows from Gmail's
// style sheet, whatever that is (lib/engine/copy.ts, lib/engine/rowHigh.ts). In a real browser, for only there a row has a
// height: every row of our list is as high as the next, drawn or not, the list is as long as they say, and the cards of
// Home end where their rows end.
// - With rows of another height from the start: on Home, in the inbox far down, beside an email.
// - Changed while the tab is open, as in Gmail's quick settings: on Home, in the inbox, beside an email and with the list
//   out of sight. The cursor's row stays where it stands, and whole in sight.
// How high Gmail's rows are in the two other densities is not known: the numbers here are made up, and none of them is in
// our code.
// node e2e/v2-row-heights.mjs <extension dir>
import { ACCOUNT, check, ELSEWHERE, fakeGmail, GMAIL, launch, mail, report, stageIs, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const MANY = 60;
const MAILS = Array.from({ length: MANY }, (_, i) => mail(MANY - i, { unread: i % 3 === 0, starred: i % 5 === 0, labels: i % 4 ? ['Work'] : [] }));
/** The padding of a row above and below, by the density: on one line it is 20px and that, narrow 60px and that. */
const DENSITY = { '': 10, 'fake-comfortable': 8, 'fake-compact': 4 };
const CSS = Object.entries(DENSITY).map(([c, px]) => (c ? `.${c} tr.zA { padding: ${px}px 0; }` : '')).join(' ');

async function open(split, density) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  b.serve((await fakeGmail({ mails: MAILS, split, quirks: { bySelf: 0 } }, CSS)).replace('<body>', `<body class="${density}">`));
  await page.goto(GMAIL + '#inbox');
  await until(page, () => document.querySelectorAll('#tidings-list [data-tidings-row]').length > 5, null, 30_000);
  await page.waitForTimeout(1000);
}
/** The user picks another density: Gmail draws its page by other rules from then on. (How it does that is not known.) */
const pick = async (density) => {
  await page.evaluate(([all, one]) => (document.body.classList.remove(...all), one && document.body.classList.add(one)), [Object.keys(DENSITY).filter(Boolean), density]);
  await page.waitForTimeout(200);
};
const keys = async (...all) => {
  for (const k of all) await page.keyboard.press(k);
  await page.waitForTimeout(600);
};
/** Every height there is among the rows, what is left over of the list, by how much a card ends elsewhere than 8px under its last row, and where the row of the cursor stands. */
const list = () =>
  page.evaluate(() => {
    const L = document.getElementById('tidings-list');
    const rows = [...L.querySelectorAll('[data-tidings-row]')].map((r) => [r, r.getBoundingClientRect()]);
    const T = L.querySelector('.tf');
    const cards = [...L.querySelectorAll('.tidings-card')].map((c) => c.getBoundingClientRect());
    const last = rows.at(-1)[1].bottom - T.getBoundingClientRect().top + T.scrollTop;
    return {
      heights: [...new Set(rows.map(([, r]) => r.height))],
      over: Math.round(T.scrollHeight - last),
      cards: cards.map((c) => Math.round(c.bottom - Math.max(...rows.filter(([, r]) => r.top >= c.top && r.top < c.bottom).map(([, r]) => r.bottom)))),
      cursor: rows.find(([r]) => r.classList.contains('btb'))?.[1].top ?? null,
    };
  });
const is = async (what, high, cards = [], at = undefined) => {
  const l = await list();
  check(what, { heights: l.heights, over: l.over, cards: l.cards, ...(at === undefined ? {} : { cursor: l.cursor }) }, { heights: [high], over: cards.length ? 24 : 0, cards, ...(at === undefined ? {} : { cursor: at }) });
  return l.cursor;
};

await b.keep('settings:' + ACCOUNT, { home: [{ id: 'a', name: 'Starred', query: 'is:starred' }, { id: 'b', name: 'Unread', query: 'is:unread' }] });
await open(true, 'fake-compact');
await is('Compact from the start, Home', 28, [8, 8]);
await toInbox(page);
await keys(...'j'.repeat(30));
await is('the inbox, far down', 28);
await keys('Enter');
await stageIs(page, 'read-split');
await is('narrow, beside an email', 68);

await open(true, '');
await is('Default from the start, Home', 40, [8, 8]);
await keys('j');
await pick('fake-compact');
await is('Home, made Compact', 28, [8, 8]);
await pick('fake-comfortable');
await is('Home, made Comfortable', 36, [8, 8]);
await toInbox(page);
await keys(...'j'.repeat(30));
// (The cursor's row is the last one in sight, and ends where that does.)
const edge = await is('the inbox, far down', 36);
await pick('');
await is('made Default with the cursor on the last row in sight: that goes up by no more than it is higher now', 40, [], edge - 4);
await pick('fake-comfortable');
await keys('k', 'k', 'k');
const at = await is('three rows up', 36);
await pick('fake-compact');
await is('made Compact: the row of the cursor stays where it is', 28, [], at);
await pick('');
await is('made Default: it does so too', 40, [], at);
await keys('Enter');
await stageIs(page, 'read-split');
const beside = await is('beside an email', 80);
await pick('fake-compact');
await is('made Compact beside an email', 68, [], beside);
await keys('u');
await is('and closed', 28);

await open(false, '');
await toInbox(page);
await keys(...'j'.repeat(30), 'Enter');
await stageIs(page, 'read');
await pick('fake-compact');
await keys('u');
await is('made Compact while an email had the whole width: our list, back, has the new height', 28);
const seen = await page.evaluate(() => {
  const [row, t] = ['#tidings-list .btb', '#tidings-list .tf'].map((s) => document.querySelector(s).getBoundingClientRect());
  return row.top >= t.top && row.bottom <= t.bottom;
});
check('and the row of the cursor is in sight', seen, true);

report(b.errs);
await b.close();

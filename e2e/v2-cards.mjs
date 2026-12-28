// The cards of Home (lib/engine/cards.ts), on Gmail's page as it was seen live (e2e/lib/v2.mjs), with the extension
// loaded, beside what was approved (e2e/lib/approved.mjs). How they move is in e2e/v2-cards-motion.mjs, and what is on
// Home in e2e/v2-home.mjs.
// - Five conversations stand in three cards: where each card, heading and row stands, how it is drawn, and what is
//   painted along its edges, with the cursor, a tick, both, and the mouse on the rows. In the light and in the dark
//   theme, with wide rows, and with narrow ones beside an empty pane. (What is on a row: e2e/v2-looks.mjs.)
// - The row the user is on stays where it stands when an email comes up beside the list. A click on a heading or
//   between two cards does nothing.
// node e2e/v2-cards.mjs <extension dir>
import { PAINT, unlike } from './lib/approved.mjs';
import { decodePng } from './lib/frames.mjs';
import { edgesOf } from './lib/pictures.mjs';
import { ACCOUNT, check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, stageIs, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const shot = async () => decodePng(await page.screenshot());
/** Gmail's notice of a change is not painted: it comes up over the rows when it likes (e2e/v2-motion.mjs says more). Square corners of the list, for the same reason. */
const PLAIN = 'div.b8 { opacity: 0 !important; } #tidings-list, div.nH.bkK > div.nH { border-radius: 0 !important; }';

/** Gmail's page, on Home with all of its `cards`. */
async function open({ mails, cards, css = '', ...setup }) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  b.serve((await fakeGmail({ mails, quirks: { bySelf: 0 }, ...setup }, PLAIN + css)).replace('<head>', `<head><title>Inbox - ${ACCOUNT} - Gmail</title>`));
  await page.goto(GMAIL + '#inbox');
  await until(page, ([rows, cards]) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === rows && document.querySelectorAll('.tidings-card').length === cards, [cards.flatMap(([, ns]) => ns).length, cards.length], 40_000);
  await page.waitForTimeout(700);
}

// ---- the look ----

/** Five conversations of the inbox: two with a star, a new one, and two that only Gmail's search can say it is about. */
const BOSS = { senders: ['Boss'] };
const KINDS = { 15: BOSS, 12: { starred: true }, 9: { unread: true }, 6: { starred: true }, 3: BOSS };
const BOX = Array.from({ length: 15 }, (_, i) => mail(15 - i, { unread: false, ...KINDS[15 - i] }));
const CARDS = [['Starred mail', [12, 6]], ['New', [9]], ['Other', [15, 3]]];
await b.keep('settings:' + ACCOUNT, { home: [{ id: 'a', name: 'Starred mail', query: 'is:starred' }, { id: 'b', name: 'New', query: 'is:unread' }, { id: 'c', name: 'From the boss', query: 'from:boss' }] });
await b.keep('prefs', { hideEmptyPane: false });
/** Gmail in its dark theme, as far as it says something here: the card its lists stand on, and the text of its rows. */
const DARK = 'div.bkK > div.nH { background: #1f1f1f; } table.F { color: #e3e3e3; }';
/**
 * Two things the stand-in page has on Gmail's rows are left out here: that rows out of sight are not drawn (Gmail's own list does so
 * under a class that its searches do not have), and the line around the row with Gmail's cursor, which is the stand-in's.
 */
const OWN = '.T1fcme tr.zA { content-visibility: visible; } tr.zA.btb { outline: 0; }';

/** The marks of `marks` are put on the rows, in the order they show, as Gmail has them. Where each row stands in the window. */
const mark = (marks) =>
  page.evaluate(
    (marks) => {
      const list = document.querySelector('#tidings-list .tf');
      const rows = [...list.querySelectorAll('tr.zA')].filter((r) => r.offsetParent).sort((p, q) => p.getBoundingClientRect().top - q.getBoundingClientRect().top);
      rows.forEach((r, i) => {
        r.classList.toggle('btb', marks[i]?.includes('cursor') ?? false);
        r.classList.toggle('x7', marks[i]?.includes('tick') ?? false);
      });
      return rows.map((r) => window.at(r));
    },
    marks,
  );
/** The list and what stands in it, each with its place in it and its look: the cards, their headings, and the rows with what is drawn before and after them. */
const standing = () =>
  page.evaluate(() => {
    const list = document.querySelector('#tidings-list .tf');
    return { list: [window.at(list), list.clientWidth, list.clientHeight], in: window.drawn(list, list, '.tidings-card, .tidings-card *, tr.zA') };
  });
/** The rows' marks looked at, a list of them for the rows from the top, and the row the mouse is on. */
const LOOKS = [
  [['cursor'], null],
  [[null, 'tick', 'cursor tick', 'tick', 'tick'], 0],
  [['tick', 'tick', null, null, 'cursor'], 3],
];
// (High enough for all of the narrow rows.)
await page.setViewportSize({ width: 1280, height: 900 });
for (const [theme, css] of [['light', ''], ['dark', DARK]]) {
  for (const split of [false, true]) {
    const what = `${theme}, ${split ? 'narrow' : 'wide'} rows`;
    await open({ mails: BOX, cards: CARDS, split, css: OWN + css });
    for (const [i, [marks, mouse]] of LOOKS.entries()) {
      await page.mouse.move(2, 2);
      const rows = await mark(marks);
      if (mouse !== null) await page.mouse.move(rows[mouse][0] + 300, rows[mouse][1] + 20);
      await page.waitForTimeout(300);
      if (!i) check(`${what}: there are three cards with five rows, 44px of each card over its first row`, [await page.evaluate(() => document.querySelectorAll('.tidings-card').length), rows.length, await page.evaluate(() => document.querySelector('#tidings-list tr.zA').getBoundingClientRect().top - document.querySelector('.tidings-card').getBoundingClientRect().top)], [3, 5, 44]);
      check(`${what}, marks ${i}: every card, heading and row stands and is drawn as it was approved`, unlike(`${what}, marks ${i}`, await standing()), []);
      const png = await shot();
      const cards = await page.evaluate(() => [...document.querySelectorAll('.tidings-card')].map((c) => window.at(c)));
      check(`${what}, marks ${i}: and is painted so along its edges`, unlike(`${what}, marks ${i}: painted`, [...cards, ...rows].map((at) => edgesOf(png, at)), PAINT), []);
    }
  }
}

// ---- an email beside the list, and clicks ----

await page.setViewportSize({ width: 1280, height: 800 });
const N = 40;
const range = (from, to) => Array.from({ length: from - to + 1 }, (_, i) => from - i);
const FOUR = [['First', range(40, 37)], ['Second', [36]], ['Third', range(35, 33)], ['Fourth', range(32, 1)]];
const press = (key) => page.keyboard.press(key);
const rest = () => page.waitForTimeout(700);
await b.keep('settings:' + ACCOUNT, { home: FOUR.map(([name]) => ({ id: name, name, query: `label:${name.toLowerCase()} in:inbox` })) });
await b.keep('prefs', { hideEmptyPane: true });
await open({ mails: FOUR.flatMap(([name, ns]) => ns.map((n) => mail(n, { unread: false, labels: [name] }))), cards: FOUR, split: true });
const stands = () =>
  page.evaluate(() => {
    const s = document.querySelector('#tidings-list .tf');
    const row = s.querySelector('[data-tidings-row].btb');
    return { row: row.getAttribute('data-tidings-row'), at: Math.round(row.getBoundingClientRect().top - s.getBoundingClientRect().top), high: row.getBoundingClientRect().height, cards: [...document.querySelectorAll('.tidings-card')].map((c) => c.getBoundingClientRect().height) };
  });
const tall = (high) => FOUR.map(([, ns]) => ns.length * high + 52);
for (let i = 0; i < 25; i++) await press('j');
for (let i = 0; i < 5; i++) await press('k');
await rest();
const wide = await stands();
check('on one line: the cards are as high as their rows', [wide.row, wide.high, wide.cards], [idOf(20), 40, tall(40)]);
await press('Enter');
await stageIs(page, 'read-split');
await rest();
check('an email comes up beside the list: its row stays where it stands, and the cards are as high as the narrow rows', await stands(), { ...wide, high: 80, cards: tall(80) });
await press('u');
await stageIs(page, 'list');
await rest();
check('and so it does when the email is closed', await stands(), wide);

for (let i = 0; i < 25; i++) await press('k');
await rest();
/** What is on show, the row the cursor is on, the email that is up, how many rows are ticked, how many have the mouse on them, and what is selected. */
const quiet = () => page.evaluate(() => [document.documentElement.getAttribute('data-tidings-stage'), document.querySelector('#tidings-list tr.btb')?.getAttribute('data-tidings-row') ?? null, document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') ?? null, document.querySelectorAll('#tidings-list tr.x7').length, document.querySelectorAll('#tidings-list tr.aqw').length, String(getSelection()).trim()]);
const calm = await quiet();
const third = await page.evaluate(() => {
  const r = document.querySelectorAll('.tidings-card')[2].getBoundingClientRect();
  return [r.left, r.top, r.width];
});
for (const [x, y] of [[40, 22], [300, 22], [300, -8], [4, 60]]) await page.mouse.dblclick(third[0] + x, third[1] + y);
check('a click on a heading, between two cards or beside the rows does nothing', [calm.slice(0, 5), await quiet()], [['list', idOf(N), null, 0, 0], calm]);

report(b.errs);
await b.close();

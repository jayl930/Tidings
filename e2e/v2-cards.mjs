// The cards of Home in the new structure (lib/engine/cards.ts), on Gmail's page as it was seen live (e2e/lib/v2.mjs), with
// the extension loaded, beside those of the structure in use, which is the approved look. How they move is in
// e2e/v2-cards-motion.mjs, and what is on Home in e2e/v2-home.mjs.
// - The same five conversations stand in the same three cards in both, and the two lists are the same picture, pixel for
//   pixel: the boxes, the headings, the rows with the cursor, a tick, both, and the mouse on them. In the light and in
//   the dark theme, with wide rows, and with narrow ones beside an empty pane.
// - The row the user is on stays where it stands when an email comes up beside the list. A click on a heading or
//   between two cards does nothing.
// node e2e/v2-cards.mjs <extension dir> <the old stand-in page> <out dir>
import { decodePng } from './lib/frames.mjs';
import { apart, cutOut, keeper } from './lib/pictures.mjs';
import { ACCOUNT, check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, stageIs, switchTab, until } from './lib/v2.mjs';

const save = keeper(process.argv[4] ?? '.');
const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const shot = async () => decodePng(await page.screenshot());
/** Gmail's notice of a change is not painted: it comes up over the rows when it likes (e2e/v2-motion.mjs says more). Square corners of the list, for the same reason. */
const PLAIN = 'div.b8 { opacity: 0 !important; } div.b8:not(.bAp) div.vh { display: none; } #tidings-list, div.nH.bkK > div.nH { border-radius: 0 !important; }';

/**
 * Gmail's page in a structure, 'old', the one in use, or 'new', on Home with all of its `cards`. (It has its title from
 * the start: the structure in use waits 5 s for that otherwise.)
 */
async function open(mode, { mails, cards, css = '', ...setup }) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, mode === 'old' ? '0' : '1');
  b.serve((await fakeGmail({ mails, quirks: { bySelf: 0 }, ...setup }, PLAIN + css)).replace('<head>', `<head><title>Inbox - ${ACCOUNT} - Gmail</title>`));
  await page.goto(GMAIL + '#inbox');
  if (mode === 'new') await until(page, ([rows, cards]) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === rows && document.querySelectorAll('.tidings-card').length === cards, [cards.flatMap(([, ns]) => ns).length, cards.length], 40_000);
  else await until(page, (n) => document.querySelectorAll('td[data-gbh-name]').length === n && !document.getElementById('gb-snap'), cards.length, 40_000);
  await page.waitForTimeout(700);
}

// ---- the look, beside the structure in use ----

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
 * Two things the stand-in page has on Gmail's rows are left out here, in both structures. A list that leaves the rows
 * out of sight undrawn also cuts off what a row draws outside its own box, and that is how the structure in use draws
 * its cards. (Gmail's own list does so under a class that its searches, and Home is one, do not have.) And the line
 * around the row with Gmail's cursor is the stand-in's own.
 *
 * And one thing the two do not have in common: our rows say with Gmail's "Inbox" chip which mail is in the inbox. The
 * rows of the structure in use have it too, but out of sight (lib/gmail-dom/skin.ts, in an English Gmail). So here ours
 * is out of sight as well.
 */
const OWN = '.T1fcme tr.zA { content-visibility: visible; } tr.zA.btb { outline: 0; } #tidings-list div.ar.as:has(> .at[title="Inbox"]) { display: none !important; }';

/**
 * The rows of the list, in the order they show: [who, where], the marks of `marks` put on them as Gmail has them; the
 * place of the list; and where the number in each heading begins, px from the edge of the list.
 */
const rowsAs = (mode, marks) =>
  page.evaluate(
    ([mode, marks]) => {
      const list = mode === 'old' ? [...document.querySelectorAll('div[role="main"] .Nu.tf')].find((e) => e.offsetParent) : document.querySelector('#tidings-list .tf');
      const box = (r) => [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10);
      const rows = [...list.querySelectorAll('tr.zA')].filter((r) => r.offsetParent).sort((p, q) => p.getBoundingClientRect().top - q.getBoundingClientRect().top);
      rows.forEach((r, i) => {
        r.classList.toggle('btb', marks[i]?.includes('cursor') ?? false);
        r.classList.toggle('x7', marks[i]?.includes('tick') ?? false);
      });
      const at = list.getBoundingClientRect();
      const numbers = mode === 'old' ? rows.filter((r) => r.classList.contains('gbh-first')).map((r) => r.getBoundingClientRect().left + parseFloat(r.style.getPropertyValue('--gbh-cl'))) : [...document.querySelectorAll('.tidings-card-count')].map((c) => c.getBoundingClientRect().left);
      return {
        list: box({ left: at.left, top: at.top, width: list.clientWidth, height: list.clientHeight }),
        rows: rows.map((r) => [r.querySelector('.yW [email]').textContent, ...box(r.getBoundingClientRect())]),
        numbers: numbers.map((x) => x - at.left),
      };
    },
    [mode, marks],
  );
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
    const pics = { old: [], new: [] };
    const places = {};
    const numbers = {};
    for (const mode of ['old', 'new']) {
      await open(mode, { mails: BOX, cards: CARDS, split, css: OWN + css });
      if (mode === 'old') {
        // Gmail's select-all box, which the stand-in page has not: 20px wide, 24px in from the edge of the list. The
        // headings begin where its square is drawn, and are placed anew when a row changes.
        await page.evaluate(() => {
          const bar = [...document.querySelectorAll('div[role="main"] .G-atb')].find((e) => e.offsetParent);
          bar.style.position = 'relative';
          bar.insertAdjacentHTML('beforeend', '<div role="checkbox" style="position: absolute; left: 24px; top: 0; width: 20px; height: 20px"></div>');
          bar.closest('div[role="main"]').querySelector('tr.zA').append(document.createElement('td'));
        });
        await until(page, () => [...document.querySelectorAll('[data-gbh-vars]')].every((r) => r.getAttribute('data-gbh-vars').startsWith('3px|')));
      }
      for (const [marks, mouse] of LOOKS) {
        await page.mouse.move(2, 2);
        const at = await rowsAs(mode, marks);
        if (mouse !== null) await page.mouse.move(at.rows[mouse][1] + 300, at.rows[mouse][2] + 20);
        await page.waitForTimeout(300);
        const [left, top] = [at.list[0], at.rows[0][2] - 44];
        const last = at.rows.at(-1);
        places[mode] = [at.list[0], at.list[2], ...at.rows.map(([who, x, y, w, h]) => [who, x, y - top, w, h])];
        numbers[mode] = at.numbers;
        pics[mode].push(cutOut(await shot(), Math.round(left), Math.round(top), Math.round(at.list[2]), Math.round(last[2] + last[4] + 24 - top)));
      }
    }
    check(`${what}: every row stands where it stands in the structure in use`, places.new, places.old);
    // (That one puts the number in a heading 8px after the name rounded to a whole px. Ours is exactly 8px after it: up
    // to half a px off, and its letters are smoothed another way. Everything else is the same picture.)
    check(`${what}: the number in each heading, to half a px`, numbers.new.map((x, i) => Math.abs(x - numbers.old[i]) <= 0.51), CARDS.map(() => true));
    const firsts = CARDS.map((_, i) => places.new[2 + CARDS.slice(0, i).reduce((n, [, ns]) => n + ns.length, 0)][2] - 44);
    const but = numbers.new.map((x, i) => [Math.floor(x) - 1, firsts[i], Math.floor(x) + 11, firsts[i] + 44]);
    LOOKS.forEach((_, i) => {
      const differs = apart(pics.old[i], pics.new[i], but);
      if (differs || process.env.PICS) {
        save(`${what} ${i} old`, pics.old[i]);
        save(`${what} ${i} new`, pics.new[i]);
      }
      check(`${what}, marks ${i}: the same picture as in the structure in use`, differs, '');
    });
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
await open('new', { mails: FOUR.flatMap(([name, ns]) => ns.map((n) => mail(n, { unread: false, labels: [name] }))), cards: FOUR, split: true });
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

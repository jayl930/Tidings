// Home, on Gmail's page as it was seen live (e2e/lib/v2.mjs), beside what was approved (e2e/lib/approved.mjs). Everything
// the user sees of Home is read off the page in every frame, from the first one of the tab on (e2e/lib/home.mjs).
// - A tab starts on Home. Until Gmail has said what is on it, its cards stand there in grey (lib/widgets/skeleton.ts):
//   at the first start ever with the names of the sections, after that as they were last time. How they look is
//   compared piece by piece, light and dark. Then the rows come in under them, all in one frame, each where it stays.
//   So it is with an empty inbox too, when there is mail outside it that is on Home.
// - The sections in their order, with their headings and all of their rows, and what the panel counts of them.
// - The keys: a star taken off and e leave the row where it is, without its star or its Inbox chip, d takes it out, z has
//   it back. With one list, and beside an empty pane.
// How the cards look is in e2e/v2-cards.mjs. Opening mail from Home: e2e/v2-home-mail.mjs.
// With SHOW=1 everything that was seen is printed.
// node e2e/v2-home.mjs <extension dir>
import { unlike } from './lib/approved.mjs';
import { bare, DARK, homes } from './lib/home.mjs';
import { check, mail, report, until } from './lib/v2.mjs';

const { b, page, see, press, film, cut, calm, open, isIn } = await homes(process.argv[2]);
const uniq = (list) => [...new Set(list.map((x) => JSON.stringify(x)))].map((x) => JSON.parse(x));
/** One of the scenes below: one that comes to nothing does not keep the others from being looked at. */
async function scene(what, run) {
  try {
    await run();
  } catch (e) {
    check(what, String(e).slice(0, 600), 'it came to its end');
  }
}

// ---- a tab starts ----

/** The grey cards, once they are there: where they stand, and each piece of them, where in them and how it looks. */
async function greyCards() {
  await until(page, () => window.see().grey.length > 0, null, 40_000);
  return page.evaluate(() => {
    const cards = [...document.querySelectorAll('.tidings-band > [aria-hidden]')].map((e) => e.shadowRoot.querySelector('.cards')).find(Boolean);
    return { at: window.at(cards).slice(0, 6), look: window.lookOf(cards), pieces: window.drawn(cards, cards) };
  });
}
const STARTS = [
  ['the first start ever', { first: true }],
  ['the next start', {}],
  ['the next start, dark', { css: DARK }],
  ['the next start, beside an empty pane', { split: true }],
  ['a start with an empty inbox, and one with a star outside it', { first: true, mails: [mail(3, { inbox: false, trash: false, starred: true })] }],
];
for (const [what, how] of STARTS) {
  await scene(what, async () => {
    await open(how);
    // (They are drawn in the colours of the theme that was seen last, and in the layout that was seen last: one list, or a narrow one beside a pane.)
    if (how.css || how.split) {
      await isIn();
      await calm();
      await open(how);
    }
    const grey = await greyCards();
    await isIn();
    await calm();
    const is = { end: await see(), film: await film() };
    for (const [t, s] of process.env.SHOW ? is.film : []) console.log(`     ${what}, ${t} ms: ${JSON.stringify(s)}`);
    const greys = uniq(is.film.map(([, s]) => s.grey).filter((g) => g.length));
    check(`${what}: the grey cards never change`, greys.length, 1);
    check(`${what}: they have the names, the numbers and the rows that were approved, in the same places`, unlike(`${what}: the grey cards`, greys.at(-1)), []);
    check(`${what}: and look so, piece by piece`, unlike(`${what}: their look`, grey), []);
    check(`${what}: the rows that come are the approved ones, and so is all else about Home`, unlike(`${what}: Home`, bare(is.end)), []);
    if (!how.first) {
      check(`${what}: they are the cards that come`, greys.at(-1).map(([name, n, , top]) => [name, n, top]), is.end.heads);
      check(`${what}: the panel has the number of Home from the start`, uniq(is.film.map(([, s]) => s.count).filter((c) => c !== null)), [is.end.count]);
    }
    const rows = uniq(is.film.map(([, s]) => s.rows.map(([n, top]) => [n, top])).filter((r) => r.length));
    check(`${what}: all rows are there in the first frame that has one, each where it stays`, rows, [is.end.rows.map(([n, top]) => [n, top])]);
    check(`${what}: no frame has Home without anything in it`, is.film.filter(([, s]) => s.title === 'Home' && !s.grey.length && !s.rows.length).length, 0);
  });
}

// ---- the keys ----

/** Home as it has to stand: `cards`, each with its rows, [the number of a conversation, what its row says]; a row is `high` px. */
function laid(cards, high) {
  const [heads, rows] = [[], []];
  let top = 162;
  for (const [name, of] of cards) {
    heads.push([name, String(of.length), top]);
    of.forEach(([n, says], i) => rows.push([n, top + 44 + i * high, says]));
    top += 44 + of.length * high + 8 + 16;
  }
  return { heads, rows };
}
const HOME = () => [['Starred', [[22, 'unread star Inbox'], [14, 'star'], [9, 'star Inbox'], [3, 'star']]], ['Important', [[24, 'Inbox'], [18, 'Inbox'], [12, 'unread Inbox'], [6, 'Inbox']]]];
/**
 * What the keys do, one after the other: [what, the keys, the row the cursor is on then, the number of Home in the
 * panel, what becomes of the cards]. A row whose star is taken off stays in its card and is not counted any more, an
 * archived one stays with the cursor on it and only its Inbox chip goes.
 */
const KEYS = [
  ['at the start', '', 22, '8', () => {}],
  ['s takes the star off', 's', 22, '7', ([starred]) => void (starred[1][0][1] = 'unread Inbox')],
  ['e on important mail', 'jjjje', 24, '6', ([, important]) => void (important[1][0][1] = '')],
  ['d on the one after it', 'jd', 12, '5', ([, important]) => void important[1].splice(1, 1)],
  ['z', 'z', 18, '6', ([, important]) => void important[1].splice(1, 0, [18, 'Inbox'])],
  ['e on mail that was archived long ago', 'kkkke', 14, '6', () => {}],
  ['s puts the star on again', 'ks', 22, '7', ([starred]) => void (starred[1][0][1] = 'unread star Inbox')],
];
for (const split of [false, true]) {
  const how = split ? 'beside an empty pane' : 'one list';
  await scene(`the keys, ${how}`, async () => {
    await open({ split });
    await isIn();
    const cards = HOME();
    for (const [what, keys, cursor, count, change] of KEYS) {
      for (const key of keys.slice(0, -1)) await press(key);
      await calm();
      await cut();
      if (keys) await press(keys.at(-1));
      await calm();
      change(cards);
      const { heads, rows } = laid(cards, split ? 80 : 40);
      check(`${how}, ${what}`, await see(), { grey: [], heads, rows: rows.map(([n, top, says]) => [n, top, n === cursor ? `${says} cursor`.trim() : says]), count, title: 'Home', email: null });
      if (/[se]$/.test(keys)) check(`${how}, ${what}: the row and the number of Home change in the same frame, and nothing moves`, (await film()).length <= 2, true);
    }
  });
}

report(b.errs);
await b.close();

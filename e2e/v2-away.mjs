// Mail that stands in none of Gmail's lists at hand, changed by its id in the new structure (lib/app): Gmail is sent
// somewhere behind our list, to that conversation, and back (lib/engine/away.ts, lib/engine/act/byId.ts). In a real
// browser with the extension loaded and the tab switched to it: real keys, the tab's own address and history, the
// frames that were painted. Gmail's page is the stand-in of the unit tests in a real tab (e2e/lib/v2.mjs).
// - z when Gmail's notice, and its Undo with it, is long gone: the mail is back in our list at once, in Gmail's
//   mailbox a moment later, and stays;
// - our list, the header above it and the panel stand still meanwhile, in every frame the browser painted, and
//   nothing of the email Gmail has open behind them shows in any;
// - the address is the inbox's again, the way back is no longer for it, and the browser's Back leads to the screen the user
//   was on before, at the first press, and not to what was done behind. (Steps AHEAD of the tab there can be: the click on
//   "Inbox" at the start is one of Gmail's own, on top of ours, and Gmail goes back over it. They go as the user goes on to
//   anything, and are in nobody's way: so it is the step the tab is on that counts, not the length of its history.) So it is where the user clicks Gmail's own "Inbox" while Home's search is
//   made at the tab's start, and where they click another view then: Back is the inbox, not the list of that search;
// - e, e, z, z: the second z has no Undo of Gmail's either, and both conversations are back and stay;
// - unread mail that is brought back like this is unread in our list in every frame, and in Gmail in the end, though
//   Gmail had it open;
// - an email opened in the middle of it comes up at once, the one that was brought back too, and that one is in Gmail's
//   inbox once the reading is over at the latest;
// - what is typed in Gmail's search box meanwhile goes there, letter for letter;
// - s on a mail of the second page and Enter on the next one right behind it: Gmail, on its way to the first, has it up all
//   the same and stays there (live round 22). No painted frame shows it, nor a list of Gmail's, and the next one comes up;
// - an inbox with nothing in it is Gmail's own list, with nothing of ours in front of it: what Gmail opens for us
//   does not show there either.
import { begun, boxes, check, ELSEWHERE, fakeGmail, forget, GMAIL, idOf, launch, mail, report, resting, sight, stageIs, stages, switchTab, toInbox, until } from './lib/v2.mjs';
import { eyes } from './lib/eyes.mjs';
import { linesIn, record } from './lib/frames.mjs';

const ext = process.argv[2];
const b = await launch(ext);
const page = await b.ctx.newPage();
// (Those with an even number are unread.)
const MAILS = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(n, n % 2 ? { unread: false } : {}));
const ALL = MAILS.map((m) => m.id);
const but = (...ns) => ALL.filter((id) => !ns.map(idOf).includes(id));

/** A tab on Gmail's page, switched to the new structure, the whole inbox in our list, and what the tab asks of Gmail at its start over: until then nothing is told Gmail. Which step of its history the tab was on before that. */
async function open(setup = {}, css) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, ...setup }, css));
  await page.goto(GMAIL + '#inbox');
  const first = await steps();
  // (That is a click on Gmail's own "Inbox", most of the time in the middle of Home's search: the step Gmail makes of it is gone back over, and the whole inbox is one of ours.)
  await toInbox(page);
  await begun(page);
  await page.evaluate(() => {
    // Every address Gmail was at from here on, and how our list stood in each frame.
    window.__went = [];
    window.addEventListener('hashchange', () => window.__went.push(location.hash.slice(1)));
    window.__looks = [];
    window.__there = [];
    // A mark in the corner of the window: red while Gmail is behind our list, green while its own column is on show.
    // It has another shade in every frame, so that the browser paints each of them. (A rule of a style sheet, no
    // element: nobody hears of it.)
    const mark = new CSSStyleSheet();
    document.adoptedStyleSheets.push(mark);
    let n = 0;
    const look = () => {
      const away = location.hash.startsWith('#all');
      const stage = document.documentElement.getAttribute('data-tidings-stage');
      const open = document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id');
      if (away && open && window.__there.at(-1) !== open) window.__there.push(open);
      n = (n + 1) % 50;
      mark.replaceSync(`html::before { content: ""; position: fixed; right: 0; bottom: 20px; width: 8px; height: 8px; z-index: 2147483647; pointer-events: none; background: rgb(${away ? 200 : 50}, ${stage === 'native' ? 200 : 50}, ${n}); }`);
      const rows = [...document.querySelectorAll('#tidings-list [data-tidings-row]')];
      window.__looks.push({ away, rows: rows.map((r) => [r.getAttribute('data-tidings-row'), r.classList.contains('zE')]) });
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  return first;
}
const press = (key) => page.keyboard.press(key);
/** Where Gmail was sent since the last call. */
const went = () => page.evaluate(() => window.__went.splice(0));
/** The conversations Gmail had open behind our list since the last call. */
const there = () => page.evaluate(() => window.__there.splice(0));
/** The conversations Gmail's mailbox has out of the inbox. */
const archivedAre = (...ns) => until(page, (want) => JSON.stringify([...window.gmail.box.values()].filter((f) => !f.inbox).map((f) => f.id).sort()) === want, JSON.stringify(ns.map(idOf).sort()));
/** What was changed in Gmail since the `from`th change, one by one. */
const did = (from = 0) => page.evaluate((n) => window.gmail.did.slice(n).map((d) => `${d.op.type}${d.op.type === 'read' ? (d.op.on ? ' on' : ' off') : ''} ${d.ids.map((id) => Number(id.slice(9)) - 1000).join(' ')}`), from);
/** Gmail is behind our list, at the conversation or on its way to it. */
const away = () => until(page, () => location.hash.startsWith('#all/'));
/** Gmail is back where it is to be, and nothing more comes of what was asked of it. (All of the mail is on one page here: that is the inbox's own list, as the checks say.) */
async function home() {
  await resting(page);
  await page.waitForTimeout(2500);
  await resting(page);
}
/** Gmail's notice is up, or gone. */
const notice = (up) => until(page, (want) => !!document.querySelector('.b8.UC.bAp') === want, up);
/** Gmail's notice of the archive is up, and the user closes it with its own button: that is as good as waiting until it goes. */
async function dismiss() {
  await until(page, () => document.querySelector('.b8.UC.bAp .bAq')?.textContent === 'Conversation archived.');
  await page.click('.b8.UC.bAp .bBe');
  await notice(false);
}
/** The step of its history the tab is on: so far it is to go back all the way. */
const steps = () => page.evaluate(() => navigation.currentEntry.index);
/** The browser's own Back, as its button has it. (By the page's code, history.back(), it would be Gmail that goes back, and no press of the user's.) */
const back = () => page.goBack({ waitUntil: 'commit' });
/** The name over our list. */
const title = () => page.evaluate(() => document.querySelector('#tidings-list > .tidings-head')?.shadowRoot?.querySelector('h1')?.textContent ?? null);
/** The mark in a picture of the window: Gmail was behind our list then; its own column was on show. */
const marked = (png) => {
  const i = (Math.round((800 - 24) * (png.width / 1280)) * png.width + png.width - 4) * png.channels;
  return { red: png.data[i] === 200, green: png.data[i + 1] === 200 };
};
const red = (png) => marked(png).red;

/** Gmail's notice of what it did lies over the page, as after any change: it is kept out of the pictures. */
const NO_NOTICE = 'div.b8 { opacity: 0 !important; }';

// ---- z long after ----
const first = await open({}, NO_NOTICE);
await press('j');
await press('e');
await archivedAre(7);
await notice(true);
await notice(false);
// (By itself, some ten seconds later.)
await forget(page);
const at = await boxes(page);
const film = await record(page);
await film.now();
const before = film.cut().at(-1);
await went();
await press('z');
let s = await sight(page);
check('z long after the archive: the mail is back in our list at once, the cursor on it', [s.rows, s.cursor], [ALL, [idOf(7)]]);
await away();
await archivedAre();
await resting(page);
await page.waitForTimeout(600);
await film.now();
const frames = film.cut();
await film.stop();
check("Gmail was at that conversation behind our list, brought it back there, and is on the inbox's list again", [await there(), await did(), (await sight(page)).address], [[idOf(7)], ['archive 7', 'inbox 7'], 'inbox']);

/** Two pictures of the window are the same in a part of it. (The browser may draw the edge of a rounded corner a shade off the next time: that is no change.) */
function same(p, q, [left, top, width, height]) {
  const k = p.width / 1280;
  const [x0, x1] = [Math.ceil(left * k) * p.channels, Math.floor((left + width) * k) * p.channels];
  for (let y = Math.ceil(top * k); y < Math.floor((top + height) * k); y++) {
    const line = y * p.width * p.channels;
    if (!p.data.compare(q.data, line + x0, line + x1, line + x0, line + x1)) continue;
    for (let i = line + x0; i < line + x1; i++) if (Math.abs(p.data[i] - q.data[i]) > 8) return false;
  }
  return true;
}
const last = frames.at(-1);
// The header and the panel are as they were before the key or as they are after it, and change once. (The panel counts the mail.)
const how = (png, part) => (same(png, last, part) ? 1 : same(png, before, part) ? 0 : 2);
const turns = (part) => frames.map((f) => how(f, part)).filter((n, i, a) => n !== a[i - 1]).join(' ');
check('the frames painted while Gmail was there are among the pictures', frames.filter(red).length > 5, true);
check('the header above our list stands still in every painted frame, and the panel but for its count', [['1', '0 1'].includes(turns(at.head)), ['1', '0 1'].includes(turns(at.panel))], [true, true]);
// Our list: from where the row has come back to its place on, nothing in it changes again.
const still = frames.findIndex((f) => same(f, last, at.host));
check('our list, once the row is back in its place: no painted frame shows anything else, with Gmail there or on its way back', [frames.slice(still).filter((f) => !same(f, last, at.host)).length, frames.slice(still).filter(red).length > 3], [0, true]);

await home();
s = await sight(page);
check('z long after: the mail stays, in our list and in the inbox of Gmail', [s.rows, s.cursor, s.stage, await did()], [ALL, [idOf(7)], 'list', ['archive 7', 'inbox 7']]);
check('nothing else came on show meanwhile', await stages(page), ['list']);
check("the address is the inbox's, and the way back one step long: from the inbox the user clicked to what was on show before", [s.address, await steps(), await title()], ['inbox', first + 1, 'Inbox']);
await went();
await back();
await page.waitForTimeout(1000);
s = await sight(page);
// (Home has no mail here: none is important or starred.)
check("the browser's Back leads there at the first press", [await title(), await steps(), s.stage, s.rows], ['Home', first, 'list', []]);
check('and not to what was done behind', [s.address, (await went()).filter((a) => a !== 'inbox'), await page.evaluate(() => window.gmail.opened)], ['inbox', [], null]);
await page.goForward({ waitUntil: 'commit' });
await page.waitForTimeout(1000);
check('Forward leads to the inbox again', [await title(), await steps(), (await sight(page)).rows], ['Inbox', first + 1, ALL]);

// ---- e, e, z, z ----
await open();
// (An email is read first, and its step is gone with it.)
await press('Enter');
await stageIs(page, 'read');
await press('u');
await home();
await press('Shift+U');
await until(page, (id) => window.gmail.box.get(id).unread, idOf(8));
await home();
const once = await steps();
const from = (await did()).length;
await press('e');
await page.waitForTimeout(150);
await press('e');
await archivedAre(8, 7);
await until(page, () => document.querySelector('.b8.UC.bAp #link_undo'));
await page.waitForTimeout(2000);
await forget(page);
await there();
await press('z');
await press('z');
s = await sight(page);
check('e, e, z, z: both are back in our list at once, the cursor on the first of them', [s.rows, s.cursor], [ALL, [idOf(8)]]);
await page.evaluate(() => void (window.__looks = []));
await archivedAre();
await until(page, (id) => window.gmail.box.get(id).unread, idOf(8));
await home();
s = await sight(page);
check("e, e, z, z: the second by Gmail's Undo, the first by its id, and both stay", [(await did(from)).filter((d) => !d.startsWith('read')), s.rows, s.stage, await stages(page)], [['archive 8', 'archive 7', 'inbox 7', 'inbox 8'], ALL, 'list', ['list']]);
check('Gmail had the first alone open for it', await there(), [idOf(8)]);
check('the address and the way back are as before', [s.address, await steps()], ['inbox', once]);
/** In how many of the frames since the list was emptied a row did not show as unread, or was not there; and whether Gmail was behind our list in some of them. */
const read = (n) => page.evaluate((id) => [window.__looks.filter((l) => !l.rows.some(([row, unread]) => row === id && unread)).length, window.__looks.some((l) => l.away)], idOf(n));
check('the unread one is unread in our list in every frame, and unread in Gmail in the end', [await read(8), await page.evaluate((id) => [window.gmail.box.get(id).unread, window.gmail.box.get(id).inbox], idOf(8))], [[0, true], [true, true]]);

// ---- an email opened in the middle of it ----
for (const [what, keys, n] of [['another email', ['j', 'Enter'], 7], ['the very email that was brought back', ['Enter'], 8]]) {
  await press('e');
  await archivedAre(8);
  await dismiss();
  await press('z');
  await away();
  await forget(page);
  for (const key of keys) await press(key);
  await until(page, (id) => window.gmail.opened === id && location.hash.startsWith('#inbox/'), idOf(n));
  await stageIs(page, 'read');
  // (The one that was brought back is put back as it is read. For another email Gmail leaves it at once, and brings it back after the reading.)
  if (n === 8) await archivedAre();
  await page.waitForTimeout(1500);
  s = await sight(page);
  check(`${what}, opened while Gmail is behind our list: it comes up and stays, and nothing else shows before it, with a step of its own`, [s.stage, s.email, await stages(page), await steps()], ['read', idOf(n), ['list', 'read'], once + 1]);
  await press('u');
  await archivedAre();
  await home();
  s = await sight(page);
  check(`${what}: closed again, our list has everything, and so has Gmail`, [s.stage, s.rows, s.address, await page.evaluate(() => [...window.gmail.box.values()].filter((f) => !f.inbox).length)], ['list', ALL, 'inbox', 0]);
  await page.evaluate(() => document.querySelector('#tidings-list .tf')?.scrollTo(0, 0));
  while ((await sight(page)).cursor[0] !== idOf(8)) await press('k');
}

// ---- typing in Gmail's search box meanwhile ----
await press('e');
await archivedAre(8);
await dismiss();
await press('z');
await page.click('input[name="q"]');
const typed = 'jokes and zebras, every one';
for (const letter of typed) {
  await page.keyboard.type(letter);
  await page.waitForTimeout(60);
}
await archivedAre();
await home();
s = await sight(page);
check("what is typed in Gmail's search box while Gmail is behind our list is there, and the caret still is", await page.evaluate(() => [document.querySelector('input[name="q"]').value, document.activeElement?.getAttribute('name')]), [typed, 'q']);
check('and none of it was a key for our list', [s.rows, s.cursor, s.stage], [ALL, [idOf(8)], 'list']);

// ---- an inbox that is empty in the middle of it ----
await open({ mails: [mail(9, { unread: false }), mail(7)] }, NO_NOTICE);
await press('e');
await archivedAre(9);
await dismiss();
await press('z');
await away();
const bare = await record(page);
await press('e');
await press('e');
await until(page, () => document.documentElement.getAttribute('data-tidings-stage') === 'native');
await archivedAre(7, 9);
await resting(page);
await page.waitForTimeout(600);
await bare.now();
const pictures = bare.cut();
await bare.stop();
const card = await page.evaluate(() => document.querySelector('div.nH.bkK > div.nH').getBoundingClientRect().toJSON());
const [behind, own] = [pictures.filter(red), pictures.filter((f) => marked(f).green)];
check('an empty inbox: with an email open for us behind our list, Gmail has its column on show in no painted frame, and has it from then on', [behind.length > 3, behind.filter((f) => marked(f).green).length, own.length > 3, own.filter((f) => linesIn(f, card, 1280) !== 1).length], [true, 0, true, 0]);
await home();
check("and then Gmail's own words are there, with everything as the keys left it", [linesIn(pictures.at(-1), card, 1280), (await sight(page)).stage, (await did()).slice(0, 2), (await did()).slice(2).sort()], [1, 'native', ['archive 9', 'inbox 9'], ['archive 7', 'archive 9']]);

// ---- another view of Gmail's, clicked while Home's search is made at the tab's start ----
b.serve('<!doctype html><title>Gmail</title>');
await page.goto(ELSEWHERE);
await switchTab(page, '1');
b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 } }));
await page.goto(GMAIL + '#inbox');
await until(page, () => location.hash.startsWith('#search/'));
// (With the mouse going down on Gmail's page, as for any way of the user's there: by itself it would be nobody's.)
await page.evaluate(() => window.gmail.visit('starred'));
await until(page, () => document.documentElement.getAttribute('data-tidings-stage') === 'native');
await page.waitForTimeout(500);
await back();
await until(page, () => location.hash === '#inbox').catch(() => {});
await stageIs(page, 'list').catch(() => {});
s = await sight(page);
check("another view clicked during Home's search: the browser's Back brings our list on the inbox, not the list of that search", [s.address, s.stage], ['inbox', 'list']);

// ---- an email Gmail was sent on from comes up all the same ----
const late = await b.ctx.newPage();
await late.addInitScript(eyes);
for (const [seed, gap] of [[2, 40], [3, 90]]) {
  b.serve('<!doctype html><title>Gmail</title>');
  await late.goto(ELSEWHERE);
  await switchTab(late, '1');
  b.serve(await fakeGmail({ mails: MAILS, split: true, page: 4, seed, quirks: { bySelf: 0, comesLate: 1 } }));
  await late.goto(GMAIL + '#inbox');
  await toInbox(late);
  await begun(late);
  for (let n = 0; n < 4; n++) {
    await late.keyboard.press('j');
    await late.waitForTimeout(200);
  }
  await late.evaluate(() => {
    // What each frame shows of Gmail's column, and what Gmail has up in it.
    window.__had = [];
    const add = (what) => window.__had.at(-1) !== what && window.__had.push(what);
    const look = () => {
      const stage = document.documentElement.getAttribute('data-tidings-stage');
      const up = document.querySelector('div.nH.bkK div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') ?? null;
      const still = document.getElementById('tidings-email-still');
      if (up && !still) add(`${/^read|native/.test(stage) ? 'shows' : 'has'} ${Number(up.slice(9)) - 1000}`);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  const asked = await late.evaluate(() => window.__eyes.now().cursor);
  await late.keyboard.press('s');
  await until(late, () => location.hash.startsWith('#all/'));
  await late.waitForTimeout(gap);
  await late.keyboard.press('j');
  await late.keyboard.press('Enter');
  await until(late, () => document.documentElement.getAttribute('data-tidings-stage') === 'read-split', null, 5000).catch(() => {});
  await late.waitForTimeout(3500);
  await until(late, (id) => window.gmail.box.get(id).starred && location.hash.startsWith('#inbox/') && !document.getElementById('tidings-email-still'), idOf(4), 15_000).catch(() => {});
  const is = await late.evaluate(() => ({ had: window.__had, faults: window.__eyes.log.faults.map((f) => f.what), now: window.__eyes.now() }));
  check(`s on a mail of the second page, Enter on the next one while Gmail is on its way there (seed ${seed}): only that next one shows`, [asked, is.had.includes('has 4'), is.had.filter((x) => x.startsWith('shows') && x !== 'shows 3'), is.faults], [idOf(4), true, [], []]);
  check(`it stays, beside our list, and the star is on (seed ${seed})`, [is.now.stage, is.now.email, await late.evaluate((id) => window.gmail.box.get(id).starred, idOf(4))], ['read-split', idOf(3), true]);
}
await late.close();

report(b.errs);
await b.close();

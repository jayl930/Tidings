// Changing mail in the new structure (lib/app), in a real browser with the extension loaded and the tab
// switched to it: real keys on our own list and on an email, Gmail's own buttons pressed for them by the
// engine, on the stand-in of the unit tests in a real tab (e2e/lib/v2.mjs).
// - e archives the cursor's row: it leaves our list at once, the cursor is on the row below, Gmail's mailbox
//   has it archived a moment later, and Gmail never hears the key;
// - z takes it back with Gmail's own Undo: the row is back where it was, the cursor on it, also when z comes
//   right after e, before Gmail has its notice up;
// - e twice within a moment and then z: Gmail is told the second only when its notice for the first is up, so
//   its Undo is for the second: that row is back and stays, the first stays archived;
// - Shift+I and Shift+U mark the cursor's row as read and unread;
// - a key held down changes one conversation, not row after row;
// - a row ticked with the mouse is what the key acts on;
// - x ticks the cursor's row, and e then archives both ticked rows at once: Gmail has one notice for them, and
//   z brings both back, with no tick left on our rows or on Gmail's own;
// - with an email up alone, e archives it and our list is back at once, the cursor on the row below, and
//   z brings the mail back to the list without opening it again;
// - with Gmail in its split layout, e archives the email being read and the next one comes up beside our
//   list: meanwhile our list keeps its width and its narrow rows and the panel stays folded, in every frame
//   the browser painted;
// - Shift+U on the email being read closes it and marks it unread;
// - d and # delete what e would archive, in our list, with an email up alone and with one beside our list, never
//   reach Gmail, and z brings the mail back. The motion is that of an archive: the same rows, the same steps at the
//   same times, every row between its places in every painted frame, and the same picture at the end;
// - s puts a star on and takes it off, shown on our row at once, and so does a click on the star; where Gmail has
//   several kinds of star it comes off by Gmail's own key, which the engine presses in the tab;
// - s on the email being read, and j right behind it: Gmail has the star before the next email comes up, whether or
//   not its own keys are on, and the inbox is not read for it (how long it took from the s is printed);
// - the row under the mouse shows its buttons, also the one that comes up under it: a second click in the same place
//   archives the next conversation. None of them, nor the star, opens an email, and Snooze is not shown.
import { boxes, check, clock, ELSEWHERE, fakeGmail, forget, GMAIL, idOf, launch, listen, mail, report, sight, stageIs, stages, switchTab, times, toInbox, told, until } from './lib/v2.mjs';
import { record } from './lib/frames.mjs';

const ext = process.argv[2];
const b = await launch(ext);
const page = await b.ctx.newPage();
const MAILS = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(n, n % 2 ? { unread: false } : {}));
const ALL = MAILS.map((m) => m.id);
const but = (...ns) => ALL.filter((id) => !ns.map(idOf).includes(id));

/** A tab on Gmail's page with these settings, switched to the new structure, our list up. `css`: more rules for Gmail's page. */
async function open(setup, css) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, ...setup }, css));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await page.evaluate(() => {
    // The keys Gmail gets to hear, and every way the panel of bundles stood.
    window.__heard = [];
    document.addEventListener('keydown', (e) => window.__heard.push(e.key));
    window.__panels = [document.documentElement.getAttribute('data-tidings-panel')];
    new MutationObserver(() => {
      const now = document.documentElement.getAttribute('data-tidings-panel');
      if (window.__panels.at(-1) !== now) window.__panels.push(now);
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-tidings-panel'] });
  });
}
// (Shift going down by itself is no key of anyone's: it is left out.)
const heard = () => page.evaluate(() => window.__heard.splice(0).filter((k) => k !== 'Shift'));
const press = (key) => page.keyboard.press(key);
/** The conversations Gmail's mailbox no longer has in the inbox, and the unread ones, as Gmail's page itself has them. */
const box = () =>
  page.evaluate(() => {
    const all = [...window.gmail.box.values()];
    return { archived: all.filter((f) => !f.inbox).map((f) => f.id).sort(), unread: all.filter((f) => f.unread).map((f) => f.id).sort() };
  });
/** Gmail's mailbox has exactly these out of the inbox. */
const archivedAre = (...ns) => until(page, (want) => JSON.stringify([...window.gmail.box.values()].filter((f) => !f.inbox).map((f) => f.id).sort()) === want, JSON.stringify(ns.map(idOf).sort()));
/** Everything asked of Gmail has been answered: its notice for the last change is up, or the change needed none. */
const settled = () => page.waitForTimeout(2500);
const emailIs = (id) => until(page, (want) => window.gmail.opened === want && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === want, id);
const noEmail = () => until(page, () => window.gmail.opened === null);

// ---- our list, Gmail's usual layout ----
await open({});
await press('j');
await press('e');
let s = await sight(page);
check('e: the row leaves our list at once, the cursor on the row below', [s.rows, s.cursor], [but(7), [idOf(6)]]);
await archivedAre(7);
check('e: Gmail never heard the key', await heard(), []);
await settled();
s = await sight(page);
check('e: our list stays so once Gmail has done it', [s.rows, s.cursor, s.stage], [but(7), [idOf(6)], 'list']);

await press('z');
s = await sight(page);
check('z: the row is back where it was, the cursor on it', [s.rows, s.cursor], [ALL, [idOf(7)]]);
await archivedAre();
await settled();
check("z: it was Gmail's own Undo, and our list stays so", [await page.evaluate(() => document.querySelector('.b8.UC .vh')?.textContent), (await sight(page)).rows], ['Action undone.', ALL]);

// z right after e, before Gmail has its notice up: its Undo is waited for, and pressed once.
await page.evaluate(() => void (window.__did = window.gmail.did.length));
await press('e');
await press('z');
s = await sight(page);
check('z right after e: the row is back at once, the cursor on it', [s.rows, s.cursor], [ALL, [idOf(7)]]);
await until(page, () => window.gmail.did.length === window.__did + 2);
await settled();
check('z right after e: Gmail archived it and took that back, once each, and our list stays so', [await page.evaluate(() => window.gmail.did.slice(window.__did).map((d) => d.op.type)), (await box()).archived, (await sight(page)).rows], [['archive', 'inbox'], [], ALL]);

// Mail 7 is read, mail 8 is not.
await press('Shift+U');
s = await sight(page);
check('Shift+U: the row shows as unread at once', s.unread.includes(idOf(7)), true);
await until(page, (id) => window.gmail.box.get(id).unread, idOf(7));
await settled();
await press('Shift+I');
check('Shift+I: the row shows as read at once', (await sight(page)).unread.includes(idOf(7)), false);
await until(page, (id) => !window.gmail.box.get(id).unread, idOf(7));
await press('Shift+J');
check('a letter with Shift does not move the cursor, and Gmail heard none of these', [(await sight(page)).cursor, await heard()], [[idOf(7)], []]);
await settled();

// Held down: the key goes down again and again before it goes up.
await page.keyboard.down('e');
await page.keyboard.down('e');
await page.keyboard.down('e');
await page.keyboard.up('e');
s = await sight(page);
check('a key held down archives one conversation', [s.rows, s.cursor], [but(7), [idOf(6)]]);
await archivedAre(7);
await settled();

// A tick with the mouse: the key acts on that row, not on the cursor's. (The stand-in's tick box takes no room
// on the page: the click is handed to it.)
await page.dispatchEvent(`#tidings-list [data-tidings-row="${idOf(3)}"] .oZ-jc`, 'click');
await press('e');
s = await sight(page);
check('e acts on the ticked row', [s.rows, s.cursor], [but(7, 3), [idOf(6)]]);
await archivedAre(3, 7);
await settled();

// x on two rows: they are changed together.
const ticks = () => page.evaluate(() => [[...document.querySelectorAll('#tidings-list [data-tidings-row].x7')].map((r) => r.getAttribute('data-tidings-row')), window.gmail.ticks()]);
await press('x');
await press('j');
await press('x');
check('x, j, x: both rows are ticked in our list, and none in Gmail\'s own', await ticks(), [[idOf(6), idOf(5)], []]);
await page.evaluate(() => void (window.__did = window.gmail.did.length));
await press('e');
s = await sight(page);
check('e on two ticked rows: both leave our list at once, the cursor on the row below', [s.rows, s.cursor], [but(7, 3, 6, 5), [idOf(4)]]);
await archivedAre(3, 5, 6, 7);
await settled();
check('e on two ticked rows: Gmail made one change of it, with one notice', [await page.evaluate(() => window.gmail.did.slice(window.__did).map((d) => d.ids)), await page.evaluate(() => document.querySelector('.b8.UC.bAp .bAq')?.textContent)], [[[idOf(6), idOf(5)]], '2 conversations archived.']);
await press('z');
s = await sight(page);
check('z after it: both rows are back at once, the cursor on the first of them', [s.rows, s.cursor], [but(7, 3), [idOf(6)]]);
await archivedAre(3, 7);
await settled();
check('z after it: our list stays so, no row is left ticked anywhere, and Gmail never heard a key', [(await sight(page)).rows, await ticks(), await heard()], [but(7, 3), [[], []], []]);

// ---- an email up alone ----
await press('Enter');
await emailIs(idOf(6));
await stageIs(page, 'read');
await forget(page);
await press('e');
s = await sight(page);
check('email up alone, e: our list is back at once, the cursor on the row below', [s.stage, s.rows, s.cursor], ['list', but(7, 3, 6), [idOf(5)]]);
await archivedAre(3, 6, 7);
await noEmail();
await settled();
check('email up alone, e: nothing else came on show, and Gmail never heard the key', [await stages(page), await heard()], [['read', 'list'], []]);
await press('z');
s = await sight(page);
check('z after it: the mail is back in the list, the cursor on it, and it is not opened again', [s.stage, s.rows, s.cursor], ['list', but(7, 3), [idOf(6)]]);
await archivedAre(3, 7);
await settled();
check('z after it: no email is up', [(await sight(page)).stage, await page.evaluate(() => window.gmail.opened)], ['list', null]);

// ---- e twice within a moment, then z ----
await open({});
// (The first read of the inbox comes to its end first: until then nothing is told Gmail, and z would only take the second e out of the queue.)
await settled();
await press('e');
await page.waitForTimeout(150);
await press('e');
s = await sight(page);
check('e twice: both rows leave our list at once, the cursor on the row below', [s.rows, s.cursor], [but(8, 7), [idOf(6)]]);
await press('z');
s = await sight(page);
check('e twice, z: the second row is back at once, the cursor on it', [s.rows, s.cursor], [but(8), [idOf(7)]]);
await until(page, () => window.gmail.did.length === 3);
await settled();
s = await sight(page);
check(
  'e twice, z: Gmail archived both and took back the second alone: its row stays, and the first stays archived',
  [await page.evaluate(() => window.gmail.did.map((d) => [d.op.type, ...d.ids])), (await box()).archived, s.rows, s.cursor],
  [[['archive', idOf(8)], ['archive', idOf(7)], ['inbox', idOf(7)]], [idOf(8)], but(8), [idOf(7)]],
);
check('e twice, z: Gmail never heard the keys', await heard(), []);

// ---- Gmail's split layout: our list beside the email ----
await open({ split: true });
await press('Enter');
await emailIs(idOf(8));
await stageIs(page, 'read-split');
const beside = await boxes(page);
await forget(page);
await page.evaluate(() => void (window.__panels = window.__panels.slice(-1)));
// Every frame the browser paints from here: where our list ends is where the line between it and the email stands.
const film = await record(page);
await page.waitForTimeout(200);
film.cut();
await press('e');
s = await sight(page);
check('split, e: the row leaves at once, and the next email is the one being read', [s.rows, s.cursor], [but(8), [idOf(7)]]);
// Gmail leaves its reader by itself, and the next email takes a moment: an empty pane stands beside our list.
await stageIs(page, 'list-split');
const between = await boxes(page);
check('split, between the two emails: our list is as wide as beside an email, its rows as high', [between.host, between.firstRow?.[3]], [beside.host, beside.firstRow?.[3]]);
await emailIs(idOf(7));
await stageIs(page, 'read-split');
await page.waitForTimeout(300);
const frames = film.cut();
await film.stop();
check('split, e: the next email came up beside our list, with an empty pane in between and never the whole width', await stages(page), ['read-split', 'list-split', 'read-split']);
check('split, e: the panel stayed folded all the while', await page.evaluate(() => window.__panels), ['rail']);
await archivedAre(8);
check('split, e: Gmail never heard the key', await heard(), []);
// In every frame the line between our list and what stands beside it is where it was: the divider's 1px line,
// from top to bottom. A list given the whole width for a frame has rows there, and white between their words.
const [left, top, width, height] = beside.divide;
const lineIn = (png) => {
  const k = png.width / 1280;
  for (let n = 1; n < 24; n++) {
    const y = Math.round((top + (height * n) / 24) * k);
    let dark = 255;
    for (let x = Math.floor(left * k); x < Math.ceil((left + width) * k); x++) {
      const i = (y * png.width + x) * png.channels;
      dark = Math.min(dark, (png.data[i] + png.data[i + 1] + png.data[i + 2]) / 3);
    }
    // (The card is white, the line a light grey.)
    if (dark > 245) return false;
  }
  return true;
};
check(`split, e: the line between our list and the pane is in every painted frame`, [frames.length > 3, frames.filter((f) => !lineIn(f)).length], [true, 0]);

await settled();
await press('Shift+U');
s = await sight(page);
check('split, Shift+U on the email being read: it closes, our list has the whole width, and its row is unread', [s.stage, s.panel, s.unread.includes(idOf(7)), s.cursor], ['list', 'wide', true, [idOf(7)]]);
await until(page, (id) => window.gmail.box.get(id).unread, idOf(7));
await noEmail();
await settled();
check('split, Shift+U: it stays closed, and Gmail never heard the key', [(await sight(page)).stage, await heard()], ['list', []]);

// ---- d and #: delete ----
/** The conversations in Gmail's Trash, and what its notice says. */
const trash = () => page.evaluate(() => [[...window.gmail.box.values()].filter((f) => f.trash).map((f) => f.id).sort(), document.querySelector('.b8.UC.bAp .bAq')?.textContent ?? null]);
/** Gmail's notice says so, which is its answer to a change. */
const says = (words) => until(page, (w) => document.querySelector('.b8.UC.bAp .bAq')?.textContent === w, words);
/** The first read of the inbox is over: until then nothing is told Gmail. */
async function wasRead() {
  await until(page, () => window.gmail.presses > 0 && !window.gmail.refreshing);
  await page.waitForTimeout(300);
}
/** Time enough for anything more to come of what was done. (Gmail has no notice for a star.) */
const calm = () => page.waitForTimeout(800);
await open({});
await wasRead();
await press('j');
await press('d');
s = await sight(page);
check('d: the row leaves our list at once, the cursor on the row below', [s.rows, s.cursor], [but(7), [idOf(6)]]);
await says('Conversation moved to Trash.');
check('d: Gmail has it in its Trash, and never heard the key', [await trash(), await heard()], [[[idOf(7)], 'Conversation moved to Trash.'], []]);
await press('z');
s = await sight(page);
check('d, z: the row is back where it was, the cursor on it', [s.rows, s.cursor], [ALL, [idOf(7)]]);
await says('Action undone.');
await calm();
check("d, z: it was Gmail's own Undo", [await trash(), (await sight(page)).rows], [[[], 'Action undone.'], ALL]);
await press('x');
await press('j');
await press('x');
await press('Shift+Digit3');
s = await sight(page);
check('# on two ticked rows: both leave our list at once', [s.rows, s.cursor], [but(7, 6), [idOf(5)]]);
await says('2 conversations moved to Trash.');
check('# on two ticked rows: Gmail deleted both in one go, and never heard the key', [await trash(), await heard()], [[[idOf(6), idOf(7)], '2 conversations moved to Trash.'], []]);
await press('z');
await says('Action undone.');
await calm();
check('#, z: both are back, and no row is left ticked anywhere', [(await sight(page)).rows, await ticks()], [ALL, [[], []]]);

for (const key of ['d', 'Shift+Digit3']) {
  await press('Enter');
  await emailIs(idOf(7));
  await stageIs(page, 'read');
  await press(key);
  s = await sight(page);
  check(`email up alone, ${key}: our list is back at once, the cursor on the row below`, [s.stage, s.rows, s.cursor], ['list', but(7), [idOf(6)]]);
  await noEmail();
  await says('Conversation moved to Trash.');
  check(`email up alone, ${key}: the email is in Gmail's Trash, and Gmail never heard the key`, [(await trash())[0], await heard()], [[idOf(7)], []]);
  await press('z');
  await says('Action undone.');
}
await open({ split: true });
await press('Enter');
await emailIs(idOf(8));
await stageIs(page, 'read-split');
await press('d');
s = await sight(page);
check('split, d: the row leaves at once, and the next email is the one being read', [s.rows, s.cursor], [but(8), [idOf(7)]]);
await emailIs(idOf(7));
await stageIs(page, 'read-split');
await calm();
check('split, d: Gmail never heard the key', [await heard(), (await trash())[0]], [[], [idOf(8)]]);

// The motion of a delete, held against that of an archive. Each row carries a patch in a colour of its own, so that a
// painted frame tells which row shows where (as in e2e/v2-motion.mjs, where the motion itself is looked at closely).
const tint = (n) => [n * 25, 255 - n * 25, 200];
const PATCHES = 'div.b8 { opacity: 0 !important; }' + ALL.map((id, i) => `[data-tidings-row="${id}"] td.yX::after { content: ""; position: absolute; left: 110px; top: 4px; width: 20px; height: 10px; background: rgb(${tint(8 - i)}); }`).join('');
/** Where each row shows in a frame: the top of its patch, px down the page. */
function tops(png, x) {
  const k = png.width / 1280;
  const out = {};
  for (let y = 0; y < png.height; y++) {
    const i = (y * png.width + Math.round(x * k)) * png.channels;
    const n = png.data[i] / 25;
    if (png.data[i + 2] === 200 && Number.isInteger(n) && n > 0 && png.data[i] + png.data[i + 1] === 255) out[n] ??= y / k;
  }
  return out;
}
/** What moves on our list right now: each row by its number, which way, from where to where, when and how. */
const motion = () =>
  page.evaluate(() =>
    document
      .getElementById('tidings-list')
      .getAnimations({ subtree: true })
      .map((a) => {
        const t = a.effect.getTiming();
        const steps = a.effect.getKeyframes().map(({ transform, translate, opacity, offset, easing }) => ({ transform, translate, opacity, offset, easing }));
        return JSON.stringify([a.effect.target.textContent.match(/Subject \d+/)?.[0], steps, t.delay, t.duration, t.easing, t.fill]);
      })
      .sort(),
  );
/** The row of conversation 6 leaves, by a key or a button of it: how it moves, and every frame that was painted. */
async function leaving(how) {
  await open({}, PATCHES + BUTTONS);
  await wasRead();
  for (let i = 0; i < 2; i++) await press('j');
  await page.waitForTimeout(300);
  const x = await page.evaluate(() => document.querySelector('#tidings-list td.yX').getBoundingClientRect().left + 120);
  const rec = await record(page);
  await rec.now();
  const before = tops(rec.cut().at(-1), x);
  await how();
  const moves = await motion();
  await page.waitForTimeout(700);
  await rec.now();
  const painted = rec.cut();
  await rec.stop();
  const frames = painted.map((png) => tops(png, x));
  const after = frames.at(-1);
  // Every other row is at its old place, at its new one, or between them, in every frame.
  const astray = frames.flatMap((f, i) => Object.keys(after).filter((n) => !(f[n] <= Math.max(before[n], after[n]) + 1.1 && f[n] >= Math.min(before[n], after[n]) - 1.1)).map((n) => `frame ${i}: row ${n} at ${f[n]}`));
  const between = frames.filter((f) => Object.keys(after).some((n) => f[n] > Math.min(before[n], after[n]) + 1.1 && f[n] < Math.max(before[n], after[n]) - 1.1)).length;
  return { moves, before, after, astray, between: between > 0 };
}
// (The stand-in's buttons and stars take no room on the page. Here they have a place, as Gmail gives them one: the
// buttons stand where the date is, on the row that has Gmail's class for the mouse being on it.)
const BUTTONS = `
tr.zA td.apU { flex-basis: 28px; } td.apU span { display: inline-block; width: 20px; height: 20px; }
tr.zA td.xW { flex-basis: 120px; text-align: right; } tr.zA.aqw td.xW { display: none; }
tr.zA.aqw ul.bqY { display: flex; justify-content: flex-end; width: 120px; margin: 0; padding: 0; list-style: none; }
li.bqX { width: 20px; height: 20px; margin-left: 10px; background: #bbb; }`;
const button = (n, cls) => page.locator(`#tidings-list [data-tidings-row="${idOf(n)}"] li.${cls}`);
/** The mouse goes over the date of a row, where its buttons then stand, and onto one of them. */
async function hover(n, cls) {
  await page.hover(`#tidings-list [data-tidings-row="${idOf(n)}"] td.a4W`);
  await button(n, cls).hover();
}
const archived6 = await leaving(() => press('e'));
check('an archive moves: rows are on their way in painted frames, and none is astray in any', [archived6.moves.length > 4, archived6.between, archived6.astray], [true, true, []]);
for (const [what, how] of [['d', () => press('d')], ['#', () => press('Shift+Digit3')]]) {
  const deleted6 = await leaving(how);
  check(`${what} moves as e does: the same rows, the same steps, at the same times`, deleted6.moves, archived6.moves);
  check(`${what}: every painted frame has each row between its places, some have them on their way, and it all ends as after e`, [deleted6.astray, deleted6.between, deleted6.before, deleted6.after], [[], true, archived6.before, archived6.after]);
}

// ---- s: stars ----
/** The star of a row of ours, and what Gmail's mailbox has. */
const star = (n) => page.evaluate((id) => [document.querySelector(`#tidings-list [data-tidings-row="${id}"] .T-KT`).className, window.gmail.box.get(id).starred], idOf(n));
const starred = (n, on) => until(page, ([id, want]) => window.gmail.box.get(id).starred === want, [idOf(n), on]);
const [YELLOW, NONE] = ['T-KT T-KT-Jp', 'aXw T-KT'];
await open({}, BUTTONS);
await wasRead();
// (Gmail's own keys turned off, up to the last star: one comes off by a click then.)
await page.evaluate(() => void (window.gmail.keys = false));
await press('j');
await press('s');
check('s: the row shows its star at once', (await star(7))[0], YELLOW);
await starred(7, true);
await calm();
check('s: Gmail has it, gave no notice, and never heard the key', [await star(7), (await trash())[1], await heard()], [[YELLOW, true], null, []]);
await press('z');
check('s, z: the star is off at once', (await star(7))[0], NONE);
await starred(7, false);
await calm();
await page.locator(`#tidings-list [data-tidings-row="${idOf(4)}"] .T-KT`).click();
s = await sight(page);
check('a click on the star of a row: it is on at once, no email opens, and the cursor stays', [(await star(4))[0], s.stage, s.cursor], [YELLOW, 'list', [idOf(7)]]);
await starred(4, true);
await calm();
check('a click on the star of a row: Gmail has it, and no email is up', [await star(4), await page.evaluate(() => window.gmail.opened)], [[YELLOW, true], null]);
// Several kinds of star, and Gmail's own keys turned on: a click would only bring the next kind.
await page.evaluate(() => {
  window.gmail.keys = true;
  window.gmail.kinds = 3;
});
await page.locator(`#tidings-list [data-tidings-row="${idOf(4)}"] .T-KT`).click();
check('a star that is to come off is off at once', (await star(4))[0], NONE);
await starred(4, false);
await calm();
check("it came off by Gmail's own key, which the engine pressed: all of a key and nothing else, and no row is left ticked", [await star(4), await heard(), await ticks()], [[NONE, false], ['s'], [[], []]]);

// On the email being read, and on to the next one at once.
for (const keys of [true, false]) {
  const how = `s, j on an email beside our list, Gmail's own keys ${keys ? 'on' : 'off'}`;
  await open({ split: true }, BUTTONS);
  await wasRead();
  await page.evaluate((on) => void (window.gmail.keys = on), keys);
  await press('Enter');
  await emailIs(idOf(8));
  await stageIs(page, 'read-split');
  await listen(page);
  const reads = await page.evaluate(() => window.gmail.presses);
  const at = await clock(page);
  await press('s');
  await press('j');
  check(`${how}: the row shows its star at once, and the cursor is on the next`, [(await star(8))[0], (await sight(page)).cursor], [YELLOW, [idOf(7)]]);
  await emailIs(idOf(7));
  const up = await clock(page);
  const soon = await told(page);
  check(`${how}: Gmail had the star while that email was still up, before the next one`, soon.map(([kind, , was]) => [kind, was]), [['star', idOf(8)]]);
  times(`${how}, from the s`, at, [...soon, ['the next email', up]]);
  await calm();
  check(`${how}: it stays so, the inbox was not read for it, and Gmail heard no s but the engine's`, [await star(8), await page.evaluate(() => window.gmail.presses), await heard()], [[YELLOW, true], reads, ['s']]);
  check(`${how}: the next email stays up`, [(await sight(page)).stage, await page.evaluate(() => window.gmail.opened)], ['read-split', idOf(7)]);
}

// ---- the buttons of the row under the mouse ----
/** The rows of ours that show their buttons, and those that show their date. */
const showing = () =>
  page.evaluate(() => {
    const rows = [...document.querySelectorAll('#tidings-list [data-tidings-row]')];
    const seen = (sel) => rows.filter((r) => r.querySelector(sel).getBoundingClientRect().width > 0).map((r) => r.getAttribute('data-tidings-row'));
    return { buttons: seen('li.brq'), dates: seen('td.xW'), snooze: seen('li.brv') };
  });
const change = async (what) => {
  const n = await page.evaluate(() => window.gmail.did.length);
  await what();
  return n;
};
const made = (n) => page.evaluate((from) => window.gmail.did.slice(from).map((d) => `${d.op.type}${'on' in d.op ? (d.op.on ? ' on' : ' off') : ''} ${d.ids.map((id) => Number(id.slice(9)) - 1000).join(' ')}`), n);
await open({}, BUTTONS);
await wasRead();
await hover(5, 'brq');
let seen = await showing();
check('the row under the mouse shows its buttons in the place of its date, no other does, and Snooze is not among them', [seen.buttons, seen.dates, seen.snooze], [[idOf(5)], but(5), []]);
// The same spot of the window, clicked twice with the mouse at rest: the next row stands there by then.
const at = await button(5, 'brq').boundingBox();
let from = await change(async () => {
  await page.mouse.down();
  await page.mouse.up();
});
s = await sight(page);
check('its Archive: that row leaves at once, the cursor stays where it was, no email opens', [s.rows, s.cursor, s.stage], [but(5), [idOf(8)], 'list']);
await page.waitForTimeout(400);
check('the row that came up under the mouse shows its buttons, though the mouse did not move', [(await showing()).buttons, await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className, [at.x + 10, at.y + 10])], [[idOf(4)], 'bqX brq']);
await page.mouse.down();
await page.mouse.up();
s = await sight(page);
check('a second click in the same place archives that one', [s.rows, s.cursor, s.stage], [but(5, 4), [idOf(8)], 'list']);
await archivedAre(4, 5);
await calm();
check('both by a change of its own, and no email came up', [await made(from), await page.evaluate(() => window.gmail.opened)], [['archive 5', 'archive 4'], null]);
await page.dispatchEvent(`#tidings-list [data-tidings-row="${idOf(6)}"] .oZ-jc`, 'click');
from = await change(async () => {
  await hover(3, 'bru');
  await button(3, 'bru').click();
});
s = await sight(page);
check('its Delete: that row alone leaves, and a ticked row keeps its tick', [s.rows, (await ticks())[0]], [but(5, 4, 3), [idOf(6)]]);
await says('Conversation moved to Trash.');
await press('z');
await says('Action undone.');
check('its Delete, z: it is back from Trash', [await made(from), (await sight(page)).rows, (await ticks())[0]], [['trash 3', 'inbox 3'], but(5, 4), [idOf(6)]]);
// Mail 2 is unread.
from = await change(async () => {
  await hover(2, 'brr');
  await button(2, 'brr').click();
});
check('its Mark as read: the row shows as read at once, and has the other button by then', [(await sight(page)).unread.includes(idOf(2)), await button(2, 'SHFPQe').getAttribute('data-tooltip'), await button(2, 'brr').count()], [false, 'Mark as unread', 0]);
await until(page, (id) => !window.gmail.box.get(id).unread, idOf(2));
await calm();
await button(2, 'SHFPQe').click();
check('its Mark as unread: the row shows as unread at once, and its buttons are still there under the mouse', [(await sight(page)).unread.includes(idOf(2)), (await showing()).buttons], [true, [idOf(2)]]);
await until(page, (id) => window.gmail.box.get(id).unread, idOf(2));
await calm();
check('both were made in Gmail, no email came up, and no key was heard', [await made(from), await page.evaluate(() => window.gmail.opened), await heard()], [['read on 2', 'read off 2'], null, []]);
await page.mouse.move(2, 2);
await page.waitForTimeout(100);
check('with the mouse off the list no row shows its buttons', (await showing()).buttons, []);

report(b.errs);
await b.close();

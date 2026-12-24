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
// - Shift+U on the email being read closes it and marks it unread.
import { boxes, check, ELSEWHERE, fakeGmail, forget, GMAIL, idOf, launch, mail, report, sight, stageIs, stages, switchTab, until } from './lib/v2.mjs';
import { record } from './lib/frames.mjs';

const ext = process.argv[2];
const b = await launch(ext);
const page = await b.ctx.newPage();
const MAILS = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(n, n % 2 ? { unread: false } : {}));
const ALL = MAILS.map((m) => m.id);
const but = (...ns) => ALL.filter((id) => !ns.map(idOf).includes(id));

/** A tab on Gmail's page with these settings, switched to the new structure, our list up. */
async function open(setup) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, ...setup }));
  await page.goto(GMAIL + '#inbox');
  await stageIs(page, 'list');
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

report(b.errs);
await b.close();

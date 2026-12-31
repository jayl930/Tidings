// Changing mail (lib/app), in a real browser with the extension loaded: real keys on our own list and on an email,
// Gmail's own buttons pressed for them by the engine, on the stand-in of the unit tests in a real tab (e2e/lib/v2.mjs,
// e2e/lib/acting.mjs). Archive, read and unread, ticks, and taking it back; delete, stars and the buttons of a row are
// looked at in e2e/v2-act-more.mjs, Gmail's own menu under More in e2e/v2-act-menu.mjs.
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
import { ALL, archivedAre, b, box, but, calm, emailIs, heard, noEmail, open, page, press, says, ticks } from './lib/acting.mjs';
import { filmed } from './lib/failing.mjs';
import { record } from './lib/frames.mjs';
import { begun, boxes, check, forget, idOf, report, sight, stageIs, stages, until } from './lib/v2.mjs';

/** Gmail's notice for the last change is up, and there was time enough for anything more to come of it. */
const answered = async (words) => {
  await says(words);
  await calm();
};

// ---- our list, Gmail's usual layout ----
await open({});
// (The first read of the inbox begins with Gmail's Refresh, and that takes its notice away, with the Undo in it.)
await begun(page);
await press('j');
await press('e');
let s = await sight(page);
check('e: the row leaves our list at once, the cursor on the row below', [s.rows, s.cursor], [but(7), [idOf(6)]]);
await archivedAre(7);
check('e: Gmail never heard the key', await heard(), []);
await answered('Conversation archived.');
s = await sight(page);
check('e: our list stays so once Gmail has done it', [s.rows, s.cursor, s.stage], [but(7), [idOf(6)], 'list']);

await press('z');
s = await sight(page);
check('z: the row is back where it was, the cursor on it', [s.rows, s.cursor], [ALL, [idOf(7)]]);
await archivedAre();
await answered('Action undone.');
check("z: it was Gmail's own Undo, and our list stays so", [await page.evaluate(() => document.querySelector('.b8.UC .vh')?.textContent), (await sight(page)).rows], ['Action undone.', ALL]);

// z right after e, before Gmail has its notice up: its Undo is waited for, and pressed once.
await page.evaluate(() => void (window.__did = window.gmail.did.length));
await press('e');
await press('z');
s = await sight(page);
check('z right after e: the row is back at once, the cursor on it', [s.rows, s.cursor], [ALL, [idOf(7)]]);
await until(page, () => window.gmail.did.length === window.__did + 2);
await answered('Action undone.');
check('z right after e: Gmail archived it and took that back, once each, and our list stays so', [await page.evaluate(() => window.gmail.did.slice(window.__did).map((d) => d.op.type)), (await box()).archived, (await sight(page)).rows], [['archive', 'inbox'], [], ALL]);

// Mail 7 is read, mail 8 is not.
await press('Shift+U');
s = await sight(page);
check('Shift+U: the row shows as unread at once', s.unread.includes(idOf(7)), true);
await until(page, (id) => window.gmail.box.get(id).unread, idOf(7));
await answered('Conversation marked as unread.');
await press('Shift+I');
check('Shift+I: the row shows as read at once', (await sight(page)).unread.includes(idOf(7)), false);
await until(page, (id) => !window.gmail.box.get(id).unread, idOf(7));
await press('Shift+J');
check('a letter with Shift does not move the cursor, and Gmail heard none of these', [(await sight(page)).cursor, await heard()], [[idOf(7)], []]);
await answered('Conversation marked as read.');

// Held down: the key goes down again and again before it goes up.
await page.keyboard.down('e');
await page.keyboard.down('e');
await page.keyboard.down('e');
await page.keyboard.up('e');
s = await sight(page);
check('a key held down archives one conversation', [s.rows, s.cursor], [but(7), [idOf(6)]]);
await archivedAre(7);
await answered('Conversation archived.');

// A tick with the mouse: the key acts on that row, not on the cursor's. (The stand-in's tick box takes no room
// on the page: the click is handed to it.)
await page.dispatchEvent(`#tidings-list [data-tidings-row="${idOf(3)}"] .oZ-jc`, 'click');
await press('e');
s = await sight(page);
check('e acts on the ticked row', [s.rows, s.cursor], [but(7, 3), [idOf(6)]]);
await archivedAre(3, 7);
await answered('Conversation archived.');

// x on two rows: they are changed together.
await press('x');
await press('j');
await press('x');
check('x, j, x: both rows are ticked in our list, and none in Gmail\'s own', await ticks(), [[idOf(6), idOf(5)], []]);
await page.evaluate(() => void (window.__did = window.gmail.did.length));
await press('e');
s = await sight(page);
check('e on two ticked rows: both leave our list at once, the cursor on the row below', [s.rows, s.cursor], [but(7, 3, 6, 5), [idOf(4)]]);
await archivedAre(3, 5, 6, 7);
await answered('2 conversations archived.');
check('e on two ticked rows: Gmail made one change of it, with one notice', [await page.evaluate(() => window.gmail.did.slice(window.__did).map((d) => d.ids)), await page.evaluate(() => document.querySelector('.b8.UC.bAp .bAq')?.textContent)], [[[idOf(6), idOf(5)]], '2 conversations archived.']);
await press('z');
s = await sight(page);
check('z after it: both rows are back at once, ticked as before the key, and the cursor where it was', [s.rows, s.cursor, await ticks()], [but(7, 3), [idOf(5)], [[idOf(6), idOf(5)], []]]);
await archivedAre(3, 7);
await answered('Action undone.');
check('z after it: our list stays so, no row is left ticked in Gmail\'s own, and Gmail never heard a key', [(await sight(page)).rows, await ticks(), await heard()], [but(7, 3), [[idOf(6), idOf(5)], []], []]);

// ---- an email up alone ----
// (The email that is opened takes the ticks off.)
await press('k');
await press('Enter');
await emailIs(idOf(6));
await stageIs(page, 'read');
// (It is seen before it goes: one that was only passed by is to be unread again, and Gmail's Undo is for the archive alone.)
await page.waitForTimeout(500);
await forget(page);
await press('e');
s = await sight(page);
check('email up alone, e: our list is back at once, the cursor on the row below', [s.stage, s.rows, s.cursor], ['list', but(7, 3, 6), [idOf(5)]]);
await archivedAre(3, 6, 7);
await noEmail();
await answered('Conversation archived.');
check('email up alone, e: nothing else came on show, and Gmail never heard the key', [await stages(page), await heard()], [['read', 'list'], []]);
await press('z');
s = await sight(page);
check('z after it: the mail is back in the list, the cursor on it, and it is not opened again', [s.stage, s.rows, s.cursor], ['list', but(7, 3), [idOf(6)]]);
await archivedAre(3, 7);
await answered('Action undone.');
check('z after it: no email is up', [(await sight(page)).stage, await page.evaluate(() => window.gmail.opened)], ['list', null]);

// ---- e twice within a moment, then z ----
await open({});
// (What the tab asks of Gmail at its start comes to its end first: until then nothing is told, and z would only take the second e out of the queue.)
await begun(page);
await press('e');
await page.waitForTimeout(150);
await press('e');
s = await sight(page);
check('e twice: both rows leave our list at once, the cursor on the row below', [s.rows, s.cursor], [but(8, 7), [idOf(6)]]);
await press('z');
s = await sight(page);
check('e twice, z: the second row is back at once, the cursor on it', [s.rows, s.cursor], [but(8), [idOf(7)]]);
await until(page, () => window.gmail.did.length === 3);
await answered('Action undone.');
s = await sight(page);
check(
  'e twice, z: Gmail archived both and took back the second alone: its row stays, and the first stays archived',
  [await page.evaluate(() => window.gmail.did.map((d) => [d.op.type, ...d.ids])), (await box()).archived, s.rows, s.cursor],
  [[['archive', idOf(8)], ['archive', idOf(7)], ['inbox', idOf(7)]], [idOf(8)], but(8), [idOf(7)]],
);
check('e twice, z: Gmail never heard the keys', await heard(), []);

// ---- Gmail's split layout: our list beside the email ----
await open({ split: true });
await begun(page);
await press('Enter');
await emailIs(idOf(8));
await stageIs(page, 'read-split');
const beside = await boxes(page);
await forget(page);
await page.evaluate(() => void (window.__panels = window.__panels.slice(-1)));
// How our list stands each time the stage has another word. (Between two emails it has it for a moment only, which is over
// on a busy machine before anyone could ask.)
await page.evaluate(() => {
  window.__stood = [];
  const px = (v) => Math.round(v * 10) / 10;
  new MutationObserver(() => {
    const list = document.getElementById('tidings-list').getBoundingClientRect();
    const row = document.querySelector('#tidings-list [data-tidings-row]').getBoundingClientRect();
    window.__stood.push([document.documentElement.getAttribute('data-tidings-stage'), [list.left, list.top, list.width, list.height].map(px), px(row.height)]);
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-tidings-stage'] });
});
// Every frame the browser paints from here: where our list ends is where the line between it and the email stands.
const film = await record(page);
await page.waitForTimeout(200);
film.cut();
await press('e');
s = await sight(page);
check('split, e: the row leaves at once, and the next email is the one being read', [s.rows, s.cursor], [but(8), [idOf(7)]]);
// Gmail leaves its reader by itself, and the next email takes a moment: a picture of the one that left stands beside our
// list until then (v2-pane.mjs), and nothing else changes.
await emailIs(idOf(7));
await stageIs(page, 'read-split');
await page.waitForTimeout(300);
const stood = await page.evaluate(() => window.__stood);
check('split, from the one email to the next: our list is as wide as before, its rows as high, and never was anything else on show', [stood, (await boxes(page)).host], [[], beside.host]);
const frames = film.cut();
await film.stop();
check('split, e: the next email came up beside our list, with no empty pane in between and never the whole width', await stages(page), ['read-split']);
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
const broken = frames.flatMap((f, i) => (lineIn(f) ? [] : [i]));
check(`split, e: the line between our list and the pane is in every painted frame`, [frames.length > 3, filmed(broken, broken.slice(0, 3).map((i) => [`frame ${i}`, frames[i].file]))], [true, []]);

await answered('Conversation archived.');
await press('Shift+U');
s = await sight(page);
check('split, Shift+U on the email being read: it closes, our list has the whole width, and its row is unread', [s.stage, s.panel, s.unread.includes(idOf(7)), s.cursor], ['list', 'wide', true, [idOf(7)]]);
await until(page, (id) => window.gmail.box.get(id).unread, idOf(7));
await noEmail();
await answered('Conversation marked as unread.');
check('split, Shift+U: it stays closed, and Gmail never heard the key', [(await sight(page)).stage, await heard()], ['list', []]);

report(b.errs);
await b.close();

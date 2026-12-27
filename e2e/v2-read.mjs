// Reading mail in the new structure (lib/app), in a real browser with the extension loaded and the tab
// switched to it: our own list where Gmail's stands, real keys, Gmail's reader for the email, the tab's own
// history. Gmail's page is the stand-in of the unit tests in a real tab (e2e/lib/v2.mjs).
// - our list stands in place of Gmail's column, beside the panel of bundles, and the keys move its cursor
//   without Gmail hearing them;
// - Enter opens the cursor's email in Gmail's column: our list gives way only once that very email is up;
// - j goes to the next email without our list showing in between; u closes, and our list is there at once;
// - however many emails are read, the tab's history grows by one step, and the browser's Back from an email
//   comes back to the list;
// - mail that comes in shows in our list once Gmail's title says there is more unread;
// - a click on a row opens it, and Gmail's own Back button ends the reading at once, and leaves no step to go back over;
// - Gmail's own keys reach Gmail only while the email being read is up;
// - with Gmail in its split layout our list has the whole width until an email is up, then stands beside it,
//   and the arrows go on moving;
// - an inbox Gmail shows in several pages is in our list whole, and reading its pages leaves the tab's
//   history as long as it was.
import { begun, check, ELSEWHERE, fakeGmail, forget, GMAIL, idOf, launch, mail, report, resting, sight, stageIs, stages, stagesWith, switchTab, toInbox, until } from './lib/v2.mjs';

const ext = process.argv[2];
const b = await launch(ext);
const page = await b.ctx.newPage();
const MAILS = [6, 5, 4, 3, 2, 1].map((n) => mail(n, n === 3 ? { unread: false } : {}));
const ALL = [6, 5, 4, 3, 2, 1].map(idOf);

/** A tab on Gmail's page with these settings, switched to the new structure, our list up. */
async function open(setup) {
  // A page of Gmail's site that is not its app: nothing of ours runs there, and the tab's storage is the same.
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, ...setup }));
  await page.goto(GMAIL + '#inbox');
  const steps = await page.evaluate(() => history.length);
  await begun(page);
  await toInbox(page);
  // The keys Gmail gets to hear: what reaches its page.
  await page.evaluate(() => {
    window.__heard = [];
    document.addEventListener('keydown', (e) => window.__heard.push(e.key));
  });
  return steps;
}
const heard = () => page.evaluate(() => window.__heard.splice(0));
/** The email Gmail has up, as Gmail's page itself has it. */
const up = () => page.evaluate(() => window.gmail.opened);
const emailIs = (id) => until(page, (want) => window.gmail.opened === want && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === want, id);
const press = (key) => page.keyboard.press(key);

// ---- Gmail's usual layout: the email takes the place of the list ----
let steps = await open({});
let s = await sight(page);
check('our list has the inbox, newest first', s.rows, ALL);
check('rows say which mail is unread', s.unread, ALL.filter((id) => id !== idOf(3)));
// (The window is 1280 wide: Gmail's menu 68, the panel 264, and Gmail's side panel 56 at the right.)
const LEFT = 68 + 264;
const WIDE = 1280 - 56 - LEFT;
check("our list stands in place of Gmail's column: from the panel of bundles to Gmail's side panel", [s.panel, s.listLeft, s.list, s.column], ['wide', LEFT, WIDE, 0]);
// (The one is the click on Inbox: a screen the user went to, lib/app/steps.ts.)
check("the click on Inbox is one step of the tab's history; Home's search and reading the inbox are none", s.steps, steps + 1);

await press('j');
await press('ArrowDown');
s = await sight(page);
check('j and the down arrow move the cursor', s.cursor, [idOf(4)]);
await press('k');
check('k moves it back', (await sight(page)).cursor, [idOf(5)]);
check('Gmail hears none of them', await heard(), []);
// (Not with a row ticked: that is reported as spam then, as in Gmail's own list.)
await press('x');
await press('x');
await press('!');
check("a key Gmail's list would act on stops at our list", [await heard(), (await sight(page)).rows], [[], ALL]);
await press('?');
check('a key that has nothing to do with a list goes on to Gmail', await heard(), ['?']);
// (Gmail's card of its keys is up now, and Escape is for that.)
await press('Escape');
check('Gmail closes its card of keys by Escape', await heard(), ['Escape']);

// Open: our list stays until the very email is up.
await forget(page);
await press('Enter');
await emailIs(idOf(5));
await stageIs(page, 'read');
s = await sight(page);
check("Enter opens the cursor's email in Gmail's column", [s.stage, s.email, s.list, s.column > 0], ['read', idOf(5), 0, true]);
check("our list stood until that very email was up in Gmail's reader", (await stagesWith(page)).slice(1), [['read', idOf(5)]]);
check("the tab's history is one step longer", s.steps, steps + 2);
// (Not in the same moment: somebody who goes on at once has not read it, lib/screen/unseen.ts.)
check('the row of an opened email is read once it was seen', await page.evaluate(async (id) => {
  const unread = () => document.querySelector(`#tidings-list [data-tidings-row="${id}"]`).classList.contains('zE');
  for (let i = 0; i < 40 && unread(); i++) await new Promise((r) => setTimeout(r, 50));
  return unread();
}, idOf(5)), false);

// Next: the email that was up stays until the next one is.
await forget(page);
await press('j');
await emailIs(idOf(4));
await press('j');
await emailIs(idOf(3));
await press('k');
await emailIs(idOf(4));
s = await sight(page);
check('j and k go from one email to the next', [s.email, s.cursor], [idOf(4), [idOf(4)]]);
check('our list did not show in between', await stages(page), ['read']);
check("the tab's history is no longer for it", s.steps, steps + 2);
check('Gmail heard none of those keys', await heard(), []);
// A key of Gmail's own is Gmail's while the email being read is up.
// (Not r: what comes behind that is for the reply's box, e2e/v2-reply-keys.mjs. And not at once: mail that was on show
// for less than 0.3s is told to be unread again, and Gmail leaves it by itself for that, by a step of its own.)
await page.waitForTimeout(400);
await press(';');
check("a key of Gmail's own reaches Gmail while the email is up", await heard(), [';']);

// Close: our list is there at once, before Gmail is back on its own.
await press('u');
s = await sight(page);
check('u closes: our list is back at once, the cursor on the email that was read', [s.stage, s.cursor, s.column], ['list', [idOf(4)], 0]);
await until(page, () => window.gmail.opened === null);
// (The step of the email is still there to go forward to, and the tab is one before it.)
check("the tab's history is as long as it was", (await sight(page)).steps, steps + 2);

// Again, and out with the browser's Back.
await press('Enter');
await emailIs(idOf(4));
await stageIs(page, 'read');
check('an email opened after that adds no step', (await sight(page)).steps, steps + 2);
await page.goBack();
await stageIs(page, 'list');
await until(page, () => window.gmail.opened === null);
s = await sight(page);
check("the browser's Back from an email comes back to the list", [s.stage, s.address], ['list', 'inbox']);
await press('ArrowRight');
await emailIs(idOf(4));
await stageIs(page, 'read');
check('the right arrow opens too', (await sight(page)).email, idOf(4));
await press('Escape');
await stageIs(page, 'list');
await until(page, () => window.gmail.opened === null);

// Mail comes in: Gmail's title says so, and our list has it once Gmail's own list was brought up to date.
await page.evaluate((m) => {
  window.gmail.arrive(m);
  window.gmail.retitle('Inbox (6) - someone@example.com - Gmail');
}, mail(7));
await until(page, (id) => document.querySelector('#tidings-list [data-tidings-row]')?.getAttribute('data-tidings-row') === id, idOf(7));
s = await sight(page);
check('new mail shows at the top of our list, the cursor where it was', [s.rows, s.cursor], [[idOf(7), ...ALL], [idOf(4)]]);

// The mouse: a click on a row opens it, and Gmail's own Back button ends the reading.
const index = () => page.evaluate(() => navigation.currentEntry.index);
const under = await index();
await page.click(`#tidings-list [data-tidings-row="${idOf(2)}"] .bog`);
await emailIs(idOf(2));
await stageIs(page, 'read');
await forget(page);
await page.evaluate(() => window.gmail.visit('inbox'));
await stageIs(page, 'list');
check("Gmail's own Back button ends the reading: our list is back while Gmail still has the email up", (await stagesWith(page)).slice(1), [['list', idOf(2)]]);
check('the cursor is on the email that was read', (await sight(page)).cursor, [idOf(2)]);
await until(page, () => window.gmail.opened === null);
await page.waitForTimeout(700);
check('and it stays closed', [(await sight(page)).stage, await up()], ['list', null]);
// (Gmail went there by a step of its own, on top of that of the email. Back led from the list to the email that had just been
// closed. Both are gone back over once nothing is asked of Gmail any more: it is told first what waited for that.)
await until(page, (want) => navigation.currentEntry.index === want, under).catch(() => {});
check('and the way back is as long as before the email', await index(), under);

// ---- Gmail's split layout: our list beside the email (to the pixel: e2e/v2-layout.mjs) ----
await open({ split: true });
s = await sight(page);
check('split: with no email up our list has the whole width', [s.stage, s.panel, s.list, s.column], ['list', 'wide', WIDE, 0]);
await press('j');
await forget(page);
await press('Enter');
await emailIs(idOf(5));
await stageIs(page, 'read-split');
s = await sight(page);
// (The panel is folded to its 64px rail; of the room that leaves, less the divider, our list has Gmail's share.)
check('split: the email is up beside our list, the panel folded to its rail', [s.email, s.panel, s.listLeft, s.list, s.column > 0, s.columnLeft >= s.listLeft + s.list], [idOf(5), 'rail', 68 + 64, Math.round((1280 - 56 - 68 - 64 - 3) * 0.394107), true, true]);
check('split: our list never left, and the email came beside it once it was up', await stagesWith(page), [['list', null], ['read-split', idOf(5)]]);
await press('ArrowDown');
await emailIs(idOf(4));
s = await sight(page);
check('split: the arrows go on moving, and the email follows', [s.email, s.cursor, s.stage], [idOf(4), [idOf(4)], 'read-split']);
await press('Escape');
await stageIs(page, 'list');
check('split: Esc closes, and our list has the whole width again', [(await sight(page)).cursor, (await sight(page)).panel, (await sight(page)).list], [[idOf(4)], 'wide', WIDE]);

// ---- an inbox of several pages ----
steps = await open({ page: 3 });
await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, ALL.length);
// Gmail goes through its pages for it, and is back when it is done: on the first, or on the one with the next mail to be opened.
await resting(page);
s = await sight(page);
check('pages: our list has the whole inbox, in order', s.rows, ALL);
check('pages: our list stood all the while', (await stages(page)).filter((x) => x !== null), ['boot', 'list']);
check("pages: going through them added no step to the tab's history (the click on Inbox did)", s.steps, steps + 1);
// An email Gmail has on its second page opens like any other.
await page.click(`#tidings-list [data-tidings-row="${idOf(1)}"] .bog`);
await emailIs(idOf(1));
await stageIs(page, 'read');
check('pages: an email from a further page opens', (await sight(page)).email, idOf(1));
await press('u');
await stageIs(page, 'list');

report(b.errs);
await b.close();

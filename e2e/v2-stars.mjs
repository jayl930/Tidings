// Stars where the user has several kinds of them in use, in the new structure (lib/engine/act/star.ts), in a real
// browser, by real keys, on the stand-in of the unit tests in a real tab (e2e/lib/v2.mjs, e2e/lib/acting.mjs). Gmail
// goes by the last press on a star: sooner than 2s after it the next kind comes, later any star goes off at once.
// - s, j, s, j, s as quickly as keys go, on three rows that hold three kinds of star: each is off at once in our list, and
//   in Gmail after one press of its key for each;
// - the same three given a star and relieved of it again right away: from kind to kind, and all are off in the end;
// - Enter right behind s: the email comes up as without it, and the star is off;
// - with Gmail's keys turned off a star of a moment ago comes off by a click and by "Remove star" in Gmail's menu under
//   More, and nobody sees that menu;
// - e, z and then s on a mail of page 2 that has a star of another kind: it comes back with that star, and loses it.
import { b, calm, emailIs, heard, open, page, press, ticks } from './lib/acting.mjs';
import { begun, check, clock, idOf, mail, report, sight, times, until } from './lib/v2.mjs';

const KINDS = { 8: null, 7: 'blue-star', 6: 'red-bang' };
const mails = (stars) => [8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(n, { unread: false, ...(n in stars ? { starred: true, star: stars[n] } : {}) }));
const NONE = 'aXw T-KT';
/** The star of a row of ours, and what Gmail's mailbox has. */
const star = (n) => page.evaluate((id) => [document.querySelector(`#tidings-list [data-tidings-row="${id}"] .T-KT`)?.className ?? null, window.gmail.box.get(id).starred], idOf(n));
const allOff = (...ns) => until(page, (ids) => ids.every((id) => !window.gmail.box.get(id).starred), ns.map(idOf));
const kinds = (n, keys = true) => page.evaluate(([k, on]) => Object.assign(window.gmail, { kinds: k, keys: on }), [n, keys]);
/** Every menu of Gmail's that was to be seen in a painted frame. */
const watchMenus = () =>
  page.evaluate(() => {
    window.__menus = new Set();
    const look = () => {
      for (const m of document.querySelectorAll('body > div[role="menu"]')) if (m.checkVisibility({ visibilityProperty: true, opacityProperty: true })) window.__menus.add(m.className);
      requestAnimationFrame(look);
    };
    look();
  });

await open({ mails: mails(KINDS) });
await begun(page);
await kinds(3);
let from = await clock(page);
for (const key of ['s', 'j', 's', 'j', 's']) await press(key);
check('s, j, s, j, s on three kinds of star: all three are off at once in our list', [(await star(8))[0], (await star(7))[0], (await star(6))[0]], [NONE, NONE, NONE]);
await allOff(8, 7, 6);
times('three stars of three kinds', from, [['off in Gmail', await clock(page)]]);
await calm();
check('and in Gmail by one press of its key for each: nothing is ticked, and the cursor is on the third', [[await star(8), await star(7), await star(6)], await heard(), await ticks(), (await sight(page)).cursor], [[[NONE, false], [NONE, false], [NONE, false]], ['s', 's', 's'], [[], []], [idOf(6)]]);

for (const key of ['s', 'k', 's', 'k', 's', 's', 'j', 's', 'j', 's']) await press(key);
check('given a star and relieved of it right away: off at once in our list', [(await star(8))[0], (await star(7))[0], (await star(6))[0]], [NONE, NONE, NONE]);
await page.waitForTimeout(3_500);
check('and in Gmail none has one, of whatever kind, and nothing is ticked', [await star(8), await star(7), await star(6), await ticks()], [[NONE, false], [NONE, false], [NONE, false], [[], []]]);

await open({ mails: mails(KINDS) });
await begun(page);
await kinds(3);
await press('j');
from = await clock(page);
await press('Enter');
await emailIs(idOf(7));
const plain = (await clock(page)) - from;
await press('Escape');
await page.waitForTimeout(1_000);
await press('j');
from = await clock(page);
await press('s');
await press('Enter');
await emailIs(idOf(6));
const behind = (await clock(page)) - from;
times('an email', 0, [['by Enter alone', plain], ['by Enter right behind s', behind]]);
check('Enter right behind s: the email is up within 0.5s of when it is without', behind < plain + 500, true);
await allOff(6);
await calm();
check('and the star is off, the email still up', [await page.evaluate(() => window.gmail.opened), await star(6)], [idOf(6), [NONE, false]]);

await open({ mails: mails({}) });
await begun(page);
await kinds(3, false);
await watchMenus();
await press('s');
await until(page, (id) => window.gmail.box.get(id).starred, idOf(8));
await page.waitForTimeout(300);
await press('s');
check("Gmail's keys turned off, a star of a moment ago: off at once in our list", (await star(8))[0], NONE);
await allOff(8);
await calm();
check('and in Gmail, by its "Remove star": nobody saw a menu, and nothing is ticked', [await star(8), await page.evaluate(() => [...window.__menus]), await ticks(), await page.evaluate(() => document.querySelector('.b8.UC.bAp .bAq')?.textContent)], [[NONE, false], [], [[], []], 'Conversation unstarred.']);

await open({ mails: mails({ 3: 'red-bang' }), page: 4 });
await begun(page);
await until(page, (id) => !!document.querySelector(`#tidings-list [data-tidings-row="${id}"]`), idOf(1));
await kinds(3);
for (let i = 0; i < 5; i++) await press('j');
check('the cursor is on a mail of page 2 with a star of another kind', [(await sight(page)).cursor, (await star(3))[0]], [[idOf(3)], 'T-KT xg']);
await press('e');
await until(page, (id) => !window.gmail.box.get(id).inbox, idOf(3));
await press('z');
await until(page, (id) => window.gmail.box.get(id).inbox, idOf(3));
await calm();
check('e, z: it is back, with that very star, and the cursor on it', [await star(3), await page.evaluate((id) => window.gmail.box.get(id).star, idOf(3)), (await sight(page)).cursor], [['T-KT xg', true], 'red-bang', [idOf(3)]]);
await press('s');
check('s: off at once in our list', (await star(3))[0], NONE);
await allOff(3);
await calm();
check('and in Gmail, with the mail still in the inbox', [await star(3), await page.evaluate((id) => window.gmail.box.get(id).inbox, idOf(3))], [[NONE, false], true]);

report(b.errs);
await b.close();

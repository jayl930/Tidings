// What Gmail does itself (Snooze by b, Move to by v, its menu for a right click) to mail that is on a further page of its
// inbox, in a real browser with the extension loaded and the tab switched to the new structure: eight emails, three on a
// page of Gmail's. Our list has all of them, and Gmail is taken to theirs behind it (lib/engine/act/far.ts).
// - The menu comes up at the place it has for a row of the first page, and is seen nowhere else; it has the keys.
// - Nothing but our list is on show all that time, and nothing of Gmail's list is in sight.
// - A time chosen: that mail is gone from our list, z has it back, and Gmail is where it is to be again: on the page the user is on.
// - The user goes on before the menu is up: it never comes, and what they ask for next does.
// - Ticks on the first page and the second: one search has both, where they have a label in common, and the menu is for both.
// How long each took is printed.
// node e2e/v2-further.mjs <extension dir>
import { archivedAre, b, box, open, page, press, ticks } from './lib/acting.mjs';
import { barLook } from './lib/bar.mjs';
import { check, forget, idOf, mail, report, sight, stages, until } from './lib/v2.mjs';

const ALL = [8, 7, 6, 5, 4, 3, 2, 1];
/** Only 7 and 4 have the label. */
const MAILS = ALL.map((n) => mail(n, { unread: false, labels: n === 7 || n === 4 ? ['Work'] : [] }));
/** Gmail gives the buttons of a row their place where the date is, while its class for the mouse is on the row (as in v2-menus.mjs). */
const BUTTONS = `
tr.zA td.xW { flex-basis: 120px; text-align: right; } tr.zA.aqw td.xW { display: none; }
tr.zA.aqw ul.bqY { display: flex; justify-content: flex-end; width: 120px; margin: 0; padding: 0; list-style: none; }
li.bqX { width: 20px; height: 20px; margin-left: 10px; background: #bbb; }`;
const row = (n) => `#tidings-list [data-tidings-row="${idOf(n)}"]`;

/** From now on every frame says which menu of Gmail's is seen, where, whether the keys are in it, and whether a list of Gmail's is in sight. */
const watch = () =>
  page.evaluate(() => {
    if (window.__seen) window.__seen.on = false;
    const seen = (window.__seen = { frames: [], theirs: 0, from: performance.now(), on: true });
    const look = () => {
      if (!seen.on) return;
      const menu = [...document.querySelectorAll('body > div.J-M[role="menu"]')].find((m) => {
        const css = getComputedStyle(m);
        return css.display !== 'none' && css.visibility !== 'hidden' && css.opacity !== '0' && m.offsetWidth > 0;
      });
      if (menu) {
        const r = menu.getBoundingClientRect();
        seen.frames.push({ at: performance.now() - seen.from, place: `${Math.round(r.left)},${Math.round(r.top)}`, keys: menu.contains(document.activeElement) });
      }
      const list = document.querySelector('div.nH.bkK').getBoundingClientRect();
      if (list.width > 0) seen.theirs++;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
const watched = () =>
  page.evaluate(() => {
    const { frames, theirs } = window.__seen;
    window.__seen.on = false;
    return { places: [...new Set(frames.map((f) => f.place))], keys: frames.length > 0 && frames.every((f) => f.keys), first: Math.round(frames[0]?.at ?? -1), theirs };
  });
const isUp = (on, ms) =>
  until(page, (on) => [...document.querySelectorAll('body > div.J-M[role="menu"]')].some((m) => {
    const css = getComputedStyle(m);
    return css.display !== 'none' && css.visibility !== 'hidden' && css.opacity !== '0' && m.offsetWidth > 0;
  }) === on, on, ms);
/** Where the menu for snoozing is to be for one row: right under the place of that row's own Snooze button, their right edges level. */
const atSnooze = (n) =>
  page.evaluate((sel) => {
    const r = document.querySelector(sel);
    r.classList.add('aqw');
    const at = r.querySelector('li.brv').getBoundingClientRect();
    r.classList.remove('aqw');
    return `${Math.round(at.right - 260)},${Math.round(at.bottom)}`;
  }, row(n));
const atButton = (name) =>
  page.evaluate((sel) => {
    const r = document.querySelector(sel).getBoundingClientRect();
    return `${Math.round(r.left)},${Math.round(r.bottom)}`;
  }, `#tidings-list [data-tidings-bar="${name}"]`);
/** An item of the menu that is up is clicked. */
async function choose(words) {
  const at = await page.evaluate((words) => {
    const item = [...document.querySelectorAll('body > div.J-M[role="menu"] .J-N')].find((it) => it.offsetHeight && it.textContent.trim() === words);
    const r = item.getBoundingClientRect();
    return [r.left + 20, r.top + r.height / 2];
  }, words);
  await page.mouse.click(...at);
}
/** Gmail is back where it is to be with nothing asked of it (on the page the cursor is on, or its first one: lib/engine/ahead.ts), with nothing ticked there. */
const home = async () => {
  await until(page, () => window.gmailRests() && !window.gmail.ticks().length, null, 10_000);
  return true;
};
const shown = async () => (await sight(page)).rows;
const but = (...ns) => ALL.filter((n) => !ns.includes(n)).map(idOf);
/** The cursor goes from where it is to this row. */
async function to(n) {
  for (let i = 0; i < 8; i++) {
    const [at] = (await sight(page)).cursor;
    if (at === idOf(n)) return;
    await press(at === undefined || ALL.map(idOf).indexOf(at) < ALL.indexOf(n) ? 'j' : 'k');
  }
}

await open({ mails: MAILS, page: 3, labels: ['Play', 'Work'] }, barLook() + BUTTONS);
await page.evaluate(() => void (window.gmail.moves = true));
await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, ALL.length, 20_000);
// (All pages of the inbox are read first.)
await page.waitForTimeout(4000);
await home();
await forget(page);

// ---- b on a row of the second page ----
await to(5);
const at = await atSnooze(5);
await watch();
await press('b');
await isUp(true);
await page.waitForTimeout(300);
let seen = await watched();
console.log(`     (b: seen after ${seen.first} ms)`);
check("b on a row of Gmail's second page: the menu is seen right under the place of that row's own Snooze button in every frame, with the keys in it", [seen.places, seen.keys], [[at], true]);
check('and Gmail stands on that page, behind our list, which is all there is to be seen', [await page.evaluate(() => location.hash), await stages(page), seen.theirs, await shown()], ['#inbox/p2', ['list'], 0, but()]);
await choose('Tomorrow');
await until(page, (id) => !document.querySelector(`#tidings-list [data-tidings-row="${id}"]`), idOf(5));
await archivedAre(5);
check('a time chosen: exactly that mail is gone, and Gmail is back where it is to be', [await shown(), await home()], [but(5), true]);
await press('z');
await until(page, (id) => document.querySelector(`#tidings-list [data-tidings-row="${id}"]`), idOf(5));
await archivedAre();
check('z: it is back in its place', [await shown(), await home()], [but(), true]);
await page.waitForTimeout(1500);

// ---- v on one of them, Escape, and v on one of the first page ----
for (const ms of [0, 600]) {
  await to(5);
  await press('x');
  await watch();
  await press('v');
  await page.waitForTimeout(ms);
  await press('Escape');
  await press('x');
  await to(8);
  await press('x');
  const place = await atButton('move');
  await press('v');
  await isUp(true);
  await page.waitForTimeout(300);
  seen = await watched();
  check(`v on one, Escape ${ms} ms after it, v on a row of the first page: one menu, for that row, at the button`, [seen.places, seen.keys, await page.evaluate(() => [location.hash, window.gmail.ticks()])], [[place], true, ['#inbox', [idOf(8)]]]);
  await press('Escape');
  await isUp(false);
  await watch();
  await press('x');
  await page.waitForTimeout(2500);
  seen = await watched();
  check('and no menu comes up later, nothing was done, and nothing is ticked', [seen.places, (await box()).archived, await ticks(), await home()], [[], [], [[], []], true]);
}

// ---- ticks on the first page and on the second ----
await to(7);
await press('x');
await to(4);
await press('x');
await watch();
const place = await atButton('move');
await press('v');
await isUp(true);
await page.waitForTimeout(300);
seen = await watched();
console.log(`     (v on two of two pages: seen after ${seen.first} ms)`);
check('v with a tick on the first page and one on the second: the menu is at the button, over our list', [seen.places, seen.keys, await stages(page), seen.theirs], [[place], true, ['list'], 0]);
await page.keyboard.type('pla');
await press('Enter');
await archivedAre(4, 7);
await until(page, () => document.querySelectorAll('#tidings-list [data-tidings-row]').length === 6);
check('a folder chosen: both are moved, and no other', [await shown(), await home()], [but(4, 7), true]);
await press('z');
await archivedAre();
await until(page, () => document.querySelectorAll('#tidings-list [data-tidings-row]').length === 8);
check('one z has both back', [await shown(), await home()], [but(), true]);
await page.waitForTimeout(1500);

// ---- a right click on one (which is not among the two that z ticked again: the menu is for that row alone) ----
await watch();
const r = await page.locator(row(5)).boundingBox();
const spot = [Math.round(r.x + 300), Math.round(r.y + r.height / 2)];
// (Upwards from there, as far as the window goes, where there is no room for it below: Gmail's own way.)
const top = await page.evaluate((y) => (y + 512 <= innerHeight ? y : Math.max(0, y - 512)), spot[1]);
await page.mouse.click(...spot, { button: 'right' });
await isUp(true);
await page.waitForTimeout(300);
seen = await watched();
console.log(`     (a right click: seen after ${seen.first} ms)`);
check("a right click on a row of the second page: Gmail's menu is at the pointer in every frame, for that row", [seen.places, await page.evaluate(() => [location.hash, window.gmail.ticks()])], [[`${spot[0]},${top}`], ['#inbox/p2', [idOf(5)]]]);
await choose('Snooze');
await until(page, () => [...document.querySelectorAll('body > div.brx')].some((m) => m.offsetWidth > 0 && getComputedStyle(m).opacity !== '0'));
await page.waitForTimeout(100);
await choose('Tomorrow');
await archivedAre(5);
await until(page, () => document.querySelectorAll('#tidings-list [data-tidings-row]').length === 7);
check('its Snooze, a time chosen: exactly that mail is gone', [await shown(), await home(), (await stages(page))], [but(5), true, ['list']]);

report(b.errs);
await b.close();

// Gmail's own menus that a key or a button of ours opens over our list (lib/engine/act/gmails.ts), in a real browser: on
// the stand-in of the unit tests in a real tab (e2e/lib/v2.mjs, e2e/lib/acting.mjs). Move to by v and by the button in
// our toolbar, More by its key, Snooze by b on the row under the cursor:
// - the menu stands where it belongs in the first frame it is seen in, and in every one after that, although Gmail
//   writes its own place on it once more a moment later;
// - it has the keys from that frame on: letters filter the folders of Move to, Enter moves the ticked mail and no
//   other, Escape closes the menu;
// - after Escape the ticks and the cursor are as before, and the next key is our list's.
import { b, box, calm, heard, open, page, press, ticks } from './lib/acting.mjs';
import { barLook } from './lib/bar.mjs';
import { check, idOf, report, sight, until } from './lib/v2.mjs';

/** From now on every frame says which menu of Gmail's is seen, where, and whether the keys are in it. */
const watch = () =>
  page.evaluate(() => {
    const seen = (window.__seen = { frames: [], from: null, on: true });
    for (const type of ['keydown', 'click']) window.addEventListener(type, () => (seen.from ??= performance.now()), { capture: true, once: true });
    const look = () => {
      if (!seen.on) return;
      const menu = [...document.querySelectorAll('body > div.J-M[role="menu"]')].find((m) => {
        const css = getComputedStyle(m);
        return css.display !== 'none' && css.visibility !== 'hidden' && css.opacity !== '0';
      });
      if (menu) {
        const r = menu.getBoundingClientRect();
        seen.frames.push({ at: performance.now() - seen.from, place: `${Math.round(r.left)},${Math.round(r.top)}`, keys: menu.contains(document.activeElement) });
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
/** What the frames said: every place the menu was seen at, whether it had the keys in all of them, and when it was seen first, ms after the key or the click. */
const watched = () =>
  page.evaluate(() => {
    const { frames } = window.__seen;
    window.__seen.on = false;
    return { places: [...new Set(frames.map((f) => f.place))], keys: frames.length > 0 && frames.every((f) => f.keys), first: Math.round(frames[0]?.at ?? -1) };
  });
/** Where a menu is to be at this element of ours: right under a button, 4px under anything else. */
const under = (sel, gap = 0) =>
  page.evaluate(([sel, gap]) => {
    const r = document.querySelector(sel).getBoundingClientRect();
    return `${Math.round(r.left)},${Math.round(r.bottom + gap)}`;
  }, [sel, gap]);
const isUp = (on) => until(page, (on) => [...document.querySelectorAll('body > div.J-M[role="menu"]')].some((m) => m.style.display !== 'none') === on, on);
const row = (n) => `#tidings-list [data-tidings-row="${idOf(n)}"]`;
const part = (name) => `#tidings-list [data-tidings-bar="${name}"]`;

await open({ labels: ['Play', 'Work'] }, barLook());
await page.evaluate(() => void (window.gmail.moves = true));
// Rows 8 and 6 are ticked, the cursor is on 6.
for (const key of ['x', 'j', 'j', 'x']) await press(key);
// (Gmail is still being read, and that comes first.)
await page.waitForTimeout(3000);
await heard();

for (const [how, at, opens] of [
  ['v', 'move', () => press('v')],
  ['the button Move to', 'move', () => page.click(part('move'))],
  ['the key for More', 'more', () => press('.')],
]) {
  const place = await under(part(at));
  await watch();
  await opens();
  await isUp(true);
  await page.waitForTimeout(250);
  const { places, keys, first } = await watched();
  console.log(`     (${how}: seen after ${first} ms)`);
  check(`${how}: the menu is seen at the button in every frame, with the keys in it, and soon`, [places, keys, first < 120], [[place], true, true]);
  if (at === 'move') {
    await page.keyboard.type('wo');
    check(`${how}: letters filter it`, await page.evaluate(() => [...document.querySelectorAll('body > .aX2 .J-N')].filter((it) => it.offsetHeight).map((it) => it.textContent)), ['Work']);
  }
  await press('Escape');
  await isUp(false);
  let s = await sight(page);
  check(`${how}, Escape: the menu is closed, the ticks and the cursor are as before`, [s.cursor, (await ticks())[0], s.rows.length], [[idOf(6)], [idOf(8), idOf(6)], 8]);
  await press('j');
  s = await sight(page);
  check(`${how}, Escape, j: the keys are our list's`, s.cursor, [idOf(5)]);
  await press('k');
  await calm();
  check(`${how}: nothing was done, and no row of Gmail's is ticked any more`, [(await box()).archived, (await ticks())[1]], [[], []]);
}

await press('v');
await isUp(true);
await page.keyboard.type('work');
await press('Enter');
await until(page, () => document.querySelectorAll('#tidings-list [data-tidings-row]').length === 6);
await calm();
check('v, a word, Enter: exactly the ticked mail is moved', [(await box()).archived, (await ticks())], [[idOf(6), idOf(8)], [[], []]]);

// (The cursor is on row 5: that is what b is about with nothing ticked.)
await page.evaluate(() => window.getSelection()?.removeAllRanges());
const { cursor } = await sight(page);
const at = await under(`#tidings-list [data-tidings-row="${cursor[0]}"]`, 4);
await watch();
await press('b');
await isUp(true);
await page.waitForTimeout(250);
const snooze = await watched();
console.log(`     (b: seen after ${snooze.first} ms)`);
check('b: the menu is seen at the row under the cursor in every frame, with the keys in it', [snooze.places, snooze.keys], [[at], true]);
await press('Escape');
await isUp(false);
await press('j');
check("b, Escape, j: the keys are our list's, and nothing was done", [(await sight(page)).cursor[0] !== cursor[0], (await box()).archived.length], [true, 2]);

report(b.errs);
await b.close();

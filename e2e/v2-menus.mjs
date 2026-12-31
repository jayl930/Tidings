// Gmail's own menus that a key or a button of ours opens over our list (lib/engine/act/gmails.ts), in a real browser: on
// the stand-in of the unit tests in a real tab (e2e/lib/v2.mjs, e2e/lib/acting.mjs). Move to by v and by the button in
// our toolbar, More by its key, Snooze by b on the row under the cursor (where that row's own Snooze button would be):
// - the menu stands where it belongs in the first frame it is seen in, and in every one after that, although Gmail
//   writes its own place on it once more a moment later;
// - it has the keys from that frame on: letters filter the folders of Move to, Enter moves the ticked mail and no
//   other, Escape closes the menu. More's takes no focus, and has its keys where Gmail's button for it has that
//   (live in 1.0.511: opened with the mouse, Escape did not close it);
// - after Escape the ticks and the cursor are as before, and the next key is our list's.
// And Gmail's menu for a right click on a row of ours: at the pointer from its first frame, where Gmail puts it itself, for
// that row or for the ticked ones it is among; Escape leaves the tick, and Archive takes the row out of our list at once.
// And one menu after another in the same page, where Gmail keeps those that are closed in some way nobody has looked up
// (lib/fakepage/shut.ts): each comes, soon, at its place, with the keys in it. Our row is drawn anew for the tick b puts
// on Gmail's: the menu stands at the one that is on the page. A menu that does not come keeps no key waiting.
// And with Gmail's button near the window's right edge, where its menu is partly outside as it comes: the page never moves.
import { archivedAre, b, box, calm, heard, open, page, press, ticks } from './lib/acting.mjs';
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
        return css.display !== 'none' && css.visibility !== 'hidden' && css.opacity !== '0' && m.offsetWidth > 0;
      });
      if (menu) {
        const r = menu.getBoundingClientRect();
        seen.frames.push({ at: performance.now() - seen.from, place: `${Math.round(r.left)},${Math.round(r.top)}`, keys: menu.contains(document.activeElement) || (menu.matches('.fake-more') && !!document.activeElement.closest('.G-atb .nf:not([data-tidings-bar])')) });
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
const isUp = (on) =>
  until(page, (on) => [...document.querySelectorAll('body > div.J-M[role="menu"]')].some((m) => {
    const css = getComputedStyle(m);
    return css.display !== 'none' && css.visibility !== 'hidden' && css.opacity !== '0' && m.offsetWidth > 0;
  }) === on, on);
/** Gmail gives the buttons of a row their place where the date is, while its class for the mouse is on the row (as in v2-act-more.mjs). */
const BUTTONS = `
tr.zA td.xW { flex-basis: 120px; text-align: right; } tr.zA.aqw td.xW { display: none; }
tr.zA.aqw ul.bqY { display: flex; justify-content: flex-end; width: 120px; margin: 0; padding: 0; list-style: none; }
li.bqX { width: 20px; height: 20px; margin-left: 10px; background: #bbb; }`;
/** Where the menu for snoozing is to be for one row: right under the place of that row's own Snooze button, their right edges level. */
const atSnooze = (n) =>
  page.evaluate((sel) => {
    const r = document.querySelector(sel);
    r.classList.add('aqw');
    const at = r.querySelector('li.brv').getBoundingClientRect();
    r.classList.remove('aqw');
    return `${Math.round(at.right - 260)},${Math.round(at.bottom)}`;
  }, row(n));
const row = (n) => `#tidings-list [data-tidings-row="${idOf(n)}"]`;
const part = (name) => `#tidings-list [data-tidings-bar="${name}"]`;

await open({ labels: ['Play', 'Work'] }, barLook() + BUTTONS);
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
  ['the button More', 'more', () => page.click(part('more'))],
]) {
  const place = await under(part(at));
  await watch();
  await opens();
  await isUp(true);
  await page.waitForTimeout(250);
  const { places, keys, first } = await watched();
  console.log(`     (${how}: seen after ${first} ms)`);
  // (Two rows are ticked: Gmail's button is pressed once its toolbar is done with that, act/ticks.ts.)
  check(`${how}: the menu is seen at the button in every frame, with the keys in it, and soon`, [places, keys, first < 250], [[place], true, true]);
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

// ---- More, with the mouse: its keys, and whose they are once it is closed ----

const lit = () => page.evaluate(() => document.querySelector('body > .fake-more .J-N-JT')?.textContent);
/** What has the browser's focus. */
const focus = () => page.evaluate(() => (document.activeElement === document.body ? 'the page' : document.activeElement.className));
const more = async () => {
  await page.click(part('more'));
  await isUp(true);
};
for (const [how, closes] of [
  ['Escape', () => press('Escape')],
  ['a second press on its button', () => page.click(part('more'))],
  ['a click beside it', () => page.click('#tidings-list .tidings-head', { position: { x: 5, y: 5 } })],
]) {
  await more();
  await press('ArrowDown');
  check(`More, the arrow down: it goes through the menu, and our cursor stays`, [await lit(), (await sight(page)).cursor], ['Mark as not important', [idOf(6)]]);
  await closes();
  await isUp(false);
  check(`More, ${how}: nothing of Gmail's keeps the focus`, await focus(), 'the page');
  await press('j');
  check(`More, ${how}, j: the keys are our list's`, (await sight(page)).cursor, [idOf(5)]);
  await press('k');
  // (On Gmail's button it would open the menu again.)
  await press(' ');
  await page.waitForTimeout(150);
  await isUp(false);
  await calm();
  check(`More, ${how}: nothing was done, and the ticks are as before`, [(await box()).archived, await ticks()], [[], [[idOf(8), idOf(6)], []]]);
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
const at = await atSnooze(5);
await watch();
await press('b');
await isUp(true);
await page.waitForTimeout(250);
const snooze = await watched();
console.log(`     (b: seen after ${snooze.first} ms)`);
check("b: the menu is seen right under the place of the row's own Snooze button in every frame, with the keys in it", [snooze.places, snooze.keys], [[at], true]);
await press('Escape');
await isUp(false);
await press('j');
check("b, Escape, j: the keys are our list's, and nothing was done", [(await sight(page)).cursor[0] !== cursor[0], (await box()).archived.length], [true, 2]);

// ---- a right click on a row ----

/** The right button of the mouse goes down and up on this row of ours. Returns where. */
const right = async (n) => {
  const at = await page.locator(row(n)).boundingBox();
  const [x, y] = [Math.round(at.x + 420), Math.round(at.y + at.height / 2)];
  await page.mouse.click(x, y, { button: 'right' });
  return { x, y };
};
const item = (words) => page.locator('body > div.J-M.Ft .J-N:visible', { hasText: words });
/** Our rows, by their numbers. */
const list = () => page.evaluate(() => [...document.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => Number(BigInt('0x' + r.getAttribute('data-tidings-row').replace(/\D/g, '')) % 100n)));
const before = await list();
await page.evaluate(() => {
  window.__browsers = 0;
  window.addEventListener('contextmenu', (e) => setTimeout(() => (window.__browsers += e.defaultPrevented ? 0 : 1)));
});
await calm();
for (const n of [7, 2]) {
  await watch();
  const { x, y } = await right(n);
  await isUp(true);
  await page.waitForTimeout(250);
  const { places, keys } = await watched();
  const [at] = places;
  const high = await page.evaluate(() => {
    const m = [...document.querySelectorAll('body > div.J-M.Ft')].at(-1).getBoundingClientRect();
    return [m.width, m.height, m.top >= 0 && m.bottom <= innerHeight, Math.round(m.top)];
  });
  const room = y + 512 <= (await page.evaluate(() => innerHeight));
  check(`a right click on row ${n}: Gmail's own menu is at the pointer in every frame, with the keys in it, and inside the window`, [places.length, at, keys, high.slice(0, 3)], [1, `${x},${room ? y : high[3]}`, true, [354, 512, true]]);
  check(`a right click on row ${n}: that row is ticked, here and in Gmail`, await ticks(), [[idOf(n)], [idOf(n)]]);
  await press('Escape');
  await isUp(false);
  await calm();
  check(`a right click on row ${n}, Escape: nothing was done, and the row stays ticked`, [await ticks(), await list()], [[[idOf(n)], []], before]);
}
// (Rows 4 and 3 are ticked, and the click is on one of them.)
for (const n of [2, 4, 3]) await page.dispatchEvent(`${row(n)} .oZ-jc`, 'click');
await right(3);
await isUp(true);
check('a right click on one of two ticked rows: the menu is for both', await ticks(), [[idOf(4), idOf(3)], [idOf(4), idOf(3)]]);
await page.evaluate(() => {
  window.__left = null;
  window.addEventListener('mouseup', () => {
    const from = performance.now();
    const look = () => (document.querySelectorAll('#tidings-list [data-tidings-row]').length === 4 ? (window.__left = performance.now() - from) : requestAnimationFrame(look));
    requestAnimationFrame(look);
  }, { capture: true, once: true });
});
await item('Archive').click();
await until(page, () => window.__left !== null);
const left = await page.evaluate(() => Math.round(window.__left));
console.log(`     (they are gone ${left} ms after it)`);
check('Archive in it: both rows leave our list at once', left < 60, true);
await calm();
check('Archive in it: exactly those are archived in Gmail, and nothing is ticked', [(await box()).archived, await ticks()], [[3, 4, 6, 8].map(idOf).sort(), [[], []]]);
await press('z');
await until(page, () => document.querySelectorAll('#tidings-list [data-tidings-row]').length === 6);
await archivedAre(6, 8);
await calm();
check('z brings both back', [(await box()).archived, await list()], [[6, 8].map(idOf).sort(), before]);
check("the browser's own menu never came", await page.evaluate(() => window.__browsers), 0);

// ---- one menu after another, however Gmail hides one that is closed ----

for (const shuts of ['seen', 'class', 'visibility', 'size', 'clear', 'gone']) {
  await open({ shuts, seed: 3 }, barLook() + BUTTONS);
  await page.evaluate(() => {
    window.gmail.moves = true;
    // Gmail draws the row anew for a tick, and says something else on it.
    new MutationObserver((all) => {
      for (const { target } of all) if (target.matches('tr.zA') && target.querySelector('.y2').textContent.trim() === '- Text' && target.classList.contains('x7')) target.querySelector('.y2').textContent += ' and more';
    }).observe(document.body, { attributes: true, attributeFilter: ['class'], subtree: true });
  });
  await page.waitForTimeout(1500);
  const wrong = [];
  const once = async (name, opens, wanted) => {
    await watch();
    await opens();
    try {
      await isUp(true);
    } catch (e) {
      throw Error(`${shuts}: ${name}: no menu`, { cause: e });
    }
    await page.waitForTimeout(120);
    const { places, keys, first } = await watched();
    const should = await wanted();
    if (places.join(' ') !== should || !keys || first > 150) wrong.push([name, places, should, keys, first]);
    await press('Escape');
    await isUp(false);
  };
  const atRow = (n) => () => atSnooze(n);
  // (The cursor is on row 8, and nothing is ticked.)
  const redrawn = await page.evaluateHandle((sel) => document.querySelector(sel), row(8));
  await once('b on the row under the cursor', () => press('b'), atRow(8));
  check(`${shuts}: our row was drawn anew under the menu`, await redrawn.evaluate((el) => el.isConnected), false);
  await once('b again', () => press('b'), atRow(8));
  await press('x');
  for (const [name, key, at] of [['v', 'v', 'move'], ['b after v', 'b', 'snooze'], ['b after b', 'b', 'snooze'], ['v after b', 'v', 'move'], ['More', '.', 'more'], ['b after More', 'b', 'snooze']]) await once(name, () => press(key), () => under(part(at)));
  let at = null;
  const click = async () => void (at = await right(8));
  for (const name of ['a right click after b', 'a right click again']) await once(name, click, async () => `${at.x},${at.y}`);
  await once('b after a right click', () => press('b'), () => under(part('snooze')));
  await press('x');
  // The arrow of the box, whose menu is a copy of Gmail's, and the one beside the split switch, whose copy is made each time.
  const copies = async (name, sel, words) => {
    await page.click(sel);
    await page.waitForTimeout(500);
    const said = await page.evaluate(() => [...document.querySelectorAll('[data-tidings-menu-own] :is([role="menuitem"], li)')].map((e) => e.textContent.trim()));
    if (said.length !== words) wrong.push([name, said]);
    await press('Escape');
    await page.waitForTimeout(100);
  };
  const aside = (i) => `#tidings-list [data-tidings-bar="aside"] >> nth=${i}`;
  await copies('the arrow of the box', `${part('select')} .G-asx`, 6);
  for (const name of ['the kinds of split', 'the kinds of split again']) await copies(name, aside(1), 3);
  for (const name of ['the input tools', 'the input tools again']) await copies(name, aside(3), 2);
  await once('b after all of them', () => press('b'), atRow(8));
  await calm();
  check(`${shuts}: each menu comes after each other one, soon, at its place and nowhere else, with the keys in it; nothing was done`, [wrong, (await box()).archived, await ticks()], [[], [], [[], []]]);
}

// ---- the page never moves ----

// (So near the edge that every menu goes over it, however narrow the letters of the machine are.)
await open({ menusAt: page.viewportSize().width - 40, seed: 3 }, barLook() + BUTTONS);
await page.evaluate(() => void (window.gmail.moves = true));
await page.waitForTimeout(1500);
// (The browser scrolls within the call that gives the focus, and may have taken it back by the next frame.)
await page.evaluate(() => {
  const { focus } = HTMLElement.prototype;
  HTMLElement.prototype.focus = function (...how) {
    focus.apply(this, how);
    window.__moved = Math.max(window.__moved ?? 0, document.documentElement.scrollLeft, document.body.scrollLeft);
  };
});
/** How far the page was scrolled at the most, in any frame and as the menu got the focus, while one came by this key. */
const moved = async (key) => {
  await page.evaluate(() => {
    window.__moved = 0;
    const look = () => {
      for (const el of [document.documentElement, document.body]) window.__moved = Math.max(window.__moved, el.scrollLeft, el.scrollTop);
      window.__looks = requestAnimationFrame(look);
    };
    look();
  });
  await press(key);
  await isUp(true);
  await page.waitForTimeout(120);
  await press('Escape');
  await isUp(false);
  return page.evaluate(() => {
    cancelAnimationFrame(window.__looks);
    for (const el of [document.documentElement, document.body]) el.scrollTo(0, 0);
    return window.__moved;
  });
};
for (const key of ['b', 'v', '.']) {
  if (key === 'v') await press('x');
  check(`${key}: the page is not scrolled to Gmail's own place for the menu`, await moved(key), 0);
}
// (And the scene is worth something: without our rule for a menu on its way the browser does it.)
await page.evaluate(() => {
  const { sheet } = document.getElementById('tidings-menu');
  sheet.deleteRule([...sheet.cssRules].findIndex((r) => r.cssText.includes('"corner"')));
});
check('without the rule it is', (await moved('v')) > 0, true);
await press('x');
await calm();

// Gmail does not bring the menu at all: the user's keys go on meanwhile, and as they have gone on from it nothing is said. Who waits for it is told.
await page.evaluate(() => void (window.gmail.gmails.snooze.press = () => {}));
await press('b');
await page.waitForTimeout(200);
await page.evaluate(() => {
  window.__gaps = [];
  let last = performance.now();
  const frame = () => {
    const now = performance.now();
    window.__gaps.push(now - last);
    last = now;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
});
for (const key of ['j', 'x', 'j', 'x', 'k', 'k']) {
  await press(key);
  await page.waitForTimeout(60);
}
const longest = Math.round(await page.evaluate(() => Math.max(...window.__gaps)));
console.log(`     (keys while no menu comes: the longest time between two frames is ${longest} ms)`);
check('a menu that does not come keeps no key waiting', [longest < 100, (await ticks())[0].length], [true, 2]);
await page.waitForTimeout(4000);
check('nothing is said of a menu the user has gone on from', await page.evaluate(() => /Couldn't snooze/.test(document.body.textContent)), false);
await press('b');
await until(page, () => /Couldn't snooze/.test(document.body.textContent), null, 8000);

// The user goes on before the menu is up, sooner or later: it never comes, no key goes to it, and the key does its work at once.
await open({ labels: ['Play', 'Work'], seed: 5 }, barLook() + BUTTONS);
await page.evaluate(() => void (window.gmail.moves = true));
await page.waitForTimeout(1500);
await press('x');
await page.waitForTimeout(300);
const after = [];
let down = true;
// (Not behind v: a letter there is for the box of its menu, below.)
for (const [key, waits] of [['.', 0], ['b', 0], ['.', 15], ['b', 15], ['.', 25], ['b', 30], ['.', 10]]) {
  const from = (await sight(page)).cursor[0];
  await watch();
  await press(key);
  if (waits) await page.waitForTimeout(waits);
  await press(down ? 'j' : 'k');
  await page.waitForTimeout(700);
  const moved = (await sight(page)).cursor[0] !== from;
  const { places } = await watched();
  // (Whether the menu was up by then is only known afterwards. With it up the key was the menu's, and did not go to our list.)
  after.push([key, waits, moved, places.length]);
  if (moved) down = !down;
  if (places.length) {
    await press('Escape');
    await isUp(false);
  }
}
const early = after.filter(([, , moved]) => moved);
console.log(`     (gone on from before it was up: ${early.length} of 7)`);
check('the next key before the menu is up: no frame shows the menu, and the cursor has moved', [early.length > 2, early.filter(([, , , places]) => places)], [true, []]);
check('the next key once it is up: it is the menu\'s, and the menu stays', after.filter(([, , moved, places]) => !moved && !places), []);
// The menu of v has a box for the name of a label, and letters typed before anyone sees it are for that (lib/screen/replyKeys.ts).
const typed = [];
for (const waits of [0, 20, 60]) {
  const from = (await sight(page)).cursor[0];
  await press('v');
  if (waits) await page.waitForTimeout(waits);
  await page.keyboard.type('ple', { delay: waits / 2 });
  await isUp(true);
  await page.waitForTimeout(400);
  typed.push(await page.evaluate(() => { const box = document.querySelector('body > div.aX2[role="menu"] input'); return [box?.value, document.activeElement === box]; }), (await sight(page)).cursor[0] === from);
  await press('Escape');
  await isUp(false);
}
check('letters right behind v: they are in the box of the menu, and the cursor stays', typed, [0, 20, 60].flatMap(() => [['ple', true], true]));
await calm();
check('nothing was done by any of it, and the ticks are as they were', [(await box()).archived, await ticks()], [[], [[idOf(8)], []]]);

report(b.errs);
await b.close();

// The toolbar over our own list (lib/engine/bar.ts, lib/screen/toolbar.ts), held against Gmail's
// own in a real browser. Gmail's page is the stand-in of the unit tests with a toolbar as Gmail's (e2e/lib/bar.mjs).
// - In a bundle every button stands where it was approved (e2e/lib/approved.mjs), and it looks as Gmail's own does.
// - It looks as Gmail's own, light and dark, under the mouse, held down, with the focus of the keyboard, with one row
//   ticked and with all of them, and so do its menus: each next to the picture of Gmail's own in the same state, put
//   into it by the same mouse in a tab without us, on the same machine: so nothing hangs on its letters.
// - The buttons for ticked rows are painted in one frame, and never after the row has begun to change, both ways.
// - Every button is clicked: what it does is done to the ticked rows of ours in Gmail's mailbox, and to no other.
//   (Not the ones that are Gmail's own to do: Report spam, Snooze, Add to Tasks, Move to, More with rows ticked. They are
//   not shown while nobody is there for it. lib/screen/toolbar.test.ts has them with a stand-in of that one.)
// - In the narrow list of the split layout nothing runs out of the list or into something else, ticked or not; what does
//   not fit goes; and while an email is read beside it the box and Refresh stand where they stood.
// - The kinds of split and the input tools have their menus at the arrows beside them, as Gmail's own do.
// - A click leaves the focus where it was, and the rows below never move.
// node e2e/v2-toolbar.mjs <extension dir> <not used> <out dir>
import { unlike } from './lib/approved.mjs';
import { barLook } from './lib/bar.mjs';
import { decodePng, record } from './lib/frames.mjs';
import { DARK } from './lib/home.mjs';
import { apart, cutOut, keeper } from './lib/pictures.mjs';
import { begun, check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, stageIs, toInbox, until, withoutUs } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const keep = keeper(process.argv[4]);
// (So wide that there is room for every button with rows ticked: Gmail's own toolbar runs over where there is not, and ours leaves some out.)
const SIZE = { ours: { width: 1500, height: 800 }, gmails: { width: 1500 - 248, height: 800 } };
const N = 12;
/** (Every third one unread, two starred.) */
const MAILS = Array.from({ length: N }, (_, i) => mail(N - i, { unread: (N - i) % 3 === 0, starred: (N - i) % 5 === 0, labels: ['Work'] }));

/** Gmail's own toolbar gets the room it has in a bundle: 2px over it, 16px under it, 24px beside it. */
const ROOM = 'div[role="main"] div.G-atb { height: auto !important; padding: 2px 16px 16px 24px !important; }';

/** Gmail's page, with us ('ours'), or without ('gmails') and with its own toolbar as wide as ours is: the window is smaller by the panel and the gap beside it. `bundle`: in the bundle Work, or on the whole inbox. */
async function open(mode, dark, bundle, setup = {}, size = SIZE[mode]) {
  await page.setViewportSize(size);
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await withoutUs(page, mode === 'gmails');
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, ...setup }, (dark ? DARK : '') + barLook(dark) + (mode === 'gmails' ? ROOM : '')));
  await page.goto(GMAIL + '#inbox');
  if (mode === 'gmails') await until(page, () => [...document.querySelectorAll('div[role="main"] tr.zA')].some((r) => r.offsetWidth));
  else {
    await begun(page);
    if (bundle) await clickBundle(page, 'label:Work');
    else await toInbox(page);
  }
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.activeElement?.blur());
  // (Gmail marks a split list narrow a moment after it drew it, and the count comes a moment after the rows.)
  await page.waitForTimeout(bundle ? 300 : 700);
}

const OURS = '#tidings-list .tidings-bar';
const ROOT = { gmails: 'div[role="main"] div.G-atb', ours: `${OURS} div.G-atb` };
/** Where things stand in the toolbar on show, px in the window: the band, and each button by its name. */
const places = (mode) =>
  page.evaluate((root) => {
    const bar = [...document.querySelectorAll(root)].find((e) => e.offsetWidth);
    const box = (e) => {
      const r = e.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10);
    };
    const all = {};
    for (const e of bar.querySelectorAll('.T-I, a.d-Na-JX-I')) if (e.offsetWidth && getComputedStyle(e).visibility === 'visible') all[e.getAttribute('aria-label')] = box(e);
    const [left, top, width] = box(bar);
    return { band: [left, top, width, 38], ...all };
  }, ROOT[mode]);
/** The four buttons at the right, after the count. The arrow of the button for the split layout has no name (live 2026-12-25). */
const SPLITS = '';
const ASIDE = ['Toggle split pane mode', SPLITS, 'Input tools', 'Select input tool'];
/** A menu of the toolbar: Gmail has those at the arrows of the box and of the split layout in the toolbar itself, the others under body; the one of the input tools is a list without a role (live 2026-12-26). */
const MENUS = ':is(div.J-M[role="menu"], body > ul.d-Na-JG-M)';
const mid = ([left, top, width, height]) => [left + width / 2, top + height / 2];
/** What is painted there now. */
async function cut([left, top, width, height]) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return cutOut(decodePng(await page.screenshot()), ...[left, top, width, height].map(Math.round));
}
const band = async (mode) => cut((await places(mode)).band);
const over = async (mode, name) => page.mouse.move(...mid((await places(mode))[name]));
/** The box is the left half of its button, the arrow the right one. */
const boxOf = async (mode) => {
  const [left, top] = (await places(mode)).Select;
  return { box: [left + 10, top + 10], arrow: [left + 30, top + 10] };
};
/** A click on the tick box of a row, in our list or in Gmail's own (it has no size on this page). */
const tick = (mode, n) =>
  page.evaluate(
    ([of, id]) => {
      const row = [...document.querySelectorAll(of)].find((r) => r.offsetWidth && (r.getAttribute('data-tidings-row') === id || r.querySelector(`[data-thread-id="#${id}"]`)));
      row.querySelector('.oZ-jc').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    },
    [mode === 'ours' ? '#tidings-list [data-tidings-row]' : 'div[role="main"] tr.zA', idOf(n)],
  );
/** (Gmail needs 10 to 60 ms to change its toolbar after a tick.) */
const rest = () => page.waitForTimeout(110);
/** A button is on show, or is not, in the toolbar on show. */
const onShow = (mode, name, on = true) =>
  until(page, ([root, name, on]) => [...document.querySelectorAll(root)].some((bar) => bar.offsetWidth && [...bar.querySelectorAll('.T-I')].some((e) => e.offsetWidth && e.getAttribute('aria-label') === name) === on), [ROOT[mode], name, on]);

/** A picture of Gmail's own toolbar without the buttons that ours has not got in the same state: what nobody here does the work of. (A group with nothing left in it takes no room.) */
async function without(names, picture) {
  const back = await page.evaluateHandle(
    ([root, names]) => {
      const bar = [...document.querySelectorAll(root)].find((e) => e.offsetWidth);
      const was = [];
      const hide = (e) => (was.push([e, e.style.display]), (e.style.display = 'none'));
      for (const b of bar.querySelectorAll('.Cq .T-I')) if (b.offsetWidth && !names.includes(b.getAttribute('aria-label'))) hide(b);
      for (const g of bar.querySelectorAll('.Cq .G-Ni')) if (g.offsetWidth && ![...g.children].some((b) => b.offsetWidth)) hide(g);
      return was;
    },
    [ROOT.gmails, names],
  );
  const seen = await picture();
  await back.evaluate((was) => was.forEach(([e, display]) => (e.style.display = display)));
  return seen;
}

/** Every state of the toolbar, each put on by the mouse, and a picture of it. `ours`: what ours had to show in each, for Gmail's own to be held against. */
async function states(mode, ours) {
  const seen = {};
  const names = {};
  const see = async (name, picture = () => band(mode)) => {
    await rest();
    if (mode === 'ours') {
      names[name] = Object.keys(await places(mode));
      seen[name] = await picture();
      return;
    }
    // (Gmail's button takes the focus as the mouse goes down on it. Ours leaves it with the list.)
    if (!/focus/.test(name)) await page.evaluate(() => document.activeElement?.blur());
    seen[name] = await without(ours[name], picture);
  };
  const away = () => page.mouse.move(0, 0);
  await see('nothing ticked');
  for (const name of ['Select', 'Refresh', 'More', 'Toggle split pane mode', SPLITS]) {
    await over(mode, name);
    await see(`the mouse over ${name}`);
  }
  // (Let go of somewhere else: nothing is pressed.)
  const held = async (name) => {
    await over(mode, name);
    await page.mouse.down();
    await see(`${name} held down`);
    await away();
    await page.mouse.up();
  };
  await held('Refresh');
  await page.evaluate((root) => [...document.querySelectorAll(root)].find((e) => e.offsetWidth).querySelector('[aria-label="Refresh"]').focus(), ROOT[mode]);
  await see('Refresh with the focus');
  await page.evaluate(() => document.activeElement?.blur());
  // Its menus, each as it comes up, with the mouse on an entry.
  for (const what of ['the arrow', 'More', SPLITS, 'Select input tool']) {
    const spot = what === 'the arrow' ? (await boxOf(mode)).arrow : mid((await places(mode))[what]);
    await page.mouse.click(...spot);
    await away();
    await until(page, (menus) => [...document.querySelectorAll(menus)].some((m) => m.offsetWidth && getComputedStyle(m).visibility === 'visible'), MENUS);
    await rest();
    const menu = await page.evaluate((menus) => {
      const el = [...document.querySelectorAll(menus)].filter((m) => m.offsetWidth && getComputedStyle(m).visibility === 'visible');
      const r = el[0]?.getBoundingClientRect();
      return el.length === 1 ? [r.left, r.top, r.width, r.height] : null;
    }, MENUS);
    if (!menu) throw new Error(`no menu, or more than one, at ${what} (${mode})`);
    const from = (await places(mode)).band;
    seen[`the menu at ${what}: its place`] = menu.map((v, i) => Math.round(v - (from[i] ?? 0) * (i < 2)));
    await see(`the menu at ${what}`, () => cut(menu));
    await see(`the button of the menu at ${what}`);
    await page.mouse.move(menu[0] + 40, menu[1] + 22);
    await see(`the menu at ${what} with the mouse on it`, () => cut(menu));
    await page.mouse.click(...spot);
    await away();
  }
  await tick(mode, 11);
  await away();
  await onShow(mode, 'Archive');
  await see('one ticked');
  await over(mode, 'Archive');
  await see('the mouse over Archive');
  await held('Delete');
  // The box takes the tick off, and the next click on it ticks all.
  await page.mouse.click(...(await boxOf(mode)).box);
  await away();
  await onShow(mode, 'Archive', false);
  await see('none ticked again');
  await page.mouse.click(...(await boxOf(mode)).box);
  await away();
  await onShow(mode, 'Archive');
  await see('all ticked');
  await page.mouse.click(...(await boxOf(mode)).box);
  await away();
  return { seen, names };
}

let inBundle;
for (const dark of [false, true]) {
  const theme = dark ? 'dark' : 'light';
  if (!dark) {
    await open('ours', dark, true);
    check('in a bundle: every button is where it was approved', unlike('the places in a bundle', await places('ours')), []);
    inBundle = await band('ours');
  }
  // On the whole inbox, where Gmail's own does everything a list's toolbar does.
  await open('ours', dark, false);
  const { seen: ours, names } = await states('ours');
  await open('gmails', dark, false);
  const { seen: gmails } = await states('gmails', names);
  if (!dark) {
    // (The bundle has the same mail as the whole inbox here. Gmail's card begins with its toolbar, with round corners.)
    const { width: w } = inBundle;
    check("in a bundle: it looks as Gmail's own", apart(gmails['nothing ticked'], inBundle, [[0, 0, 16, 16], [w - 16, 0, w, 16]]), '');
    keep('bundle', inBundle);
  }
  for (const [name, was] of Object.entries(gmails)) {
    const is = ours[name];
    // (Not the corners. A menu lies over the rows: what shows round its own is theirs. And Gmail's card begins with its toolbar there, with round corners.)
    const [w, h, r] = [was.width, was.height, /^the menu/.test(name) ? 4 : 16];
    const corners = [[0, 0, r, r], [w - r, 0, w, r], [0, h - 4, 4, h], [w - 4, h - 4, w, h]];
    check(`${theme}: ${name}`, was.width ? apart(was, is, corners) : is, was.width ? '' : was);
    if (!was.width) continue;
    keep(`${theme}-${name}-gmails`, was);
    keep(`${theme}-${name}`, is);
  }
}

// The frames of a tick, both ways: the toolbar is not a frame later than the row.
await open('ours', false, false);
{
  const { band: at } = await places('ours');
  const row = await page.locator(`#tidings-list [data-tidings-row="${idOf(11)}"]`).boundingBox();
  const rows = () => page.evaluate(() => [...document.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => r.getBoundingClientRect().top));
  const were = await rows();
  await page.keyboard.press('j');
  await page.waitForTimeout(300);
  const film = await record(page);
  await film.now();
  const looks = (png) => [cutOut(png, ...at.map(Math.round)), [...png.data.subarray((Math.round(row.y + 20) * png.width + Math.round(row.x + 160)) * png.channels).subarray(0, 3)].join()];
  let [bar, colour] = looks(film.cut().at(-1));
  // Ticked by x, and unticked by x again. (The row turns to its colour in 100 ms: what is seen of that first comes a frame or two after the tick.)
  for (const what of ['a tick', 'the tick taken off']) {
    await page.keyboard.press('x');
    await page.waitForTimeout(300);
    await film.now();
    const frames = film.cut().map(looks);
    const other = frames.findIndex(([is]) => apart(bar, is) !== '');
    const turning = frames.findIndex(([, is]) => is !== colour);
    const [last] = frames.at(-1);
    console.log(`     ${what}: ${frames.length} frames, the toolbar changes with the ${other + 1}. and the row with the ${turning + 1}.`);
    check(`${what}: the toolbar is another one in one step, no later than the row begins to turn`, [other >= 0 && other <= turning, frames.slice(other).filter(([is]) => apart(last, is) !== '').length], [true, 0]);
    [bar, colour] = frames.at(-1);
  }
  check('and the rows stay where they are', await rows(), were);
}

// ---- every button is clicked ----
const inbox = () => page.evaluate(() => [...window.gmail.box.values()].map((f) => ({ n: +f.id.split(':')[1] - 1000, inbox: f.inbox, trash: f.trash, unread: f.unread })));
const which = async (is) => (await inbox()).filter(is).map((f) => f.n).sort((p, q) => q - p);
const tickedNow = () => page.evaluate(() => [...document.querySelectorAll('#tidings-list [data-tidings-row].x7')].map((r) => +r.getAttribute('data-tidings-row').split(':')[1] - 1000));
const press = async (name) => page.mouse.click(...mid((await places('ours'))[name]));
/** Which conversations are so in Gmail's mailbox, once they are the ones wanted (or 8 s are over). */
async function comes(is, want) {
  for (let i = 0; ; i++) {
    const now = await which(is);
    if (JSON.stringify(now) === JSON.stringify(want) || i === 80) return now;
    await page.waitForTimeout(100);
  }
}
/** The keys are with the page itself, as they are over the list. */
const free = () => page.evaluate(() => document.activeElement === document.body);
{
  const names = async () => Object.keys(await places('ours')).filter((k) => k !== 'band');
  check('nothing ticked: what stands there', await names(), ['Select', 'Refresh', 'More', 'Newer', 'Older', ...ASIDE]);
  const { box, arrow } = await boxOf('ours');
  for (const [word, want] of [['Unread', [12, 9, 6, 3]], ['Starred', [10, 5]], ['Read', [11, 10, 8, 7, 5, 4, 2, 1]], ['Unstarred', [12, 11, 9, 8, 7, 6, 4, 3, 2, 1]], ['None', []], ['All', MAILS.map((_, i) => N - i)]]) {
    await page.mouse.click(...arrow);
    await page.locator('body > div.J-M:visible div.J-N', { hasText: new RegExp(`^${word}$`) }).click();
    check(`the menu at the arrow: ${word}`, await tickedNow(), want);
  }
  await page.mouse.click(...box);
  check('the box, with all ticked: none is', await tickedNow(), []);
  // Archive, for two.
  for (const n of [11, 8]) await tick('ours', n);
  check('two ticked, both read: what stands there', await names(), ['Select', 'Archive', 'Report spam', 'Delete', 'Mark as unread', 'Snooze', 'Add to Tasks', 'Move to', 'Labels', 'Automate', 'More', 'Newer', 'Older', ...ASIDE]);
  // Gmail's own menu hangs under our button, and a second press on it closes that.
  const gmails = () => page.evaluate(() => [...document.querySelectorAll('body > div.J-M.brx')].filter((m) => m.offsetWidth && +getComputedStyle(m).opacity).map((m) => m.getBoundingClientRect()).map((r) => [Math.round(r.left), Math.round(r.top)]));
  const under = await page.locator('#tidings-list [data-tidings-bar="snooze"]').evaluate((e) => [Math.round(e.getBoundingClientRect().left), Math.round(e.getBoundingClientRect().bottom)]);
  await press('Snooze');
  await page.waitForTimeout(900);
  const hangs = await gmails();
  check("Snooze: Gmail's menu hangs right under our button", hangs.map(([x, y]) => [x - under[0], y - under[1]]), [[0, 0]]);
  await press('Snooze');
  await page.waitForTimeout(900);
  check('pressed again: it is closed, and does not come up again. The rows stay ticked', [await gmails(), await tickedNow()], [[], [11, 8]]);
  await press('Archive');
  check('Archive: those two are out of the inbox, nothing is ticked, and the focus is where it was', [await comes((f) => !f.inbox, [11, 8]), await tickedNow(), await free()], [[11, 8], [], true]);
  for (const n of [10, 7]) await tick('ours', n);
  await press('Delete');
  check('Delete', await comes((f) => f.trash, [10, 7]), [10, 7]);
  for (const n of [4, 5]) await tick('ours', n);
  await press('Mark as unread');
  check('Mark as unread', await comes((f) => f.unread, [12, 9, 6, 5, 4, 3]), [12, 9, 6, 5, 4, 3]);
  for (const n of [12, 4]) await tick('ours', n);
  await press('Mark as read');
  check('Mark as read', await comes((f) => f.unread, [9, 6, 5, 3]), [9, 6, 5, 3]);
  await tick('ours', 9);
  await press('Labels');
  await until(page, () => document.getElementById('tidings-picker'));
  check('Labels: our picker is up', await page.evaluate(() => !!document.getElementById('tidings-picker')), true);
  await page.keyboard.press('Escape');
  await page.mouse.click(...(await boxOf('ours')).box);
  // Refresh shows what came in behind Gmail's back.
  const presses = await page.evaluate(() => {
    const bar = document.querySelector('#tidings-list .tidings-bar');
    window.wasBusy = false;
    new MutationObserver(() => (window.wasBusy ||= bar.hasAttribute('data-tidings-busy'))).observe(bar, { attributes: true });
    return window.gmail.presses;
  });
  await press('Refresh');
  await until(page, (n) => window.gmail.presses > n && !document.querySelector('#tidings-list [data-tidings-busy]'), presses);
  check('Refresh: Gmail reads its inbox afresh, with the sign of it in the place of the icon until it is in', await page.evaluate(() => window.wasBusy), true);
  await press('More');
  await page.locator('body > div.J-M:visible div.J-N', { hasText: 'Mark all as read' }).click();
  check('More, Mark all as read: no row of the list is unread, and nothing but that was changed', [await comes((f) => f.unread, []), await which((f) => !f.inbox || f.trash)], [[], [11, 10, 8, 7]]);
  check('nothing of Gmail was pressed while it was out of sight and could not have been', await page.evaluate(() => window.gmail.outOfSight), []);
  await press('Toggle split pane mode');
  await until(page, () => window.gmail.split);
  await until(page, () => /split/.test(document.documentElement.getAttribute('data-tidings-stage') ?? '') || [...document.querySelectorAll('div.Nu.S3')].some((e) => e.offsetWidth));
  // The kinds of split, at the arrow beside it: like Gmail's it does not say which is in use, and one that is picked is picked in Gmail's own.
  const kinds = page.locator('body > div.J-M[data-tidings-menu-own] [role="menuitem"]');
  for (const kind of ['No split', 'Vertical split', 'No split']) {
    await press(SPLITS);
    await kinds.first().waitFor();
    check(`the arrow of the split layout, before ${kind} is picked`, await kinds.evaluateAll((all) => all.map((e) => [e.textContent, e.getAttribute('aria-checked')].join(' ').trim())), ['No split', 'Vertical split', 'Horizontal split']);
    await kinds.filter({ hasText: kind }).click();
    await until(page, (kind) => window.gmail.splitKind === kind, kind);
    check(`${kind} is picked: no menu is left, and the focus is where it was`, [await page.evaluate(() => [...document.querySelectorAll('div.J-M')].filter((m) => m.checkVisibility({ opacityProperty: true, visibilityProperty: true })).length), await free()], [0, true]);
    await page.waitForTimeout(600);
  }
}

// ---- the narrow list of the split layout ----
// (With the pane there although it is empty: else the list has all the room.)
await b.keep('prefs', { hideEmptyPane: false });
for (const width of [1280, 1100]) {
  await open('ours', false, false, { split: true }, { width, height: 800 });
  const wide = `the split layout in a window ${width} wide`;
  const list = await page.evaluate(() => {
    const r = document.getElementById('tidings-list').getBoundingClientRect();
    return [r.left, r.right];
  });
  /** What stands there, whether something lies on something else or runs out of the list, and where the rows begin. */
  const stands = async () => {
    const { band: at, ...all } = await places('ours');
    const by = Object.entries(all).sort(([, p], [, q]) => p[0] - q[0]);
    const wrong = by.filter(([, [left, , w]], i) => left < list[0] || left + w > list[1] || (i && left < by[i - 1][1][0] + by[i - 1][1][2])).map(([name]) => name);
    return { names: by.map(([name]) => name), wrong, first: by[0][1][0] - at[0], rows: await page.evaluate(() => document.querySelector('#tidings-list [data-tidings-row]').getBoundingClientRect().top) };
  };
  const none = await stands();
  console.log(`     ${wide}: the list ${Math.round(list[1] - list[0])}px, ${none.names.join(', ')}`);
  check(`${wide}: nothing ticked`, [none.names.slice(0, 3), none.wrong, none.first], [['Select', 'Refresh', 'More'], [], 24]);
  await tick('ours', 11);
  await rest();
  const one = await stands();
  keep(`split-${width}-one-ticked`, await band('ours'));
  console.log(`     ${wide}, one ticked: ${one.names.join(', ')}`);
  check(`${wide}: one ticked`, [one.names, one.wrong, one.first, one.rows], [['Select', 'Archive', 'Report spam', 'Delete', 'Mark as unread', 'Snooze', 'Add to Tasks', 'Move to', 'Labels', 'More'], [], 24, none.rows]);
  await tick('ours', 11);
  await page.locator(`#tidings-list [data-tidings-row="${idOf(9)}"] .bog`).click();
  await stageIs(page, 'read-split');
  await page.waitForTimeout(700);
  const reading = await page.evaluate((root) => {
    const bar = document.querySelector(root);
    return [...bar.querySelectorAll('.T-I, a.d-Na-JX-I')].filter((e) => e.offsetWidth && +getComputedStyle(e.closest('.Cr') ?? e).opacity > 0).map((e) => [e.getAttribute('aria-label'), Math.round(e.getBoundingClientRect().left - bar.getBoundingClientRect().left)]);
  }, ROOT.ours);
  // (This is the whole inbox: what stands at the right stays, as far as there is room. In a bundle it goes: e2e/v2-band.mjs.)
  const end = Math.floor((await places('ours')).band[2]);
  check(`${wide}: an email is read beside the list`, reading, [['Select', 24], ['Refresh', 84], ...ASIDE.map((name, i) => [name, end - 180 + 44 * i])]);
}

report(b.errs);
await b.close();

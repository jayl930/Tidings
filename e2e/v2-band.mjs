// The band over our list stands and looks as Gmail's own toolbar does, on every kind of screen (e2e/lib/v2.mjs): the
// place of each button in the band, its words and what Tab comes to are the approved ones (e2e/lib/approved.mjs), and
// the picture of it is that of Gmail's own over its inbox in a tab without us, on the same machine: so nothing hangs on
// its letters.
// - Home, a bundle, "View all" of it and a bundle with nothing in it, with nothing ticked, in the light and in the dark
//   theme. (Of the last one not the two arrows, which Gmail has no such list for. Where the count is another one than
//   that of the inbox, its look is compared and not its picture.)
// - With one row ticked, with three and with all of them, on each of these: held against Gmail's own over its whole inbox.
// - With an email up beside the list the count and the button for the split layout stay over the whole inbox. In a bundle
//   and on Home they are out of sight, and back once it is closed.
// - The menus of Gmail's own begin right where our button ends.
// How it looks under the mouse, and what a click on each button does, is in e2e/v2-toolbar.mjs. Which buttons go first in a
// narrow list is in lib/engine/bar.test.ts.
// node e2e/v2-band.mjs <extension dir> <not used> <out dir>
import { unlike } from './lib/approved.mjs';
import { barLook } from './lib/bar.mjs';
import { decodePng } from './lib/frames.mjs';
import { DARK } from './lib/home.mjs';
import { apart, cutOut, keeper } from './lib/pictures.mjs';
import { ACCOUNT, begun, check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, stageIs, toInbox, until, withoutUs } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const keep = keeper(process.argv[4]);
const wait = (ms) => page.waitForTimeout(ms);
// (So wide that there is room for every button with rows ticked: Gmail's own toolbar runs over where there is not, and ours leaves some out.)
const SIZE = { ours: { width: 1500, height: 800 }, gmails: { width: 1500 - 248, height: 800 } };
const N = 9;
/** Work has all of it, the last two of them out of the inbox. Every second one is important. */
const MAILS = Array.from({ length: N }, (_, i) => mail(N - i, { unread: (N - i) % 3 === 0, important: (N - i) % 2 === 1, inbox: i < N - 2, labels: ['Work'], trash: false }));
await b.keep('settings:' + ACCOUNT, { pinned: ['Work', 'Bare'] });

/** Gmail's own toolbar gets the room it has in a bundle: 2px over it, 16px under it, 24px beside it. */
const ROOM = 'div[role="main"] div.G-atb { height: auto !important; padding: 2px 16px 16px 24px !important; }';
const ROOT = { gmails: 'div[role="main"] div.G-atb', ours: '#tidings-list .tidings-bar div.G-atb' };
const ROWS = { gmails: 'div[role="main"] tr.zA', ours: '#tidings-list [data-tidings-row]' };

/** Gmail's page, with us ('ours'), or without ('gmails') and with its own toolbar as wide as ours is: the window is smaller by the panel and the gap beside it. Its list is up. */
async function open(mode, { dark = false, ...setup } = {}) {
  await page.setViewportSize(SIZE[mode]);
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await withoutUs(page, mode === 'gmails');
  b.serve((await fakeGmail({ mails: MAILS, labels: ['Bare'], quirks: { bySelf: 0 }, ...setup }, (dark ? DARK : '') + barLook(dark) + (mode === 'gmails' ? ROOM : '') + 'div.b8 { opacity: 0 !important; }')).replace('<head>', `<head><title>Inbox - ${ACCOUNT} - Gmail</title>`));
  await page.goto(GMAIL + '#inbox');
  if (mode === 'ours') await begun(page);
  else await until(page, () => [...document.querySelectorAll('div[role="main"] tr.zA')].some((r) => r.offsetWidth));
  await wait(mode === 'ours' ? 0 : 700);
  await away();
}
const away = async () => {
  await page.mouse.move(2, 2);
  await page.evaluate(() => document.activeElement?.blur());
};
/** One of the screens, by a click in the panel, and "View all" by the last of the three words after its name. */
async function go(to) {
  const key = to === 'home' ? 'home' : to === 'bare' ? 'label:Bare' : 'label:Work';
  await clickBundle(page, key);
  await wait(400);
  await atRest();
  if (to === 'all') {
    await page.evaluate(() => [...document.querySelector('#tidings-list > .tidings-head').shadowRoot.querySelectorAll('.bh-tab')].at(-1).click());
    await until(page, ([rows, n]) => [...document.querySelectorAll(rows)].filter((r) => r.offsetWidth).length === n, [ROWS.ours, N]);
    await wait(500);
    await atRest();
  }
  await away();
}
/** The band can be seen. */
const atRest = () => until(page, (root) => [...document.querySelectorAll(root)].some((bar) => bar.offsetWidth && bar.querySelector('.T-Pm').checkVisibility({ opacityProperty: true, visibilityProperty: true })), ROOT.ours);
/** The first `n` rows on show are ticked, or not any more: a click on the box of each (it has no size on this page). */
async function tick(mode, n) {
  await page.evaluate(([rows, n]) => {
    for (const r of [...document.querySelectorAll(rows)].filter((r) => r.offsetWidth).slice(0, n)) r.querySelector('.oZ-jc').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  }, [ROWS[mode], n]);
  // (Gmail needs 10 to 60 ms to change its toolbar.)
  await wait(130);
}

/** What stands in the band and can be seen: each button with its words and its place from the band's own corner, the count, and what Tab comes to there. */
const stands = (mode) =>
  page.evaluate((root) => {
    const bar = [...document.querySelectorAll(root)].find((e) => e.offsetWidth);
    if (!bar) return null;
    const at = bar.getBoundingClientRect();
    const seen = (e) => e.offsetWidth > 0 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const place = (e) => window.at(e, bar).slice(0, 5);
    const all = [...bar.querySelectorAll('.T-I, a.d-Na-JX-I')].filter(seen);
    const count = bar.querySelector('.Dj');
    return {
      band: [at.left, at.top, at.width].map(Math.round),
      buttons: all.map((e) => [e.getAttribute('data-tooltip') || e.title, place(e)]),
      count: count && seen(count) ? count.textContent.trim().replace(/\s+/g, ' ') : null,
      letters: count && seen(count) ? window.lookOf(count) : null,
      tab: all.filter((e) => e.getAttribute('tabindex') === '0' && e.getAttribute('aria-disabled') !== 'true').map((e) => e.getAttribute('data-tooltip') || e.title),
      box: [...(bar.querySelector('[role="checkbox"]')?.classList ?? [])].sort().join(' ') + ' ' + bar.querySelector('[role="checkbox"]')?.getAttribute('aria-checked'),
    };
  }, ROOT[mode]);
async function picture({ band: [left, top, width] }) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return cutOut(decodePng(await page.screenshot()), left, top, width, 38);
}

/** Only what stands at the left: what is about ticked rows. */
const leftOf = (what) => ({ ...what, count: null, letters: null, band: null, buttons: what.buttons.filter(([b]) => !RIGHT.test(b)).map(([b, at]) => [b, at.slice(0, 4)]), tab: what.tab.filter((b) => !RIGHT.test(b)) });
const RIGHT = /^(Newer|Older|Toggle split pane mode|Input tools|Select input tool|$)/;
const see = async (mode) => {
  const what = await stands(mode);
  // Where the count is, from the left to the right.
  const count = await page.evaluate((root) => {
    const bar = [...document.querySelectorAll(root)].find((e) => e.offsetWidth);
    const at = window.at(bar.querySelector('.Dj'), bar);
    return at && [Math.floor(at[0]) - 1, Math.ceil(at[0] + at[2]) + 1];
  }, ROOT[mode]);
  return { what, count, look: await picture(what) };
};
const TICKS = [[1, 'one ticked'], [3, 'three ticked'], [Infinity, 'all ticked']];
for (const dark of [false, true]) {
  const theme = dark ? 'dark' : 'light';
  await open('gmails', { dark });
  const gmails = { 'nothing ticked': await see('gmails') };
  for (const [n, says] of TICKS) {
    await tick('gmails', n);
    gmails[says] = await see('gmails');
    await tick('gmails', n);
  }
  const looks = (name, was, is, but) => {
    check(`${theme}, ${name}: it looks as Gmail's own`, apart(was.look, is.look, but), '');
    keep(`${theme}-${name}-gmails`, was.look);
    keep(`${theme}-${name}`, is.look);
  };
  await open('ours', { dark });
  for (const to of ['home', 'work', 'all', 'bare']) {
    await go(to);
    const is = await see('ours');
    const was = gmails['nothing ticked'];
    const w = is.look.width;
    // (The band of Gmail's whole inbox begins at the card's edge: with a round corner at either end.)
    const corners = [[0, 0, 16, 16], [w - 16, 0, w, 16]];
    const bare = (what) => ({ ...what, buttons: what.buttons.filter(([b]) => !/^(Newer|Older)$/.test(b)), tab: what.tab.filter((b) => b !== 'Older') });
    check(`${theme}, ${to}: what stands there is what was approved`, unlike(`${theme}, ${to}`, to === 'bare' ? bare(is.what) : is.what), []);
    // (Only the bundle has as much mail as the inbox. Home has no count and no arrows, and the last one's arrows are not looked at.)
    const other = [was, is].flatMap(({ count }) => (count ? [[count[0], 0, count[1] + (to === 'all' ? 0 : 88), 38]] : []));
    looks(to, was, is, [...corners, ...(to === 'work' ? [] : other)]);
    if (is.what.count) check(`${theme}, ${to}: the count is in Gmail's own letters`, is.what.letters, was.what.letters);
    if (to === 'bare') continue;
    for (const [n, says] of TICKS) {
      await tick('ours', n);
      const ticked = await see('ours');
      check(`${theme}, ${to}, ${says}: what stands there is what stands in Gmail's own`, leftOf(ticked.what), leftOf(gmails[says].what));
      looks(`${to}, ${says}`, gmails[says], ticked, [[0, 0, 16, 16], [w - 364, 0, w, 38]]);
      await tick('ours', n);
    }
  }
}

// ---- with an email up beside the list ----
/** What stands at the right of the band and can be seen. */
const right = async () => {
  const { count, buttons } = await stands('ours');
  return [count, ...buttons.map(([x]) => x).filter((x) => RIGHT.test(x))].filter(Boolean);
};
await open('ours', { split: true });
for (const to of ['work', 'home', 'inbox']) {
  if (to === 'inbox') await toInbox(page);
  else await go(to);
  const before = await right();
  const at = await page.evaluate((id) => {
    const r = document.querySelector(`#tidings-list [data-tidings-row="${id}"] .bog`).getBoundingClientRect();
    return [r.left + 10, r.top + r.height / 2];
  }, idOf(5));
  await page.mouse.click(...at);
  await until(page, (id) => [...document.querySelectorAll('div[role="main"] h2.hP')].some((h) => h.offsetWidth && h.getAttribute('data-thread-perm-id') === id), idOf(5));
  await stageIs(page, 'read-split');
  await wait(900);
  check(`${to}: what stands at the right before an email is up beside the list, and with it, is what was approved`, unlike(`${to}, at the right`, [before, await right()]), []);
  keep(`email-up-${to}`, await picture(await stands('ours')));
  await page.keyboard.press('Escape');
  await stageIs(page, 'list-split').catch(() => stageIs(page, 'list'));
  await wait(500);
  check(`${to}: it is all back once the email is closed`, await right(), before);
}

// ---- the menus ----
await toInbox(page);
await page.evaluate(() => void (window.gmail.moves = true));
await tick('ours', 2);
for (const part of ['snooze', 'move', 'more']) {
  const button = page.locator(`#tidings-list [data-tidings-bar="${part}"]`);
  const at = await button.boundingBox();
  const up = () => page.evaluate(() => [...document.querySelectorAll('body > div.J-M')].filter((m) => m.offsetWidth && +getComputedStyle(m).opacity).map((m) => m.getBoundingClientRect()).map((r) => [Math.round(r.left), Math.round(r.top)]));
  await button.click();
  await wait(700);
  check(`the menu of ${part} begins where the button ends`, await up(), [[Math.round(at.x), Math.round(at.y + at.height)]]);
  await button.click();
  await wait(700);
  check(`and a second press closes that of ${part}`, await up(), []);
}
report(b.errs);
await b.close();

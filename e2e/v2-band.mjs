// The band over our list in the new structure stands and looks as Gmail's own toolbar does in the structure in use, on
// every kind of screen: the same mail is opened in both, in the same window on the same page (e2e/lib/v2.mjs), and the
// place of each button in the band, its words, what Tab comes to and the picture of it are held against each other.
// - Home, a bundle, "View all" of it and a bundle with nothing in it, with nothing ticked, in the light and in the dark
//   theme. (Of the last one not the two arrows: what stands there in Gmail over a search that found nothing was not looked up.)
// - With one row ticked, with three and with all of them, on each of these: held against Gmail's own over its whole inbox.
//   (The stand-in's lists of a search, which the bundles of the structure in use are, take no ticks.)
// - With an email up beside the list the count and the button for the split layout stay over the whole inbox. In a bundle
//   and on Home they are out of sight, and back once it is closed.
// - The menus of Gmail's own begin right where our button ends.
// How it looks under the mouse, and what a click on each button does, is in e2e/v2-toolbar.mjs. Which buttons go first in a
// narrow list is in lib/engine/bar.test.ts.
// node e2e/v2-band.mjs <extension dir> <not used> <out dir>
import { barLook } from './lib/bar.mjs';
import { decodePng } from './lib/frames.mjs';
import { DARK } from './lib/home.mjs';
import { apart, cutOut, keeper } from './lib/pictures.mjs';
import { ACCOUNT, begun, check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, stageIs, switchTab, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const keep = keeper(process.argv[4]);
const wait = (ms) => page.waitForTimeout(ms);
// (So wide that there is room for every button with rows ticked: Gmail's own toolbar runs over where there is not, and ours leaves some out.)
await page.setViewportSize({ width: 1500, height: 800 });
const N = 9;
/** Work has all of it, the last two of them out of the inbox. Every second one is important. */
const MAILS = Array.from({ length: N }, (_, i) => mail(N - i, { unread: (N - i) % 3 === 0, important: (N - i) % 2 === 1, inbox: i < N - 2, labels: ['Work'], trash: false }));
await b.keep('settings:' + ACCOUNT, { pinned: ['Work', 'Bare'] });

/** The room the structure in use gives Gmail's toolbar in a bundle (lib/gmail-dom/skin.ts), for Gmail's whole inbox, which it leaves alone. */
const ROOM = 'div[role="main"] div.G-atb { height: auto !important; padding: 2px 24px 16px !important; }';
const ROOT = { 0: 'div[role="main"] div.G-atb', 1: '#tidings-list .tidings-bar div.G-atb' };
const ROWS = { 0: 'div[role="main"] tr.zA', 1: '#tidings-list [data-tidings-row]' };

/** Gmail's page in one structure ('0' the one in use, '1' the new one), its list up. */
async function open(mode, { dark = false, ...setup } = {}) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, mode);
  b.serve((await fakeGmail({ mails: MAILS, labels: ['Bare'], quirks: { bySelf: 0 }, ...setup }, (dark ? DARK : '') + barLook(dark) + (setup.room ? ROOM : '') + 'div.b8 { opacity: 0 !important; }')).replace('<head>', `<head><title>Inbox - ${ACCOUNT} - Gmail</title>`));
  await page.goto(GMAIL + '#inbox');
  if (mode === '1') await begun(page);
  else await until(page, () => document.body.classList.contains('gb-in-bundle') && !!document.querySelector('gmail-bundles-header')?.offsetWidth, null, 30_000);
  await away();
}
const away = async () => {
  await page.mouse.move(2, 2);
  await page.evaluate(() => document.activeElement?.blur());
};
/** One of the screens, by a click in the panel, and "View all" by the last icon of the header. */
async function go(mode, to) {
  const host = mode === '1' ? '#tidings-list > .tidings-head' : 'gmail-bundles-header';
  const key = to === 'home' ? 'home' : to === 'bare' ? 'label:Bare' : 'label:Work';
  if (mode === '1') await clickBundle(page, key);
  else await page.evaluate((key) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((r) => (key === 'home' ? !r.dataset.key || r.dataset.key === 'home' : r.dataset.key === key)).click(), key);
  await wait(mode === '1' ? 400 : 1300);
  await atRest(mode);
  if (to === 'all') {
    await page.evaluate((h) => [...document.querySelector(h).shadowRoot.querySelectorAll('.bh-acts > button')].at(-1).click(), host);
    await until(page, ([rows, n]) => [...document.querySelectorAll(rows)].filter((r) => r.offsetWidth).length === n, [ROWS[mode], N]);
    await wait(mode === '1' ? 500 : 1300);
    await atRest(mode);
  }
  // (The count comes a moment after the rows there.)
  if (mode === '0') await wait(400);
  await away();
}
/** The band can be seen. (The structure in use lays a picture of the list before over a new one until that is there, and grey shapes over Home as a tab starts.) */
const atRest = (mode) => until(page, (root) => !document.querySelector('.gb-skel') && [...document.querySelectorAll(root)].some((bar) => bar.offsetWidth && bar.querySelector('.T-Pm').checkVisibility({ opacityProperty: true, visibilityProperty: true })), ROOT[mode]);
/** The whole inbox as Gmail has it, by a click in Gmail's menu. */
async function gmailsInbox() {
  const at = await page.locator('div.aeN a[href$="#inbox"]').boundingBox();
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await until(page, () => location.hash === '#inbox' && !document.body.classList.contains('gb-in-bundle') && [...document.querySelectorAll('div[role="main"] tr.zA')].some((r) => r.offsetWidth));
  await wait(700);
  await away();
}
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
    const place = (e) => {
      const r = e.getBoundingClientRect();
      return [r.left - at.left, r.top - at.top, r.width, r.height].map((v) => Math.round(v * 10) / 10).join(' ');
    };
    const all = [...bar.querySelectorAll('.T-I, a.d-Na-JX-I')].filter(seen);
    const count = bar.querySelector('.Dj');
    return {
      band: [at.left, at.top, at.width].map(Math.round),
      buttons: all.map((e) => [e.getAttribute('data-tooltip') || e.title, place(e)].join(': ')),
      count: count && seen(count) ? count.textContent.trim().replace(/\s+/g, ' ') : null,
      tab: all.filter((e) => e.getAttribute('tabindex') === '0' && e.getAttribute('aria-disabled') !== 'true').map((e) => e.getAttribute('data-tooltip') || e.title),
      box: [...(bar.querySelector('[role="checkbox"]')?.classList ?? [])].sort().join(' ') + ' ' + bar.querySelector('[role="checkbox"]')?.getAttribute('aria-checked'),
    };
  }, ROOT[mode]);
async function picture({ band: [left, top, width] }) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return cutOut(decodePng(await page.screenshot()), left, top, width, 38);
}

/** Only what stands at the left: what is about ticked rows. */
const leftOf = (what) => ({ ...what, count: null, band: null, buttons: what.buttons.filter((b) => !RIGHT.test(b)), tab: what.tab.filter((b) => !RIGHT.test(b)) });
const RIGHT = /^(Newer|Older|Toggle split pane mode|:|Input tools|Select input tool|$)/;
const seen = {};
const see = async (mode, name) => {
  const what = await stands(mode);
  seen[mode + name] = { what, look: await picture(what) };
};
const TICKS = [[1, 'one ticked'], [3, 'three ticked'], [Infinity, 'all ticked']];
const SCREENS = ['home', 'work', 'all', 'bare'];
for (const dark of [false, true]) {
  const theme = dark ? 'dark' : 'light';
  for (const mode of ['0', '1']) {
    await open(mode, { dark, room: mode === '0' });
    for (const to of SCREENS) {
      await go(mode, to);
      await see(mode, to);
      if (mode === '0' || to === 'bare') continue;
      for (const [n, says] of TICKS) {
        await tick(mode, n);
        await see(mode, `${to}, ${says}`);
        await tick(mode, n);
      }
    }
    if (mode === '1') continue;
    await gmailsInbox();
    for (const [n, says] of TICKS) {
      await tick(mode, n);
      await see(mode, says);
      await tick(mode, n);
    }
  }
  const same = (name, was, is, only = (x) => x, but = []) => {
    check(`${theme}, ${name}: what stands there`, only(is.what), only(was.what));
    check(`${theme}, ${name}: it looks the same`, apart(was.look, is.look, but), '');
    keep(`${theme}-${name}-in-use`, was.look);
    keep(`${theme}-${name}`, is.look);
  };
  const w = seen['1home'].look.width;
  for (const to of SCREENS) {
    const arrows = (what) => ({ ...what, buttons: what.buttons.filter((b) => !/^(Newer|Older)/.test(b)), tab: what.tab.filter((b) => b !== 'Older') });
    if (to === 'bare') same(to, seen['0bare'], seen['1bare'], arrows, [[w - 292, 0, w - 192, 38]]);
    else same(to, seen['0' + to], seen['1' + to]);
    // (The band of Gmail's whole inbox begins higher up, at the card's edge: with a round corner.)
    if (to !== 'bare') for (const [, says] of TICKS) same(`${to}, ${says}`, seen['0' + says], seen[`1${to}, ${says}`], leftOf, [[0, 0, 16, 16], [w - 364, 0, w, 38]]);
  }
}

// ---- with an email up beside the list ----
/** What stands at the right of the band and can be seen. */
const right = async (mode) => {
  const { count, buttons } = await stands(mode);
  return [count, ...buttons.map((x) => x.split(':')[0]).filter((x) => RIGHT.test(x))].filter(Boolean);
};
const beside = {};
for (const mode of ['0', '1']) {
  await open(mode, { split: true });
  for (const to of ['work', 'home', 'inbox']) {
    if (to !== 'inbox') await go(mode, to);
    else if (mode === '1') await toInbox(page);
    else await gmailsInbox();
    const before = await right(mode);
    if (mode === '0') await wait(1200);
    const at = await page.evaluate(([rows, id]) => {
      const row = [...document.querySelectorAll(rows)].filter((r) => !r.closest('#gb-snap')).find((r) => r.offsetWidth && (r.getAttribute('data-tidings-row') === id || r.querySelector(`[data-thread-id="#${id}"]`)));
      const r = row.querySelector('.bog').getBoundingClientRect();
      return [r.left + 10, r.top + r.height / 2];
    }, [ROWS[mode], idOf(5)]);
    await page.mouse.click(...at);
    await until(page, (id) => [...document.querySelectorAll('div[role="main"] h2.hP')].some((h) => h.offsetWidth && h.getAttribute('data-thread-perm-id') === id), idOf(5));
    if (mode === '1') await stageIs(page, 'read-split');
    await wait(900);
    const during = await right(mode);
    if (mode === '1') keep(`email-up-${to}`, await picture(await stands(mode)));
    (beside[to] ??= {})[mode] = [before, during];
    if (mode === '0') continue;
    await page.keyboard.press('Escape');
    await stageIs(page, 'list-split').catch(() => stageIs(page, 'list'));
    await wait(500);
    check(`${to}: it is all back once the email is closed`, await right(mode), before);
  }
}
for (const [to, { 0: was, 1: is }] of Object.entries(beside)) check(`${to}: what stands at the right before an email is up beside the list, and with it`, is, was);

// ---- the menus ----
await toInbox(page);
await page.evaluate(() => void (window.gmail.moves = true));
await tick('1', 2);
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

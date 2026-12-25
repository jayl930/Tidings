// What the two scripts share that label mail in the new structure: e2e/v2-label.mjs (from our list) and
// e2e/v2-label-email.mjs (on the email being read). A tab on the stand-in of the unit tests, filmed from the start, with
// Gmail's label menu in magenta and its notices in cyan, so that any painted frame says whether one of them is in it; and
// what the mailbox has to come to, with nothing of how it was done seen on the way.
import { check, clock, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, listen, mail, switchTab, times, toInbox, told, until } from './v2.mjs';
import { record } from './frames.mjs';

export const b = await launch(process.argv[2]);
export const page = await b.ctx.newPage();
const HAVE = { 8: ['Alpha'], 6: ['Beta'], 2: ['Alpha', 'Beta'], 1: ['Old/Drafts'] };
const MAILS = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(n, { unread: false, labels: HAVE[n] ?? [] }));
export const ALL = MAILS.map((m) => m.id);
export const but = (...ns) => ALL.filter((id) => !ns.map(idOf).includes(id));
const COLORS = `
div.J-M { background: rgb(255, 0, 255) !important; }
div.b8.bAp div.vh { background: rgb(0, 255, 255) !important; }
`;

/** Gmail's mailbox, newest first: each conversation by its number, with its labels; what is out of the inbox in brackets. `but`: those that are not as they were. */
export const box = (changed = {}) => [8, 7, 6, 5, 4, 3, 2, 1].map((n) => changed[n] ?? [n, ...(HAVE[n] ? [HAVE[n].join('+')] : [])].join(' ')).join(', ');
/** (Run in the page.) */
export const boxNow = () =>
  window.gmail.order
    .map((id) => window.gmail.box.get(id))
    .map((f) => {
      const says = [Number(f.id.slice(9)) - 1000, ...(f.labels.length ? [f.labels.join('+')] : [])].join(' ');
      return f.inbox ? says : `(${says})`;
    })
    .join(', ');
const LOG = `window.__log ??= { heard: [], filter: [], menus: 0, presses: 0 }`;

export let film;
/** A tab on Gmail's page with these settings, switched to the new structure, our list up and the inbox read. */
export async function open(setup) {
  await film?.stop();
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, ...setup }, COLORS));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await page.evaluate((log) => {
    new Function(log)();
    // The keys Gmail gets to hear, the user's keys that go to its filter box, the presses on its Labels button, and its label menus in sight at any frame.
    document.addEventListener('keydown', (e) => e.isTrusted && window.__log.heard.push(e.key));
    window.addEventListener('keydown', (e) => e.isTrusted && document.activeElement?.matches('input.bqf') && window.__log.filter.push(e.key), true);
    document.addEventListener('mousedown', (e) => e.target.closest?.('.mw') && window.__log.presses++, true);
    window.__menus = () => [...document.querySelectorAll('div.J-M:not(.aX2)')].filter((menu) => getComputedStyle(menu).display !== 'none' && getComputedStyle(menu).visibility !== 'hidden').length;
    const look = () => {
      if (window.__menus()) window.__log.menus++;
      requestAnimationFrame(look);
    };
    look();
  }, LOG);
  film = await record(page);
  await settled();
  await film.now();
  film.cut();
}
/** What has the browser's focus. */
export const focused = () => page.evaluate(() => [document.activeElement?.localName, document.activeElement?.className, document.activeElement?.getAttribute('title')].join(' '));
export const press = async (...keys) => {
  for (const k of keys) await page.keyboard.press(k);
};
/** The user picks a label, typed at the speed of somebody who types fast, and leaves the picker open. */
export async function byHand(what, ...letters) {
  await listen(page);
  await page.evaluate(() => void (window.__log.presses = 0));
  for (const k of ['l', ...letters]) {
    await press(k);
    await page.waitForTimeout(100);
  }
  const at = await clock(page);
  await press('Enter');
  await until(page, () => window.__told.length > 0);
  times(`${what}, from the Enter`, at, await told(page));
  check(`${what}: Gmail's Labels button was pressed once to read the labels, and once for this one`, await page.evaluate(() => window.__log.presses), 2);
}
/** Everything asked of Gmail has been answered. */
export const settled = () => page.waitForTimeout(2600);
export const chips = (id) => page.evaluate((want) => [...(document.querySelector(`#tidings-list [data-tidings-row="${want}"]`)?.querySelectorAll('.ar .at, .at') ?? [])].map((el) => el.getAttribute('title')).filter((t, i, all) => t && all.indexOf(t) === i), id);
export const isUp = () => page.evaluate(() => !!document.getElementById('tidings-picker'));
export const emailIs = (id) => until(page, (want) => window.gmail.opened === want && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === want, id);

/** How many of these frames have the colour in them: magenta (Gmail's menu), cyan (its notice), also under the picker's dim. */
export const magenta = ([r, g, b]) => r - g > 110 && b - g > 110;
export const cyan = ([r, g, b]) => g - r > 110 && b - r > 110;
export const withColor = (frames, is) =>
  frames.filter((png) => {
    let n = 0;
    for (let i = 0; i < png.data.length && n < 200; i += 4 * png.channels) if (is(png.data.subarray(i, i + 3))) n++;
    return n >= 200;
  }).length;

/** Gmail's mailbox comes to be `want` (within `ms`), and stays so; and nothing of how it was done was seen (in `frames` either, those cut before) or is left. */
export async function comesTo(what, want, { frames = [], ms = 20_000 } = {}) {
  await until(page, new Function('want', `return (${boxNow})() === want`), want, ms).catch(() => {});
  await settled();
  await film.now();
  const all = [...frames, ...film.cut()];
  check(`${what}: Gmail has it so`, await page.evaluate(boxNow), want);
  check(`${what}: frames were seen, none of them with Gmail's label menu`, [all.length > 3, withColor(all, magenta), await page.evaluate(() => window.__log.menus)], [true, 0, 0]);
  check(
    `${what}: nothing else was pressed, no key went to Gmail or its filter box, no tick is left, and no menu is in sight or open`,
    await page.evaluate(() => [window.gmail.outOfSight, window.__log.heard.splice(0), window.__log.filter, window.gmail.ticks(), window.__menus(), document.querySelectorAll('.mw[aria-expanded="true"]').length, document.documentElement.hasAttribute('data-tidings-menu')]),
    [[], [], [], [], 0, 0, false],
  );
}
export const didSince = (n) => page.evaluate((from) => window.gmail.did.slice(from).map((d) => [d.op.type, ...(d.op.type === 'label' ? [d.op.label, d.op.on] : []), ...d.ids.map((id) => Number(id.slice(9)) - 1000)]), n);
export const didNow = () => page.evaluate(() => window.gmail.did.length);

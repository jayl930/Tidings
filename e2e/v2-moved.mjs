// The user who is there already, on the day everybody gets the new structure (e2e/lib/day.mjs): everything they set and
// everything that was written down for them comes from the structure before it, written by that structure itself in this
// browser, and the next tab, in which nobody asked for anything, honours all of it.
// - Set in Gmail: two bundles pinned with p, in that order, the panel made wider by its edge. Set on the options page: a
//   label hidden, the empty pane kept, a section of Home added, a key turned off. The panel is as wide from its first frame.
// - A tab that was open all along goes on with the structure before, and the two follow each other: what is pinned, whether
//   the panel is folded, and the switch of bundles. Loaded again it runs the new one too.
// - What only the structure before knows of the settings is not lost by what the new one writes.
// - Bundles switched off in the old tab: the next one is plain Gmail, and has all of it once they are switched on.
// (How either reads what is kept, value by value: lib/app/stored.test.ts. The notes in the site's storage: notesBoth.test.ts.
// The label log: labelLogBoth.test.ts.)
import { dayBuild } from './lib/day.mjs';
import { ACCOUNT, check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, panel, report, stageIs, switchTab, until } from './lib/v2.mjs';

const TINTS = { Work: ['rgb(22, 167, 101)', 'rgb(255, 255, 255)'], News: ['rgb(255, 173, 70)', 'rgb(0, 0, 0)'], Pay: ['rgb(164, 121, 226)', 'rgb(255, 255, 255)'] };
const mine = (...labels) => ({ labels, labelColors: Object.fromEntries(labels.filter((l) => TINTS[l]).map((l) => [l, TINTS[l][0]])), unread: false });
const MAILS = [mail(9, { ...mine('Work'), starred: true }), mail(8, mine('News')), mail(7, mine('Work')), mail(6, mine('Ads')), mail(5, mine('News')), mail(4, mine('Pay')), mail(3, { ...mine(), important: true }), mail(2, mine('Clients/Acme')), mail(1, mine())];
const gmail = await fakeGmail({ mails: MAILS, tints: TINTS, split: true, account: ACCOUNT, bar: true, title: `Inbox (0) - ${ACCOUNT} - Gmail`, quirks: { bySelf: 0 } });
const b = await launch(dayBuild());
b.serve(gmail);

/** A tab: of the structure before ('0'), or as nobody asks (null). */
async function tab(which) {
  const page = await b.ctx.newPage();
  await page.goto(ELSEWHERE);
  await switchTab(page, which);
  await page.goto(GMAIL + '#inbox');
  return page;
}
/** The panel of the structure before, as `panel` has ours: its entries, how wide it is. */
const theirs = (page) =>
  page.evaluate(() => {
    const root = document.querySelector('gmail-bundles-panel')?.shadowRoot;
    const color = (r) => (r.querySelector('.sq') ? getComputedStyle(r.querySelector('.sq')).backgroundColor : null);
    return {
      rows: [...(root?.querySelectorAll('.bun:not(.leaving)') ?? [])].map((r) => ({ name: r.querySelector('.name')?.textContent ?? null, count: r.querySelector('.c')?.textContent ?? null, color: color(r) })),
      width: Math.round(root?.querySelector('aside')?.getBoundingClientRect().width ?? 0),
    };
  });
const short = (rows) => rows.map((r) => [r.name, r.count, r.color].join(' '));
const wide = async (page) => Math.round((await page.evaluate(() => document.getElementById('tidings-panel')?.getBoundingClientRect().width)) ?? 0);
const oldUp = (page) => until(page, () => document.querySelector('gmail-bundles-panel')?.shadowRoot?.querySelector('.bun'));
const sw = async () => b.ctx.serviceWorkers()[0] ?? (await b.ctx.waitForEvent('serviceworker'));
const kept = async (area, key) => (await sw()).evaluate(async ([a, k]) => (await chrome.storage[a].get(k))[k] ?? null, [area, key]);
/** Until what is kept there under `key` is as `test` has it: what it is then. (Kept is a moment later than set, and how long that takes is the machine's to say.) */
const keptOnce = async (area, key, test) => {
  for (const end = Date.now() + 15_000; ; await new Promise((r) => setTimeout(r, 50))) {
    const now = await kept(area, key);
    if (now && test(now)) return now;
    if (Date.now() > end) throw new Error(`waited 15 s in vain for ${key} to be kept as ${test}: ${JSON.stringify(now)}`);
  }
};
const press = async (page, ...keys) => {
  for (const key of keys) {
    await page.keyboard.press(key);
    await page.waitForTimeout(200);
  }
};
const click = (page, name) =>
  page.evaluate((n) => {
    const root = (document.querySelector('gmail-bundles-panel') ?? document.getElementById('tidings-panel')).shadowRoot;
    [...root.querySelectorAll('.bun')].find((r) => r.querySelector('.name')?.textContent === n).click();
  }, name);

/** The options page, on a section of it. */
const options = await b.ctx.newPage();
const section = async (id) => {
  if (!options.url().includes('/options.html')) await options.goto(`chrome-extension://${new URL((await sw()).url()).host}/options.html`);
  await options.evaluate((h) => void (location.hash = h), id);
  await options.reload();
  await options.locator('main section').waitFor();
};
const line = (text) => options.locator('label.row', { hasText: text });

// ---- what the user of the structure before does ----
const old = await tab('0');
await oldUp(old);
await old.waitForTimeout(2500);
for (const name of ['Pay', 'News']) {
  await click(old, name);
  await old.waitForTimeout(600);
  await press(old, 'ArrowLeft', 'p', 'ArrowRight');
}
await old.waitForTimeout(500);
const edge = await old.evaluate(() => {
  const r = document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.resize').getBoundingClientRect();
  return [r.left + r.width / 2, r.top + 200];
});
await old.mouse.move(...edge);
await old.mouse.down();
for (const by of [30, 56]) await old.mouse.move(edge[0] + by, edge[1], { steps: 4 });
await until(old, () => Math.round(document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('aside').getBoundingClientRect().width) === 320);
await old.mouse.up();
await old.waitForTimeout(800);
await section('bundles');
await options.getByLabel('Hide a label').selectOption('Ads');
await section('home');
// (One thing after the other, each once the one before is kept, as a user does it. All at once and with the CPU slowed down, the
// third section was never kept as it was set. Read in the code, not watched: the page takes what comes back from the storage for
// the newest there is, and that can be the change before the last.)
const SETTINGS = 'settings:' + ACCOUNT;
const third = (is) => keptOnce('sync', SETTINGS, (s) => is(s.home?.[2] ?? {}));
await options.getByRole('button', { name: 'Add section' }).click();
await third((h) => h.name === 'New section');
await options.waitForTimeout(300);
await options.locator('.items.home li').nth(2).locator('.name').fill('Money');
await options.locator('.items.home li').nth(2).locator('.name').blur();
await third((h) => h.name === 'Money');
await options.waitForTimeout(300);
await options.locator('.items.home li').nth(2).locator('.q').fill('label:Pay');
await options.locator('.items.home li').nth(2).locator('.q').blur();
await third((h) => h.query === 'label:Pay');
await section('general');
await line('Hide the reading pane').click();
await section('keys');
await options.getByLabel('Pin on').click();
// (Not before all of it is kept: what is written down next has the rest of the settings with it, as they are at that moment.)
await keptOnce('sync', SETTINGS, (s) => s.home?.[2]?.query === 'label:Pay' && s.home[2].name === 'Money' && s.hidden?.includes('Ads'));
await keptOnce('sync', 'prefs', (p) => p.keysOff?.includes('pin') && p.hideEmptyPane === false);
// (Something the structure before kept once, and that the new one has no use for: it stays where it is.)
await (await sw()).evaluate(async (k) => {
  const all = (await chrome.storage.sync.get(k))[k];
  await chrome.storage.sync.set({ [k]: { ...all, include: { News: [{ id: 'thread-f:1', subject: 'Kept' }] } } });
}, SETTINGS);
await keptOnce('sync', SETTINGS, (s) => s.include?.News && s.home.length === 3);
await old.bringToFront();
// (It counts what is on its Home as it shows it. Home is the search for what the tab knows of the sections as it is clicked, and
// it hears of a new one some time after that is kept: clicked before, it stays at the two. So it is clicked until it has all.)
for (let n = 0; n < 10; n++) {
  await click(old, 'Home');
  if (await old.waitForFunction(() => /label(:|%3A)Pay/i.test(location.hash), null, { timeout: 1500, polling: 20 }).then(() => true, () => false)) break;
  await click(old, 'News');
  await old.waitForTimeout(300);
}
await until(old, () => /3/.test(document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun .c')?.textContent ?? ''));
const set = await kept('sync', 'settings:' + ACCOUNT);
check('the structure before keeps what was set', [set.pinned, set.hidden, set.home.map((h) => h.query), (await kept('sync', 'prefs')).width], [['Pay', 'News'], ['Ads'], ['is:starred', 'is:important in:inbox', 'label:Pay'], 320]);
await until(old, () => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun .sq')].every((x) => getComputedStyle(x).backgroundColor !== 'rgba(0, 0, 0, 0)'));
const was = await theirs(old);
const slot = await old.evaluate(() => JSON.parse(localStorage.getItem('gb-slot')).w);

// ---- the next tab, in which nobody asks ----
let page = await b.ctx.newPage();
await page.addInitScript(() => {
  // How wide the panel is in the first frame it is in.
  const look = () => {
    const el = document.getElementById('tidings-panel');
    if (!el) return void requestAnimationFrame(look);
    window.__first = Math.round(el.getBoundingClientRect().width);
  };
  requestAnimationFrame(look);
});
await page.goto(GMAIL + '#inbox');
await stageIs(page, 'list-split'); // (The empty pane is on show, as the user wants it.)
await until(page, () => /3/.test(document.getElementById('tidings-panel').shadowRoot.querySelector('[data-key="home"] .c')?.textContent ?? ''));
check('the same bundles in the same order, with their counts and colours', short((await panel(page)).rows), short(was.rows));
check('as wide as it was made, from the first frame on', [await page.evaluate(() => window.__first), await wide(page)], [slot, was.width]);
await until(page, () => [...document.querySelectorAll('#tidings-list .tidings-card')].map((c) => c.textContent).join() === 'Starred1,Important1,Money1'); // (The one that was added is the last.)
await click(page, 'Work');
await page.waitForTimeout(400);
await press(page, 'ArrowLeft', 'p');
await page.waitForTimeout(600);
check('the key that was turned off does nothing', (await kept('sync', 'settings:' + ACCOUNT)).pinned, ['Pay', 'News']);

// ---- both open ----
await section('keys');
await options.getByLabel('Pin on').click();
await keptOnce('sync', 'prefs', (p) => !p.keysOff?.includes('pin'));
await options.waitForTimeout(600); // (The tab hears of it after that.)
await page.bringToFront();
await press(page, 'p');
const after = await keptOnce('sync', SETTINGS, (s) => s.pinned.length === 3);
check('turned on again it pins, and nothing else in the settings is lost', [after.pinned, after.hidden, after.home.length, after.include], [['Pay', 'News', 'Work'], ['Ads'], 3, { News: [{ id: 'thread-f:1', subject: 'Kept' }] }]);
await until(old, () => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun .name')].slice(0, 4).map((x) => x.textContent).join() === 'Home,Pay,News,Work');
await press(page, '\\');
await until(page, () => document.documentElement.getAttribute('data-tidings-panel') === 'rail');
await old.bringToFront();
await until(old, () => Math.round(document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('aside').getBoundingClientRect().width) === 64);
await press(old, '\\');
await page.bringToFront();
await until(page, () => document.documentElement.getAttribute('data-tidings-panel') === 'wide');
await until(page, () => Math.round(document.getElementById('tidings-panel').getBoundingClientRect().width) === 320); // (As wide as before it was folded.)

// ---- bundles off ----
await old.bringToFront();
await press(old, 'Shift+Backslash');
await until(old, () => !document.querySelector('gmail-bundles-panel')?.shadowRoot?.querySelector('.bun'));
await page.bringToFront();
await until(page, () => !document.getElementById('tidings-panel') && !document.documentElement.hasAttribute('data-tidings-stage'));
await page.close();
page = await b.ctx.newPage();
await page.goto(GMAIL + '#inbox');
await until(page, () => document.querySelectorAll('div[role="main"] tr.zA').length === 9);
await page.waitForTimeout(1000);
check('switched off in the old tab, the next one is plain Gmail', await page.evaluate(() => [!!document.getElementById('tidings-panel'), !!document.querySelector('gmail-bundles-panel'), document.documentElement.hasAttribute('data-tidings-stage')]), [false, false, false]);
await press(page, 'Shift+Backslash');
await stageIs(page, 'list-split');
await until(page, () => document.getElementById('tidings-panel').shadowRoot.querySelectorAll('.bun .c').length === 6);
check('switched on, all of it is there', [(await panel(page)).rows.map((r) => r.name), await wide(page)], [['Home', 'Pay', 'News', 'Work', 'Acme', 'No label'], 320]);

// ---- the old tab, loaded again ----
await old.bringToFront();
await oldUp(old);
await switchTab(old, null);
await old.goto(ELSEWHERE);
await old.goto(GMAIL + '#inbox');
await stageIs(old, 'list-split');
check('the tab that was open all along runs the new one once it is loaded again', await old.evaluate(() => [!!document.getElementById('tidings-panel'), !!document.querySelector('gmail-bundles-panel')]), [true, false]);

report(b.errs);
await b.close();

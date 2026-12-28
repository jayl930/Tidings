// The options page beside a tab of the new structure (lib/app/options.test.ts and its neighbours have the rules), in a
// real browser with the extension loaded and the tab switched, Gmail's page being the stand-in of the unit tests in a
// real tab (e2e/lib/v2.mjs).
// - the tab keeps the inbox's title while Gmail is somewhere behind our list;
// - "Settings" in the panel's menu opens the options page on this tab's account;
// - what is changed there shows in the tab at once (each option: lib/app/options.test.ts);
// - the label log's page shows a change made with the label picker;
// - with Gmail's keyboard shortcuts off the panel says so, in the words, the look and the place of the structure in
//   use (options-keys-old.png and options-keys-new.png, in the folder given as the last argument); its button turns
//   them on in Gmail's settings, and the list is back;
// - "Sort existing mail" lists Gmail's filters and runs the chosen ones in the tab, which is where it was after each:
//   the same bundle, the same row under the cursor, no step more in its history.
import { ACCOUNT, check, fakeGmail, GMAIL, idOf, launch, mail, panel, report, sight, stageIs, switchTab, until } from './lib/v2.mjs';

const [ext, , out = '/tmp'] = process.argv.slice(2);
const b = await launch(ext);
const MAILS = [mail(9, { labels: ['Work'], starred: true }), mail(8, { labels: ['News'], unread: false }), mail(7, { labels: ['Work'], unread: false }), mail(6, { unread: false }), mail(5, { labels: ['News'], unread: false }), mail(4, { labels: ['Pay'], unread: false })];
const FILTERS = [
  { match: 'from:(someone@example.com)', does: 'Skip Inbox, Apply label "Newsletters"', mails: 1284 },
  { match: 'subject:(Acme)', does: 'Apply label "Customers/Acme"', mails: 342 },
  { match: 'subject:(sale)', does: 'Delete it', mails: 2031 },
];
const page = await b.ctx.newPage();
/** The tab is loaded afresh. `to`: '1' the new structure, '0' the one in use. */
async function open(setup, to = '1') {
  b.serve(await fakeGmail({ mails: MAILS, ...setup }));
  await page.goto(GMAIL + '#inbox');
  // (A tab younger than two seconds that finds itself switched is begun again by the extension, right into the reload below: lib/app/earlier.ts.)
  await page.waitForFunction(() => performance.now() > 2100);
  await switchTab(page, to);
  await page.reload();
  await page.bringToFront();
}
const own = (host) => page.locator(host);
/** The card at the foot of the panel: its words, how it looks, and how far it stands from the panel's edges. None: null. */
const card = (host, sel) =>
  page.evaluate(([h, s]) => {
    const root = document.querySelector(h)?.shadowRoot;
    const el = root?.querySelector(s);
    if (!el) return null;
    const [r, aside, foot] = [el, root.querySelector('aside'), root.querySelector('.foot')].map((x) => x.getBoundingClientRect());
    const look = (x, names) => names.map((n) => getComputedStyle(x)[n]);
    const button = el.querySelector('button');
    return {
      words: [...el.children].map((x) => x.textContent),
      left: r.left - aside.left,
      right: aside.right - r.right,
      above: foot.top - r.bottom,
      size: [r.width, r.height].map((v) => Math.round(v * 10) / 10),
      look: look(el, ['backgroundColor', 'color', 'fontSize', 'fontFamily', 'lineHeight', 'borderRadius', 'boxShadow', 'padding']),
      title: look(el.querySelector('b'), ['color', 'fontSize', 'fontWeight']),
      button: [...look(button, ['backgroundColor', 'color', 'fontSize', 'fontWeight', 'borderRadius', 'padding', 'cursor']), Math.round(button.getBoundingClientRect().height * 10) / 10],
    };
  }, [host, sel]);

// ---- the tab's title ----
// (First of all, in a tab that is new: Home is looked for in Gmail as it comes on screen, and again by the key.)
await open({});
await stageIs(page, 'list');
await page.waitForTimeout(4000);
await page.evaluate(() => {
  window.gmail.titles = true;
  window.gmail.retitle('Inbox (1) - someone@example.com - Gmail');
  window.__titles = [];
  new MutationObserver(() => {
    const t = document.title;
    if (window.__titles.at(-1) !== t) window.__titles.push(t);
  }).observe(document.head, { childList: true, subtree: true, characterData: true });
  window.__behind = 0;
  new MutationObserver(() => window.__behind++).observe(document.documentElement, { attributes: true, attributeFilter: ['data-tidings-behind'] });
});
await own('#tidings-panel').locator('[data-key]', { hasText: 'Home' }).click();
await page.keyboard.press('r');
await until(page, () => window.__behind >= 2 && !document.documentElement.hasAttribute('data-tidings-behind'), null, 20000);
await page.waitForTimeout(500);
// (The observer is told after each script is done: a title Gmail wrote that was put right within a frame may be among them.)
check('with a search behind the list the tab ends with the title of the inbox, and has it all along', [await page.title(), (await page.evaluate(() => window.__titles)).filter((t) => !/^Inbox/.test(t)).length <= 1], ['Inbox (1) - someone@example.com - Gmail', true]);

// ---- Gmail's keyboard shortcuts are off ----
await open({ keys: false }, '0');
await until(page, () => !!document.querySelector('gmail-bundles-panel')?.shadowRoot?.querySelector('.keys-off, .shortcuts, [role="status"] button'));
const oldCard = await page.evaluate(() => {
  const el = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('[role="status"]')].find((x) => /shortcuts/.test(x.textContent));
  el.setAttribute('data-card', '');
  return el.className;
});
const was = await card('gmail-bundles-panel', '[data-card]');
await page.screenshot({ path: `${out}/options-keys-old.png` });
await open({ keys: false });
await until(page, () => !!document.getElementById('tidings-panel')?.shadowRoot?.querySelector('.keys-off'));
const now = await card('#tidings-panel', '.keys-off');
await page.screenshot({ path: `${out}/options-keys-new.png` });
check(`with the shortcuts off the panel says so as the structure in use does (its card there: .${oldCard})`, now, was);
await page.keyboard.press('\\');
await until(page, () => document.documentElement.getAttribute('data-tidings-panel') === 'rail');
check('not on the rail', await page.evaluate(() => getComputedStyle(document.getElementById('tidings-panel').shadowRoot.querySelector('.keys-off')).display), 'none');
await page.keyboard.press('\\');
await until(page, () => document.documentElement.getAttribute('data-tidings-panel') === 'wide');
await own('#tidings-panel').locator('.turn-on').click();
await until(page, () => window.gmail.keys);
await stageIs(page, 'list');
check('its button turns them on in the settings, the list is back and the card is gone', [await card('#tidings-panel', '.keys-off'), (await sight(page)).address], [null, 'inbox']);

// ---- the way in ----
await open({ filters: FILTERS });
await stageIs(page, 'list');
await until(page, () => document.querySelectorAll('#tidings-list [data-tidings-row]').length > 0);
await own('#tidings-panel').locator('.foot .dots').click();
const [options] = await Promise.all([b.ctx.waitForEvent('page'), own('#tidings-panel').locator('.menu .mi', { hasText: 'Settings' }).click()]);
await options.waitForLoadState();
await options.waitForSelector('.card section');
check("Settings in the panel's menu opens the options page on this account", [new URL(options.url()).pathname, await options.evaluate(async () => (await chrome.storage.local.get('optionsAccount')).optionsAccount)], ['/options.html', ACCOUNT]);

// ---- what is changed there shows here ----
/** A section of the page, by its name in the address. */
const section = async (id) => {
  await options.evaluate((h) => void (location.hash = h), id);
  await options.waitForTimeout(200);
};
const names = async () => (await panel(page)).rows.map((r) => r.name);
check('the bundles are there', await names(), ['Home', 'Work', 'News', 'Pay', 'No label']);
await section('bundles');
await options.getByLabel(/no label/i).first().click();
await until(page, () => ![...document.getElementById('tidings-panel').shadowRoot.querySelectorAll('.bun .name')].some((x) => x.textContent === 'No label'));
check('"No label" turned off is gone from the panel at once', await names(), ['Home', 'Work', 'News', 'Pay']);

// ---- the label log ----
await page.bringToFront();
await own('#tidings-panel').locator('[data-key]', { hasText: 'News' }).click();
await until(page, (id) => document.querySelector('#tidings-list [data-tidings-row]')?.getAttribute('data-tidings-row') === id, idOf(8));
await page.keyboard.press('l');
await page.keyboard.type('Pay');
await page.keyboard.press('Enter');
await page.keyboard.press('Escape');
await until(page, (id) => window.gmail.box.get(id).labels.includes('Pay'), idOf(8));
await section('log');
await until(options, () => /Subject 8/.test(document.body.textContent));
const entry = await options.evaluate(() => [...document.querySelectorAll('tr, li')].map((x) => x.textContent).filter((t) => /Subject \d/.test(t)));
check('the label log has the change, and that alone', [entry.length, /Pay/.test(entry[0]), /Sender 8/.test(entry[0])], [1, true, true]);

// ---- sort existing mail ----
await page.bringToFront();
await page.keyboard.press('j');
const before = await sight(page);
const stands = async () => {
  const s = await sight(page);
  return { stage: s.stage, rows: s.rows, cursor: s.cursor, address: s.address, steps: s.steps };
};
const wanted = { stage: before.stage, rows: before.rows, cursor: before.cursor, address: 'inbox', steps: before.steps };
/** Our list is on show again with Gmail on its inbox behind it. */
const isBack = () => until(page, () => location.hash === '#inbox' && document.documentElement.getAttribute('data-tidings-stage') === 'list' && document.querySelectorAll('#tidings-list [data-tidings-row]').length > 0);
await section('sort');
await options.waitForSelector('.fl li', { timeout: 15000 });
check("the options page lists Gmail's filters, those that delete turned off", await options.$$eval('.fl li', (ls) => ls.map((l) => [l.querySelector('.m').textContent, l.querySelector('.switch').checked])), FILTERS.map((f, i) => [f.match, i < 2]));
await isBack();
check('the tab is where it was', await stands(), wanted);
await options.click('.btn.filled');
await until(options, () => /^Done\./.test(document.querySelector('.bar .note')?.textContent ?? ''), null, 30000);
check('they ran, and what they did is told', [await options.$$eval('.fl .st', (s) => s.map((x) => x.textContent)), await options.textContent('.bar .note'), await page.evaluate(() => window.gmail.settings.saved)], [['1,284 sorted', '342 sorted', 'Off'], 'Done. 1,626 conversations sorted.', [[0, true], [1, true]]]);
await isBack();
check('the tab is where it was, again', await stands(), wanted);
await page.bringToFront();
await page.keyboard.press('e');
await until(page, (id) => !window.gmail.box.get(id).inbox, before.cursor[0]);
check('and its keys work on', (await sight(page)).rows.includes(before.cursor[0]), false);

report(b.errs);
await b.close();

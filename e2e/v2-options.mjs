// The options page beside a tab of Gmail's (lib/app/options.test.ts and its neighbours have the rules), in a real browser
// with the extension loaded, Gmail's page being the stand-in of the unit tests in a real tab (e2e/lib/v2.mjs).
// - before any Gmail was open it says that there is nothing yet;
// - the tab keeps the inbox's title while Gmail is somewhere behind our list;
// - "Settings" in the panel's menu opens the options page on this tab's account, and goes to the tab that has it once
//   there is one;
// - it knows of one Tidings only: it has no "Version", and no line to use an earlier one. An email is marked read as it
//   opens where nobody ever set it, and the page says so;
// - what is changed there shows in the tab at once (each option: lib/app/options.test.ts); the width is kept once, as the
//   slider is let go of;
// - the label log's page shows a change made with the label picker;
// - with Gmail's keyboard shortcuts off the panel says so, in the approved words, look and place (e2e/lib/approved.mjs;
//   options-keys-new.png, in the folder given as the last argument); its button turns them on in Gmail's settings, and
//   the list is back;
// - "Sort existing mail" lists Gmail's filters and runs the chosen ones in the tab, which is where it was after each:
//   the same bundle, the same row under the cursor, no step more in its history.
import { unlike } from './lib/approved.mjs';
import { ACCOUNT, check, fakeGmail, GMAIL, idOf, launch, mail, panel, report, sight, stageIs, until } from './lib/v2.mjs';

const [ext, , out = '/tmp'] = process.argv.slice(2);
const b = await launch(ext);
const MAILS = [mail(9, { labels: ['Work'], starred: true }), mail(8, { labels: ['News'], unread: false }), mail(7, { labels: ['Work'], unread: false }), mail(6, { unread: false }), mail(5, { labels: ['News'], unread: false }), mail(4, { labels: ['Pay'], unread: false })];
const FILTERS = [
  { match: 'from:(someone@example.com)', does: 'Skip Inbox, Apply label "Newsletters"', mails: 1284 },
  { match: 'subject:(Acme)', does: 'Apply label "Customers/Acme"', mails: 342 },
  { match: 'subject:(sale)', does: 'Delete it', mails: 2031 },
];
const page = await b.ctx.newPage();
/** The tab is loaded afresh. */
async function open(setup) {
  b.serve(await fakeGmail({ mails: MAILS, ...setup }));
  // (By way of an empty page: the one that is left may be on its way through its own history, and that breaks a reload off.)
  await page.goto('about:blank');
  await page.goto(GMAIL + '#inbox');
  await page.bringToFront();
}
const own = (host) => page.locator(host);
/** The card at the foot of the panel: its words, how it looks, and how far it stands from the panel's edges. None: null. */
const card = () =>
  page.evaluate(() => {
    const root = document.getElementById('tidings-panel')?.shadowRoot;
    const el = root?.querySelector('.keys-off');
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
  });

// ---- before any Gmail ----
{
  const sw = b.ctx.serviceWorkers()[0] ?? (await b.ctx.waitForEvent('serviceworker'));
  await page.goto(`chrome-extension://${new URL(sw.url()).host}/options.html`);
  await page.locator('main section').waitFor();
  check('before any Gmail was open the options page says so, and has no line of a version', [await page.locator('h2').allTextContents(), /version/i.test(await page.locator('body').innerText())], [['Nothing here yet'], false]);
}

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
await open({ keys: false });
await until(page, () => !!document.getElementById('tidings-panel')?.shadowRoot?.querySelector('.keys-off'));
const now = await card();
await page.screenshot({ path: `${out}/options-keys-new.png` });
check('with the shortcuts off the panel says so, as it was approved', unlike('the shortcuts are off', now), []);
await page.keyboard.press('\\');
await until(page, () => document.documentElement.getAttribute('data-tidings-panel') === 'rail');
check('not on the rail', await page.evaluate(() => getComputedStyle(document.getElementById('tidings-panel').shadowRoot.querySelector('.keys-off')).display), 'none');
await page.keyboard.press('\\');
await until(page, () => document.documentElement.getAttribute('data-tidings-panel') === 'wide');
await own('#tidings-panel').locator('.turn-on').click();
await until(page, () => window.gmail.keys);
await stageIs(page, 'list');
check('its button turns them on in the settings, the list is back and the card is gone', [await card(), (await sight(page)).address], [null, 'inbox']);

// ---- the way in ----
await open({ filters: FILTERS });
await stageIs(page, 'list');
await until(page, () => document.querySelectorAll('#tidings-list [data-tidings-row]').length > 0);
await own('#tidings-panel').locator('.foot .dots').click();
const [options] = await Promise.all([b.ctx.waitForEvent('page'), own('#tidings-panel').locator('.menu .mi', { hasText: 'Settings' }).click()]);
await options.waitForLoadState();
await options.waitForSelector('.card section');
check("Settings in the panel's menu opens the options page on this account, and it says so", [new URL(options.url()).pathname, await options.evaluate(async () => (await chrome.storage.local.get('optionsAccount')).optionsAccount), await options.locator('.who').textContent()], ['/options.html', ACCOUNT, ACCOUNT]);

{
  const pages = b.ctx.pages().length;
  await page.bringToFront();
  await own('#tidings-panel').locator('.foot .dots').click();
  await own('#tidings-panel').locator('.menu .mi', { hasText: 'Settings' }).click();
  await until(options, () => document.visibilityState === 'visible' && document.hasFocus(), null, 5000).catch(() => {});
  await page.waitForTimeout(1000);
  check('a second time it goes to the tab that has it: there is no other one', [b.ctx.pages().length - pages, b.ctx.pages().filter((p) => p.url().includes('/options.html')).length], [0, 1]);
}

// ---- one Tidings only ----
{
  const said = [];
  for (const id of await options.evaluate(() => [...document.querySelectorAll('.menu a')].map((a) => a.hash.slice(1)))) {
    await options.evaluate((h) => void (location.hash = h), id);
    await options.waitForTimeout(200);
    said.push([await options.locator('main h2').first().textContent(), await options.evaluate(() => [...document.querySelectorAll('h1, h2, h3, h4, label, .lbl, .note')].map((x) => x.textContent).filter((t) => /\bversion\b/i.test(t)))]);
  }
  check('no section has a heading "Version" or a line "Use the earlier version"', [said.length >= 4, said.flatMap(([, words]) => words)], [true, []]);
  await options.evaluate(() => void (location.hash = 'general'));
  check('an email is marked read as it opens where nobody ever set it, and the page says so', await options.locator('label.row', { hasText: 'Mark read as soon' }).locator('input').isChecked(), true);
}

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

// ---- the width, by the mouse ----
await section('general');
await options.bringToFront();
{
  await options.evaluate(() => {
    window.__writes = [];
    chrome.storage.sync.onChanged.addListener((c) => c.prefs && window.__writes.push(c.prefs.newValue.width));
  });
  const slider = options.getByLabel('Panel width');
  await slider.scrollIntoViewIfNeeded();
  const at = await slider.boundingBox();
  const y = at.y + at.height / 2;
  const shown = [];
  await options.mouse.move(at.x + at.width * 0.3, y);
  await options.mouse.down();
  for (const part of [0.4, 0.5, 0.6, 0.7]) {
    await options.mouse.move(at.x + at.width * part, y);
    await options.waitForTimeout(400);
    shown.push(await slider.inputValue());
  }
  const meanwhile = await options.evaluate(() => window.__writes.length);
  await options.mouse.up();
  await until(options, () => window.__writes.length > 0);
  await options.waitForTimeout(500);
  const wide = Number(await slider.inputValue());
  check('the slider for the width goes with the mouse, and is kept once, as it is let go of', [new Set(shown).size, meanwhile, await options.evaluate(() => window.__writes)], [4, 0, [wide]]);
  await page.bringToFront();
  await until(page, (w) => Math.round(document.getElementById('tidings-panel').shadowRoot.querySelector('aside').getBoundingClientRect().width) === w, wide, 5000).catch(() => {});
  check('the panel in the tab is that wide', await page.evaluate(() => Math.round(document.getElementById('tidings-panel').shadowRoot.querySelector('aside').getBoundingClientRect().width)), wide);
}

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
check('they ran, and what they did is told beside their switches, which are off now', [await options.$$eval('.fl li', (ls) => ls.map((l) => [l.querySelector('.st')?.textContent ?? '', l.querySelector('.switch').checked])), await options.isDisabled('.btn.filled'), await options.textContent('.bar .note'), await page.evaluate(() => window.gmail.settings.saved)], [[['1,284 sorted', false], ['342 sorted', false], ['', false]], true, 'Done. 1,626 conversations sorted.', [[0, true], [1, true]]]);
await isBack();
check('the tab is where it was, again', await stands(), wanted);
await page.bringToFront();
await page.keyboard.press('e');
await until(page, (id) => !window.gmail.box.get(id).inbox, before.cursor[0]);
check('and its keys work on', (await sight(page)).rows.includes(before.cursor[0]), false);

report(b.errs);
await b.close();

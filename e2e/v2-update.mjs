// The extension is updated while Gmail is open. The browser puts the new one's scripts into tabs that are loaded from then
// on; one that is open keeps the old ones, cut off from the extension: no storage, no word to the options page.
// Such a tab, of the new structure and of the one before it, goes on as before until it is loaded anew, with no error to be
// seen, neither on the page nor in the console: bundles can be switched off and on in it too, whole each time. "Settings" in
// its menu does nothing: there is no extension left that it could ask.
// (One of the extension's own pages has it loaded again here: for the tab that is the same. In this browser it does not
// come back by itself after that, so each structure has a browser of its own, and the tab loaded anew is not looked at.)
import { check, fakeGmail, GMAIL, idOf, launch, mail, report, sight, stageIs, switchTab, toInbox, until } from './lib/v2.mjs';

const gmail = await fakeGmail({ mails: [6, 5, 4, 3, 2, 1].map((n) => mail(n, { labels: n % 2 ? ['Work'] : ['News'] })), labels: ['Work', 'News', 'Later'], quirks: { bySelf: 0 } });
/** A browser with a tab of that structure ('1' the new one, '0' the one before it), and what is said in its console. */
async function open(which) {
  const b = await launch(process.argv[2]);
  const page = await b.ctx.newPage();
  const loud = [];
  page.on('console', (m) => void (/^(error|warning)$/.test(m.type()) && !/ERR_|Failed to load resource/.test(m.text()) && loud.push(m.text())));
  b.serve(gmail);
  await page.goto(GMAIL + '#inbox');
  await switchTab(page, which);
  await page.reload();
  return { b, page, loud };
}
let { b, page, loud } = await open('1');
const press = async (...keys) => {
  for (const key of keys) {
    await page.keyboard.press(key);
    await page.waitForTimeout(250);
  }
};
/** The extension is there anew, and the tab has not been told: one of its own pages has it loaded again, and closes with it. */
const updated = async () => {
  const id = new URL((b.ctx.serviceWorkers()[0] ?? (await b.ctx.waitForEvent('serviceworker'))).url()).host;
  const own = await b.ctx.newPage();
  await own.goto(`chrome-extension://${id}/options.html`);
  const gone = own.waitForEvent('close');
  await own.evaluate(() => void setTimeout(() => chrome.runtime.reload(), 50));
  await gone;
  await page.bringToFront();
  await page.waitForTimeout(1500);
};
const box = () => page.evaluate(() => window.gmail.order.filter((id) => window.gmail.box.get(id).inbox));
const stars = () => page.evaluate(() => [...window.gmail.box].filter(([, f]) => f.starred).map(([id]) => id));

// ---- the new structure ----
await stageIs(page, 'list');
await toInbox(page);
await page.waitForTimeout(1500);
await updated();
check('after the update our list stands as it did', (await sight(page)).rows, [6, 5, 4, 3, 2, 1].map(idOf));
await press('j', 'e');
await until(page, () => window.gmail.order.filter((id) => window.gmail.box.get(id).inbox).length === 5);
check('e archives, and the cursor goes on', [(await box()).includes(idOf(5)), (await sight(page)).cursor], [false, [idOf(4)]]);
await press('z');
await until(page, () => window.gmail.order.filter((id) => window.gmail.box.get(id).inbox).length === 6);
await press('s');
await page.waitForTimeout(800);
check('s stars', (await stars()).length, 1);
await press('Enter');
await until(page, () => !!window.gmail.opened);
await press('j', 'Escape');
await stageIs(page, 'list');
// What the tab would keep, or ask the extension for: a label for the log, the panel folded, a bundle pinned, the settings, the switch.
await press('l', 'w', 'o', 'r', 'Enter', 'Escape', '\\', '\\', 'ArrowLeft', 'j', 'p', 'p', 'Escape');
await page.locator('#tidings-panel').locator('button[aria-label="More"]').click();
await page.locator('#tidings-panel').locator('[role="menuitem"]', { hasText: 'Settings' }).click();
await page.waitForTimeout(500);
await press('Escape', 'Shift+Backslash');
await until(page, () => !document.getElementById('tidings-list'));
check('bundles off: nothing of ours is left in the tab', await page.evaluate(() => [document.documentElement.getAttribute('data-tidings-stage'), !!document.getElementById('tidings-panel')]), [null, false]);
await press('Shift+Backslash');
await stageIs(page, 'list');
await toInbox(page);
check('bundles go off and on again', (await sight(page)).rows, [6, 5, 4, 3, 2, 1].map(idOf));
check('nothing is said in the console', loud, []);
const wrong = [...b.errs];
await b.ctx.close();

// ---- the one before it ----
({ b, page, loud } = await open('0'));
await until(page, () => document.querySelector('gmail-bundles-panel')?.shadowRoot?.querySelector('.bun'));
await page.waitForTimeout(2500);
await press('ArrowLeft', 'j', 'ArrowRight');
await until(page, () => document.querySelectorAll('div[role="main"] tr.zA').length === 3);
loud.length = 0;
await updated();
const subjects = () => page.evaluate(() => [...document.querySelectorAll('div[role="main"] tr.zA .bog')].map((el) => el.textContent.trim()));
check('the structure before it stands as it did after the update', await subjects(), ['Subject 6', 'Subject 4', 'Subject 2']);
// (Its e is not looked at: this stand-in does not do what it takes, with or without an update.)
await press('ArrowLeft', 'j', 'ArrowRight');
await until(page, () => /Subject 5/.test(document.querySelector('div[role="main"] tr.zA .bog')?.textContent ?? ''));
check('its panel goes to the next bundle', await subjects(), ['Subject 5', 'Subject 3', 'Subject 1']);
await press('Shift+Backslash');
await page.waitForTimeout(500);
check('bundles off there: its panel is gone', await page.evaluate(() => !!document.querySelector('gmail-bundles-panel')?.shadowRoot?.querySelector('.bun')), false);
check('nothing is said in the console there', loud, []);

report([...wrong, ...b.errs]);
await b.close();

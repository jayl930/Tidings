// The rest of the options page, one control after the other, beside a tab of Gmail's (e2e/lib/optioned.mjs; the first
// part: v2-every-option.mjs):
// - every key that can be turned off does nothing then, and what it says once it is on again;
// - the label log: what is written down, and what is not, and that it can be cleared under an open tab;
// - the settings go into a file, back to the first ones, and in again from the file, the same one twice.
import fs from 'node:fs';
import { b, cards, flip, names, options, page, press, section, sw } from './lib/optioned.mjs';
import { ACCOUNT, check, clickBundle, idOf, report, until } from './lib/v2.mjs';

// ---- Keys ----
await section('Keys');
await options.locator('.keys').waitFor();
/** How the tab stands, as far as one of these keys changes anything. */
const said = () => page.evaluate(() => JSON.stringify([document.documentElement.getAttribute('data-tidings-panel'), window.gmail.order.filter((id) => window.gmail.box.get(id).inbox).length, window.gmail.presses, !!document.querySelector('#tidings-picker'), [...document.getElementById('tidings-panel').shadowRoot.querySelectorAll('.sep, .bun:not(.leaving) .name')].map((x) => x.textContent).join()]));
/** It stands still for a third of a second, within three. */
const settles = async () => {
  for (let i = 0, was = null, n = 0; i < 30 && n < 3; i++, await page.waitForTimeout(100)) {
    const now = await said();
    n = now === was ? n + 1 : 0;
    was = now;
  }
  return said();
};
/** Each key that can be turned off: what the page calls it, the key, and what takes back what it did. First those pressed in a list, then those in the panel. */
const KEYS = [
  ['Collapse panel', '\\', '\\'],
  ['Archive the row under the cursor', 'e', 'z'],
  ['Delete the row under the cursor', 'd', 'z'],
  ['Labels', 'l', 'Escape'],
  ['Archive bundle', 'e', 'z'],
  ['Trash bundle', 'd', 'z'],
  ['Pin', 'p', 'p'],
  ['Refresh', 'r', null],
];
const isOn = (name) => options.getByLabel(name + ' on', { exact: true });
check('there is a switch for each of them, and for View all and View sent', await options.locator('.keys input').count(), KEYS.length + 2);
check('no key is wider than its box, and lies over the next', await options.$$eval('.keys kbd', (ks) => ks.filter((k) => k.scrollWidth > k.clientWidth).map((k) => k.textContent)), []);
for (const [name] of KEYS) await isOn(name).click();
await options.waitForTimeout(500);
const LIST = KEYS.slice(0, 4);
const PANEL = KEYS.slice(4);
await page.bringToFront();
await clickBundle(page, 'label:News');
const before = await settles();
await press(...LIST.map(([, key]) => key));
await settles();
await press('ArrowLeft', ...PANEL.map(([, key]) => key));
check('turned off none of them does anything', await settles(), before);
await press('ArrowRight');
const does = {};
for (const [name, key, back] of KEYS) {
  await isOn(name).click();
  await options.waitForTimeout(450);
  await page.bringToFront();
  if (PANEL.some((k) => k[0] === name)) {
    // (The screen goes on to the next bundle where this one was emptied.)
    await clickBundle(page, 'label:News');
    await press('ArrowLeft');
  }
  const was = await settles();
  await press(key);
  does[name] = (await settles()) !== was;
  if (back) await press(back);
  await settles();
}
check('each does what it says once it is on again', does, Object.fromEntries(KEYS.map(([name]) => [name, true])));
await until(page, () => window.gmail.order.filter((id) => window.gmail.box.get(id).inbox).length === 9);

// ---- Label log ----
await section('Label log');
await flip('Record label changes');
await options.waitForTimeout(500);
const log = async () => (await sw.evaluate(async (k) => (await chrome.storage.local.get(k))[k] ?? [], 'labellog:' + ACCOUNT)).length;
/** How many are written down once there are `n` of them, or after five seconds. (A change is once Gmail has said that it made it, a second or so after the key.) */
const logged = async (n) => {
  for (let i = 0; i < 50 && (await log()) !== n; i++) await options.waitForTimeout(100);
  return log();
};
/** The label Later is put on the first mail of the bundle, or taken off it. */
const label = async () => {
  await page.bringToFront();
  await clickBundle(page, 'label:Pay');
  await until(page, (id) => document.querySelector('#tidings-list [data-tidings-row]')?.getAttribute('data-tidings-row') === id, idOf(4));
  await press('l');
  await page.keyboard.type('Later');
  const had = await page.evaluate((id) => window.gmail.box.get(id).labels.length, idOf(4));
  await press('Enter', 'Escape');
  await until(page, ([id, n]) => window.gmail.box.get(id).labels.length !== n, [idOf(4), had]);
};
await label();
await page.waitForTimeout(3000);
check('off: a changed label is not written down', await log(), 0);
await flip('Record label changes');
await options.waitForTimeout(500);
await label();
check('on: it is', await logged(1), 1);
await options.locator('.btn', { hasText: 'Clear' }).click();
await options.locator('.btn', { hasText: 'Clear all 1?' }).click();
await options.waitForTimeout(300);
await label();
check('cleared, the tab that is open goes on from there', await logged(1), 1);

// ---- Backup ----
await section('General');
await options.locator('input[type="range"]').fill('320');
await section('Home');
await options.getByLabel('Move Important up').click();
await options.waitForTimeout(400);
await section('Backup');
const [file] = await Promise.all([options.waitForEvent('download'), options.locator('.btn', { hasText: 'Export' }).click()]);
check('the exported file has the name of the extension and the day', /^tidings-settings-\d{4}-\d\d-\d\d\.json$/.test(file.suggestedFilename()), true);
const saved = JSON.parse(fs.readFileSync(await file.path(), 'utf8'));
check('the export has what was set', [saved.prefs.width, saved.settings.home.map((h) => h.name)], [320, ['Important', 'Starred']]);
await options.locator('.btn', { hasText: 'Reset' }).click();
await options.locator('.btn', { hasText: 'Reset everything?' }).click();
await page.bringToFront();
await clickBundle(page, 'home');
await cards('reset, Home is as at first', 'Starred1,Important1');
saved.settings.hidden = ['Work'];
await options.locator('input[type="file"]').setInputFiles({ name: 'mine.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved)) });
await cards('imported, it is as it was saved', 'Important1,Starred1');
await names('with the bundles as the file has them', 'Home,News,Acme,Bolt,Later,Pay,No label');
// (The browser says nothing of a file that is picked already.)
check('the same file can be picked again', await options.locator('input[type="file"]').evaluate((x) => x.files.length), 0);

report(b.errs);
await b.close();

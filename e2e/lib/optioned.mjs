// The options page beside a tab of the new structure, in the extension as everybody gets it (day.mjs), and the user's mouse
// on it: for the scripts that go through it control by control (v2-every-option.mjs, v2-option-keys.mjs).
import { dayBuild } from './day.mjs';
import { ACCOUNT, begun, check, fakeGmail, GMAIL, launch, mail, stageIs, until } from './v2.mjs';

const read = { unread: false };
const MAILS = [mail(9, { labels: ['Work'], starred: true }), mail(8, { labels: ['News'], ...read }), mail(7, { labels: ['Work'] }), mail(6, { labels: ['Clients/Acme'], ...read }), mail(5, { labels: ['News'], ...read }), mail(4, { labels: ['Pay'], ...read }), mail(3, { important: true, ...read }), mail(2, { labels: ['Clients/Bolt'], ...read }), mail(1, read)];
export const b = await launch(dayBuild());
b.serve(await fakeGmail({ mails: MAILS, split: true, account: ACCOUNT, bar: true, labels: ['Later'], quirks: { bySelf: 0 } }));
export const page = await b.ctx.newPage();
await page.goto(GMAIL + '#inbox');
await stageIs(page, 'list');
await until(page, () => document.getElementById('tidings-panel').shadowRoot.querySelectorAll('.bun .c').length === 7);
await begun(page); // (From here on the bundles keep their order.)

export const sw = b.ctx.serviceWorkers()[0] ?? (await b.ctx.waitForEvent('serviceworker'));
export const options = await b.ctx.newPage();
options.on('pageerror', (e) => b.errs.push('options: ' + e));
await options.goto(`chrome-extension://${new URL(sw.url()).host}/options.html`);
for (let i = 0; i < 40 && !(await options.locator('.menu').count() && (await options.locator('h2').textContent()) === 'General'); i++) {
  // (The page has an account to show once its tab has kept something.)
  await options.waitForTimeout(250);
  await options.reload();
  await options.locator('main section').waitFor();
}
export const section = (name) => options.locator('.menu a', { hasText: name }).click();
/** The line with this text: its switch is pressed. */
export const flip = (text) => options.locator('label.row', { hasText: text }).click();
export const choose = (text) => options.locator('.seg button', { hasText: text }).click();
/** The tab comes to stand so, with nobody going near it. `test` runs in it. */
export const shows = async (what, test, arg) => check(what, await until(page, test, arg, 6000).then(() => true, () => page.evaluate(() => [document.documentElement.getAttribute('data-tidings-stage'), [...document.getElementById('tidings-panel').shadowRoot.querySelectorAll('.bun .name')].map((x) => x.textContent).join()])), true);
/** The names in the panel, top to bottom. */
export const names = (what, want) => shows(what, (w) => [...document.getElementById('tidings-panel').shadowRoot.querySelectorAll('.bun:not(.leaving) .name')].map((x) => x.textContent).join() === w, want);
export const cards = (what, want) => shows(what, (w) => [...document.querySelectorAll('#tidings-list .tidings-card')].map((x) => x.textContent).join() === w, want);
export const press = async (...keys) => {
  await page.bringToFront();
  for (const key of keys) {
    await page.keyboard.press(key);
    await page.waitForTimeout(250);
  }
};
export const inbox = () => page.evaluate(() => window.gmail.order.filter((id) => window.gmail.box.get(id).inbox).length);

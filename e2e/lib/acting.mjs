// What the scripts share that change mail: e2e/v2-act.mjs (archive, read and unread, ticks, taking
// it back), e2e/v2-act-more.mjs (delete, stars, the buttons of a row) and e2e/v2-act-menu.mjs (Gmail's own menu under
// More). A tab on the stand-in of the unit tests with eight conversations, the odd ones read, and what Gmail's mailbox
// makes of the keys.
import { ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, toInbox, until } from './v2.mjs';

export const b = await launch(process.argv[2]);
export const page = await b.ctx.newPage();
const MAILS = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(n, n % 2 ? { unread: false } : {}));
export const ALL = MAILS.map((m) => m.id);
export const but = (...ns) => ALL.filter((id) => !ns.map(idOf).includes(id));

/** A tab on Gmail's page with these settings, our list up. `css`: more rules for Gmail's page. */
export async function open(setup, css) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, ...setup }, css));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await page.evaluate(() => {
    // The keys Gmail gets to hear, and every way the panel of bundles stood.
    window.__heard = [];
    document.addEventListener('keydown', (e) => window.__heard.push(e.key));
    window.__panels = [document.documentElement.getAttribute('data-tidings-panel')];
    new MutationObserver(() => {
      const now = document.documentElement.getAttribute('data-tidings-panel');
      if (window.__panels.at(-1) !== now) window.__panels.push(now);
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-tidings-panel'] });
  });
}
// (Shift going down by itself is no key of anyone's: it is left out.)
export const heard = () => page.evaluate(() => window.__heard.splice(0).filter((k) => k !== 'Shift'));
export const press = (key) => page.keyboard.press(key);
/** The conversations Gmail's mailbox no longer has in the inbox, and the unread ones, as Gmail's page itself has them. */
export const box = () =>
  page.evaluate(() => {
    const all = [...window.gmail.box.values()];
    return { archived: all.filter((f) => !f.inbox).map((f) => f.id).sort(), unread: all.filter((f) => f.unread).map((f) => f.id).sort() };
  });
/** Gmail's mailbox has exactly these out of the inbox. */
export const archivedAre = (...ns) => until(page, (want) => JSON.stringify([...window.gmail.box.values()].filter((f) => !f.inbox).map((f) => f.id).sort()) === want, JSON.stringify(ns.map(idOf).sort()));
/** Gmail's notice says so, which is its answer to a change. */
export const says = (words) => until(page, (w) => document.querySelector('.b8.UC.bAp .bAq')?.textContent === w, words);
/** Time enough for anything more to come of what was done. (Gmail has no notice for a star.) */
export const calm = () => page.waitForTimeout(800);
export const emailIs = (id) => until(page, (want) => window.gmail.opened === want && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === want, id);
export const noEmail = () => until(page, () => window.gmail.opened === null);
/** The rows with a tick: ours, and Gmail's own. */
export const ticks = () => page.evaluate(() => [[...document.querySelectorAll('#tidings-list [data-tidings-row].x7')].map((r) => r.getAttribute('data-tidings-row')), window.gmail.ticks()]);
/** The star of a row of ours, and what Gmail's mailbox has. */
export const star = (n) => page.evaluate((id) => [document.querySelector(`#tidings-list [data-tidings-row="${id}"] .T-KT`).className, window.gmail.box.get(id).starred], idOf(n));
export const starred = (n, on) => until(page, ([id, want]) => window.gmail.box.get(id).starred === want, [idOf(n), on]);
export const [YELLOW, NONE] = ['T-KT T-KT-Jp', 'aXw T-KT'];

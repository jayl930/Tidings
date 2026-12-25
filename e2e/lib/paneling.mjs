// What the browser tests of the panel of bundles have in common (e2e/v2-panel.mjs, e2e/v2-panel-acts.mjs): an inbox with
// four labels, a tab on it with the panel there, and what is waited for in that panel and in our list.
import { ACCOUNT, ELSEWHERE, fakeGmail, GMAIL, idOf, mail, stageIs, switchTab, until } from './v2.mjs';

// Fourteen conversations: five under Work, two under Alpha, three under Newsletters, two under Receipts, two
// with no label; four of them unread. One has a star, that one and another are important. Newsletters has Gmail's
// plain grey chip.
const LABEL = { 14: 'Work', 13: 'Newsletters', 12: 'Work', 10: 'Receipts', 9: 'Alpha', 8: 'Work', 7: 'Newsletters', 6: 'Receipts', 5: 'Work', 3: 'Alpha', 2: 'Newsletters', 1: 'Work' };
export const COLOR = { Work: 'rgb(66, 133, 244)', Alpha: 'rgb(244, 180, 0)', Receipts: 'rgb(15, 157, 88)', Newsletters: 'rgb(221, 221, 221)' };
const UNREAD = [14, 12, 9, 4];
export const NUMBERS = [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
export const MAILS = NUMBERS.map((n) => mail(n, { unread: UNREAD.includes(n), starred: n === 11, important: n === 4 || n === 11, labels: LABEL[n] ? [LABEL[n]] : [], labelColors: LABEL[n] ? { [LABEL[n]]: COLOR[LABEL[n]] } : {} }));
export const SETTINGS = 'settings:' + ACCOUNT;
/** The mail of each screen, newest first, and what the panel and the header call it. */
const idsOf = (label) => NUMBERS.filter((n) => (label === null ? !LABEL[n] : LABEL[n] === label)).map(idOf);
export const SCREENS = {
  // (The one with the star first, then the important one: section by section.)
  home: { name: 'Home', rows: [11, 4].map(idOf) },
  'label:Work': { name: 'Work', rows: idsOf('Work') },
  'label:Alpha': { name: 'Alpha', rows: idsOf('Alpha') },
  'label:Newsletters': { name: 'Newsletters', rows: idsOf('Newsletters') },
  'label:Receipts': { name: 'Receipts', rows: idsOf('Receipts') },
  nolabel: { name: 'No label', rows: idsOf(null) },
};
export const ORDER = Object.keys(SCREENS);

/** The entries of a panel (`panel` in v2.mjs) by their keys: all of them, and the one that is lit. */
export const keysOf = (p) => p.rows.map((r) => r.key);
export const onOf = (p) => p.rows.filter((r) => r.on).map((r) => r.key);

export function paneling(b, page) {
  /** Waits until the panel lists these bundles, in this order. */
  const entriesAre = (keys) => until(page, (want) => [...(document.getElementById('tidings-panel')?.shadowRoot?.querySelectorAll('[data-key]:not(.leaving)') ?? [])].map((r) => r.getAttribute('data-key')).join(' ') === want, keys.join(' '));
  /** Waits until the bundle `key` is the one marked in the panel, our list has `rows`, and the header says `name`. */
  const screenIs = (key, rows = SCREENS[key].rows, name = SCREENS[key].name) =>
    until(
      page,
      ([k, ids, title]) => {
        const on = document.getElementById('tidings-panel')?.shadowRoot?.querySelector('.bun.on')?.getAttribute('data-key') ?? null;
        const got = [...document.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => r.getAttribute('data-tidings-row'));
        const said = document.querySelector('#tidings-list > .tidings-head')?.shadowRoot?.querySelector('h1')?.textContent ?? null;
        return on === k && got.join(' ') === ids.join(' ') && said === title;
      },
      [key, rows, name],
    );
  /** A tab on Gmail's page, switched to the new structure, the panel there with all its bundles. */
  async function open(setup = {}, entries = ORDER) {
    b.serve('<!doctype html><title>Gmail</title>');
    await page.goto(ELSEWHERE);
    await switchTab(page, '1');
    b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, ...setup }));
    await page.goto(GMAIL + '#inbox');
    await stageIs(page, 'list');
    await entriesAre(entries);
    await screenIs('home');
    // The keys Gmail gets to hear: what reaches its page.
    await page.evaluate(() => {
      window.__heard = [];
      document.addEventListener('keydown', (e) => window.__heard.push(e.key));
    });
  }
  return {
    entriesAre,
    screenIs,
    open,
    heard: () => page.evaluate(() => window.__heard.splice(0)),
    press: (key) => page.keyboard.press(key),
    emailIs: (id) => until(page, (want) => window.gmail.opened === want && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === want, id),
  };
}

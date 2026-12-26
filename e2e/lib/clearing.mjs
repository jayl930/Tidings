// What the browser tests of a whole bundle cleared in one go have in common (e2e/v2-clear.mjs, e2e/v2-clear-ends.mjs):
// an inbox of bundles, a tab opened on one of them, and what is said of it on our screen and in Gmail.
import { ACCOUNT, clickBundle, ELSEWHERE, fakeGmail, GMAIL, header, mail, panel, sight, stageIs, switchTab, until } from './v2.mjs';

/** Work: 20 to 16. News: 15 to 12. Club: 11 to 9. No label: 8 and 7. (A conversation of one bundle stands in no other.) */
export const LABELS = { Work: [20, 19, 18, 17, 16], News: [15, 14, 13, 12], Club: [11, 10, 9] };
export const NONE = [8, 7];
/** The conversations of these numbers, each under the label it has. `more`: what else is said of one, by its number. */
export const mailsOf = (numbers, more = {}) => numbers.map((n) => mail(n, { labels: Object.keys(LABELS).filter((l) => LABELS[l].includes(n)), ...more[n] }));
export const MAILS = mailsOf([...Object.values(LABELS).flat(), ...NONE]);
const numberOf = (id) => Number(id.replace('thread-f:', '')) - 1000;
/** (Gmail's notice comes up over the rows at the foot of the list.) */
const NO_NOTICE = 'div.b8 { opacity: 0 !important; }';

/** `css`: more rules for Gmail's page. */
export function clearing(b, page, css = '') {
  const press = (key) => page.keyboard.press(key);
  const wait = (ms) => page.waitForTimeout(ms);
  /** Gmail's page in the tab, which is switched to `mode`. */
  async function load({ mode = '1', css: rules = css, ...setup } = {}) {
    b.serve('<!doctype html><title>Gmail</title>');
    await page.goto(ELSEWHERE);
    await switchTab(page, mode);
    // (Each of these inboxes is one of its own: the panel is not to start with the bundles that the tab before noted down.)
    await b.ctx.serviceWorkers()[0].evaluate((key) => chrome.storage.local.remove(key), 'inbox:' + ACCOUNT);
    b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, ...setup }, rules + NO_NOTICE));
    await page.goto(GMAIL + '#inbox');
    if (mode !== '1') return;
    await stageIs(page, 'list');
    await until(page, () => document.documentElement.getAttribute('data-tidings-panel') === 'wide');
  }
  return {
    press,
    wait,
    load,
    /** The same with a bundle on screen, the keys in the panel or in the list. */
    async open(bundle = 'Work', zone = 'panel', setup = {}) {
      await load(setup);
      if (setup.mode && setup.mode !== '1') return;
      await clickBundle(page, 'label:' + bundle);
      if (zone === 'panel') await press('ArrowLeft');
      await wait(700);
    },
    /** What Gmail changed so far, in words. */
    did: async () => (await page.evaluate(() => window.gmail.did.map((d) => [d.op.type, d.ids]))).map(([type, ids]) => `${type} ${ids.map(numberOf).join(' ')}`),
    /**
     * Gmail has made `n` changes, and no other one in the moment after that. (How long the first takes nobody can say: a
     * tab asks Gmail at its start what is on Home, and until it has answered nothing else is asked of it.)
     */
    async made(n) {
      await until(page, (want) => window.gmail.did.length >= want, n, 30_000).catch(() => {});
      await wait(700);
    },
    /** The conversations that Gmail has out of the inbox. */
    out: async () => (await page.evaluate(() => [...window.gmail.box.values()].filter((f) => !f.inbox).map((f) => f.id))).map(numberOf).sort((p, q) => q - p),
    /** The bundle on screen, everywhere it is said: the panel's lit entry (with the keys' mark, or without), the header, the rows. */
    async on() {
      const [p, h, s] = [await panel(page), await header(page), await sight(page)];
      const lit = p.rows.filter((r) => r.on);
      return [lit.map((r) => r.name + (r.cur ? '*' : '')).join(), h.name, s.rows.map(numberOf).join(' ')];
    },
    /** The panel's entries, each with how much is in it. */
    entries: async () => (await panel(page)).rows.map((r) => [r.name, r.count].filter(Boolean).join(' ')).join(', '),
  };
}
/** What `on` says with this bundle on screen. `mark`: the keys are in the panel (nothing: they are in the list). */
export const at = (name, mark = '*') => [name + mark, name, (LABELS[name] ?? NONE).join(' ')];

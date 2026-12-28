// What the browser tests of the notices have in common (e2e/v2-notice.mjs, e2e/v2-notice-place.mjs): a tab on Gmail's
// page whose buttons take no press where a change is to fail, and what stands in Gmail's notice area, to the pixel.
import { ELSEWHERE, fakeGmail, GMAIL, mail, switchTab, toInbox, until } from './v2.mjs';

export const MAILS = [6, 5, 4, 3, 2, 1].map((n) => mail(n));
const INSET = 24;
export const CANNOT = "Couldn't archive the conversation.";
/** Where a notice stands: its left edge, its height, what is under it, what is where inside it, and what it covers of our panel. */
export const place = (x) => x && { left: x.box?.[0], high: x.box?.[3], under: x.box && Math.round((800 - x.box[1] - x.box[3]) * 10) / 10, inside: x.inside, covers: x.covers };
/** The same for one that stands as it should, with our list's left edge at `left`. */
export const at = (left) => ({ left: left + INSET, high: 52, under: 24, inside: [24, 18, 16, 16, 20, 20], covers: 'nothing' });

export function noticing(b, page) {
  /** A tab on Gmail's page: switched to the new structure ('1') or to neither ('none'). */
  async function open(mode, setup = {}, css = '') {
    b.serve('<!doctype html><title>Gmail</title>');
    await page.goto(ELSEWHERE);
    await switchTab(page, mode);
    b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, ...setup }, css));
    await page.goto(GMAIL + '#inbox');
    if (mode === 'none') await until(page, (n) => document.querySelectorAll('div[role="main"] tr.zA').length === n, MAILS.length);
    else await toInbox(page);
    // The first read of the inbox comes to its end.
    await page.waitForTimeout(2500);
  }
  /** Whether Gmail takes the presses of its buttons from now on. */
  const taken = (yes) => page.evaluate((on) => void (window.gmail.quirks = { ...window.gmail.quirks, dropped: on ? 0 : 1 }), yes);
  /** Both notices: what each says and where its words' box stands (null: not in sight), our list's left edge, and the page's word for the panel. */
  const notices = () =>
    page.evaluate(() => {
      const round = (v) => Math.round(v * 10) / 10;
      const at = (el) => {
        const box = el?.querySelector('.vh');
        const r = box?.checkVisibility({ visibilityProperty: true }) ? box.getBoundingClientRect() : null;
        return r && r.width && r.bottom > 0 ? [r.left, r.top, r.width, r.height].map(round) : null;
      };
      // Where the words and the button stand in the box: the words from its left edge and its top, the button from its right edge and its top.
      const inside = (el) => {
        if (!at(el)) return null;
        const [b, w, c] = ['.vh', '.bAq', '.bBe'].map((s) => el?.querySelector(s)?.getBoundingClientRect());
        return b?.width && w && c ? [w.left - b.left, w.top - b.top, b.right - c.right, c.top - b.top, c.width, c.height].map(round) : null;
      };
      // How much of our panel the box covers, in px across and down.
      const side = document.getElementById('tidings-panel')?.getBoundingClientRect();
      const covers = (el) => {
        const r = at(el) && el.querySelector('.vh').getBoundingClientRect();
        if (!r?.width || !side?.width) return null;
        const [x, y] = [Math.min(r.right, side.right) - Math.max(r.left, side.left), Math.min(r.bottom, side.bottom) - Math.max(r.top, side.top)];
        return x > 0 && y > 0 ? [round(x), round(y)] : 'nothing';
      };
      const ours = document.querySelector('[data-tidings-notice]');
      const gmails = document.querySelector('div.b8.UC:not([data-tidings-notice])');
      const list = document.getElementById('tidings-list')?.getBoundingClientRect();
      return {
        ours: ours && { says: ours.textContent, box: at(ours), inside: inside(ours), covers: covers(ours), after: ours.previousElementSibling === gmails, role: ours.getAttribute('role'), live: ours.getAttribute('aria-live'), atomic: ours.getAttribute('aria-atomic') },
        gmails: { up: gmails.classList.contains('bAp'), says: gmails.querySelector('.bAq')?.textContent ?? null, box: at(gmails), inside: inside(gmails), covers: covers(gmails), undo: !!gmails.querySelector('#link_undo') },
        list: list && list.width ? Math.round(list.left * 10) / 10 : null,
        panel: document.documentElement.getAttribute('data-tidings-panel'),
      };
    });
  return {
    open,
    taken,
    notices,
    press: (key) => page.keyboard.press(key),
    oursUp: () => until(page, () => !!document.querySelector('[data-tidings-notice]'), null, 40_000),
    oursGone: (ms) => until(page, () => !document.querySelector('[data-tidings-notice]'), null, ms),
    gmailsUp: () => until(page, () => !!document.querySelector('div.b8.UC.bAp:not([data-tidings-notice])')),
  };
}

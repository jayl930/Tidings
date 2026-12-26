// Mail that was archived and is brought back with z z while another email is up, for the scenes about that
// (v2-undo-open.mjs, v2-undo-hands.mjs): how it comes to that, and what every painted frame shows meanwhile.
import { ELSEWHERE, fakeGmail, GMAIL, idOf, mail, switchTab, toInbox, until } from './v2.mjs';

export const N = 20;
export const MAILS = Array.from({ length: N }, (_, i) => mail(N - i, { unread: false }));
export const title = (n) => MAILS.find((m) => m.id === idOf(n)).subject;
/** An email is long, and the box of a reply under it can be seen. */
const TALL = `div.a3s { min-height: 2400px; background: linear-gradient(#fff, #000); }
div.M9 { margin: 16px 46px; border: 1px solid #ccc; } div.M9 div.Am { min-height: 80px; } div.M9 div.oh { width: 20px; height: 20px; }`;

/** `b`: the browser. `setup`: more of the mailbox than its mails (e2e/v2/gmail.ts). */
export function undoOpen(b, page, setup = {}) {
  const served = (mails) => fakeGmail({ mails, quirks: { bySelf: 0 }, split: true, ...setup }, TALL);
  const press = (key) => page.keyboard.press(key);
  const rest = (ms) => page.waitForTimeout(ms);
  const inGmail = () => page.evaluate(() => window.gmail.query('inbox').map((f) => f.id));
  const upIs = (n) => until(page, (id) => document.documentElement.getAttribute('data-tidings-stage') === 'read-split' && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === id, idOf(n));

  /** The email two below `top` is up, 300px down in it. `top` and the one after it were archived with e, Gmail's Undo for them is gone, and z z has them back in our list. */
  async function broughtBack(top = N) {
    b.serve('<!doctype html><title>Gmail</title>');
    await page.goto(ELSEWHERE);
    await switchTab(page, '1');
    b.serve(await served(MAILS));
    await page.goto(GMAIL + '#inbox');
    await toInbox(page);
    await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, N);
    await rest(500);
    for (let n = N; n > top; n--) await press('j');
    await press('Enter');
    await upIs(top);
    for (const n of [top - 1, top - 2]) {
      await press('e');
      await upIs(n);
      await rest(600);
    }
    await until(page, ([a, c]) => !window.gmail.query('inbox').some((f) => f.id === a || f.id === c), [idOf(top), idOf(top - 1)]);
    // (Another change that Gmail is told after them, so that its own Undo is for neither of the two.)
    await page.evaluate(() => document.querySelector('div.bBe')?.click());
    await rest(400);
    await page.evaluate(() => (document.querySelector('div[role="main"] h2.hP').closest('div.Tm').scrollTop = 300));
    await rest(200);
  }
  /** The tab is loaded anew, and Gmail has of the mail what it was told of until now. Returns what it has archived. */
  async function loadedAnew() {
    const gone = await page.evaluate(() => [...window.gmail.box.values()].filter((f) => !f.inbox).map((f) => f.id));
    b.serve(await served(MAILS.map((m) => ({ ...m, inbox: !gone.includes(m.id) }))), { same: true });
    await page.reload();
    return gone;
  }
  /** From here on, in every frame that is painted: what stands in the middle of the place of the email, and how far down it is. */
  const film = () =>
    page.evaluate(() => {
      window.__film = [];
      const me = (window.__me = {});
      const card = document.querySelector('div.nH.bkK > div.nH').getBoundingClientRect();
      const [x, y] = [card.left + card.width * 0.7, card.top + card.height / 2];
      const look = () => {
        if (window.__me !== me) return;
        const el = document.elementFromPoint(x, y);
        const still = document.getElementById('tidings-email-still');
        const own = document.querySelector('div[role="main"] h2.hP');
        const body = (still ?? own?.closest('div.nH.bkK'))?.querySelector('div.a3s');
        const now = {
          // (A press on the picture goes nowhere: it may not be what the point finds, but it is what lies there.)
          email: (still?.querySelector('h2.hP') ?? own)?.textContent ?? null,
          there: !!body && !!el && (still ? still.contains(el) : !!el.closest('div.a3s, div.M9')),
          top: body ? Math.round(body.getBoundingClientRect().top) : null,
          gmail: window.gmail.opened,
        };
        const was = window.__film.at(-1);
        if (!was || JSON.stringify(was.now) !== JSON.stringify(now)) window.__film.push({ now, frames: 1 });
        else was.frames++;
        requestAnimationFrame(look);
      };
      look();
    });
  const seen = () => page.evaluate(() => ((window.__me = null), window.__film));
  /** Gmail has both of them in its inbox. */
  const back = (ms = 15_000, top = N) => until(page, (ids) => ids.every((id) => window.gmail.query('inbox').some((f) => f.id === id)), [idOf(top), idOf(top - 1)], ms);
  /** How many changes are written down for the next tab. */
  const owed = () => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('tidings-owed:')).length);
  return { press, rest, inGmail, upIs, broughtBack, loadedAnew, film, seen, back, owed };
}

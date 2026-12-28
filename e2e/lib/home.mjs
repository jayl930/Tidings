// Home, read off the page in every frame: for the browser tests of it (e2e/v2-home.mjs, e2e/v2-home-mail.mjs), on the
// same mail in the same window (lib/v2.mjs).
import { ACCOUNT, ELSEWHERE, fakeGmail, GMAIL, launch, mail, until } from './v2.mjs';

/** Mail with a star, some of it archived; important mail, one of it with a star; and mail that is on Home for nothing. The newest is number 24. */
const STARS = [22, 14, 9, 3];
const GONE = [14, 3, 1];
const MAILS = Array.from({ length: 24 }, (_, i) => 24 - i).map((n) => mail(n, { unread: n % 5 === 2, starred: STARS.includes(n), inbox: !GONE.includes(n), trash: false, important: n % 6 === 0 || n === 9, labels: n % 2 ? ['Work'] : [] }));
/**
 * Gmail's notice of a change is not painted. Rows out of sight are drawn. And the count of a list and its two arrows
 * stand side by side, as Gmail has them: the toolbar is as high as one of them.
 */
const PLAIN = 'div.b8 { opacity: 0 !important; } .T1fcme tr.zA { content-visibility: visible; } div.ar5 > span.Di { display: flex; height: 20px; }';
/** What the title of Gmail's page says, from the start. */
const TITLE = `Inbox (${MAILS.filter((f) => f.inbox && f.unread).length}) - ${ACCOUNT} - Gmail`;
/** Gmail in its dark theme, as far as it says something here: the card its lists stand on, and the text of its rows. */
export const DARK = 'div.bkK > div.nH { background: #1f1f1f; } table.F { color: #e3e3e3; }';

/** What `see` said, but for the cursor. */
export const bare = (seen) => ({ ...seen, rows: seen.rows.map(([n, top, says]) => [n, top, says.replace(/ ?cursor/, '')]) });

/** In every page, from before its first frame: `see()`, Home as it shows at this moment, and `film`, each thing it was since, with the time. */
const watching = () => {
  // (The empty page a tab begins with has no storage to ask.)
  if (location.protocol !== 'https:') return;
  const r1 = (v) => Math.round(v * 10) / 10;
  const top = (e) => r1(e.getBoundingClientRect().top);
  const on = (e) => !!e && e.getBoundingClientRect().width > 0 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const all = (s, root = document) => [...(root?.querySelectorAll(s) ?? [])];
  const shadow = (s) => document.querySelector(s)?.shadowRoot;
  const grey = () => {
    const root = all('.tidings-band > [aria-hidden]').map((e) => e.shadowRoot).find((r) => r?.querySelector('.cards'));
    return all('.card', root).filter(on).map((c) => [c.querySelector('.name').firstChild.textContent, c.querySelector('.name span').textContent, c.querySelectorAll('.row').length, top(c)]);
  };
  // (Whether a row has Gmail's "Inbox" chip goes by its markup. What a star is its class says at once, and its name later: lib/engine/dom.ts.)
  const about = (tr) => {
    const id = tr.getAttribute('data-tidings-row');
    const has = [
      tr.classList.contains('zE') && 'unread',
      tr.querySelector('td.apU .T-KT')?.classList.contains('aXw') === false && 'star',
      tr.querySelector('div.at[title="Inbox"]') && 'Inbox',
      tr.classList.contains('btb') && 'cursor',
      tr.classList.contains('x7') && 'tick',
    ];
    return [Number(id.slice(9)) - 1000, top(tr), has.filter(Boolean).join(' ')];
  };
  window.see = () => {
    const rows = all('#tidings-list [data-tidings-row]').filter(on);
    const heads = all('.tidings-card').filter(on).map((c) => [c.querySelector('.tidings-card-name').textContent, c.querySelector('.tidings-card-count').textContent, top(c)]);
    const panel = shadow('#tidings-panel');
    const home = panel?.querySelector('[data-key="home"]');
    const head = shadow('#tidings-list > .tidings-head');
    const h2 = all('div[role="main"] h2.hP').find(on);
    return {
      grey: grey(),
      heads: heads.sort((p, q) => p[2] - q[2]),
      rows: rows.map(about).sort((p, q) => p[1] - q[1]),
      count: home?.querySelector('.c')?.textContent.trim() ?? null,
      title: on(document.querySelector('#tidings-list > .tidings-head')) ? (head?.querySelector('h1')?.textContent ?? null) : null,
      email: h2 ? Number(h2.getAttribute('data-thread-perm-id').slice(9)) - 1000 : null,
    };
  };
  window.film = [];
  let was = '';
  const look = () => {
    requestAnimationFrame(look);
    if (!document.body) return;
    const now = JSON.stringify(window.see());
    if (now !== was) window.film.push([Math.round(performance.now()), JSON.parse(now)]);
    was = now;
  };
  requestAnimationFrame(look);
};

/** A browser with the extension, and one tab in it that shows Home. */
export async function homes(ext) {
  const b = await launch(ext);
  await b.ctx.addInitScript(watching);
  await b.keep('prefs', { hideEmptyPane: false });
  const page = await b.ctx.newPage();
  const see = () => page.evaluate(() => window.see());
  return {
    b,
    page,
    see,
    /** A key, and the frame that shows what it did. */
    async press(key) {
      await page.keyboard.press(key);
      await page.evaluate(() => new Promise((then) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(then)))));
    },
    /** Each thing Home was since the tab began, or since the last `cut`: [when, ms, what `see` said]. */
    film: () => page.evaluate(() => window.film),
    cut: () => page.evaluate(() => void (window.film = window.film.slice(-1))),
    /** Nothing about it changes any more. */
    calm: (ms = 800) => until(page, (ms) => performance.now() - window.film.at(-1)[0] > ms, ms),
    /** A tab that starts on Gmail's inbox, and so on Home. `first`: this browser never had one. */
    async open({ first = false, css = '', ...setup } = {}) {
      b.serve('<!doctype html><title>Gmail</title>');
      await page.goto(ELSEWHERE);
      if (first) await page.evaluate(() => localStorage.clear());
      b.serve((await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, ...setup }, PLAIN + css)).replace('<head>', `<head><title>${TITLE}</title>`));
      await page.goto(GMAIL + '#inbox');
    },
    /** Home has its rows, and nothing stands before them any more. */
    isIn: () => until(page, () => { const s = window.see(); return s.rows.length > 0 && !s.grey.length && s.heads.length > 0; }, null, 40_000),
    /** A click on Home in the panel. The mouse goes out of the way again. */
    async toHome() {
      const at = await page.evaluate(() => {
        const r = document.querySelector('#tidings-panel').shadowRoot.querySelector('[data-key="home"]').getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2];
      });
      await page.mouse.click(...at);
      await page.mouse.move(2, 2);
    },
  };
}

// Home in either structure, read off the page the same way: for the browser tests that hold the new one against the one
// in use (e2e/v2-home.mjs, e2e/v2-home-mail.mjs), on the same mail in the same window (lib/v2.mjs).
import { ACCOUNT, ELSEWHERE, fakeGmail, GMAIL, launch, mail, switchTab, until } from './v2.mjs';

/** Mail with a star, some of it archived; important mail, one of it with a star; and mail that is on Home for nothing. The newest is number 24. */
const STARS = [22, 14, 9, 3];
const GONE = [14, 3, 1];
const MAILS = Array.from({ length: 24 }, (_, i) => 24 - i).map((n) => mail(n, { unread: n % 5 === 2, starred: STARS.includes(n), inbox: !GONE.includes(n), trash: false, important: n % 6 === 0 || n === 9, labels: n % 2 ? ['Work'] : [] }));
/**
 * Gmail's notice of a change is not painted. Rows out of sight are drawn (what a row of the structure in use draws
 * outside its own box is cut off otherwise: e2e/v2-cards.mjs). And the count of a list and its two arrows stand side by
 * side, as Gmail has them: the toolbar is as high as one of them, and the rows of the structure in use begin right under it.
 */
const PLAIN = 'div.b8 { opacity: 0 !important; } .T1fcme tr.zA { content-visibility: visible; } div.ar5 > span.Di { display: flex; height: 20px; }';
/** What the title of Gmail's page says, from the start (the structure in use waits 5 s for it otherwise). */
const TITLE = `Inbox (${MAILS.filter((f) => f.inbox && f.unread).length}) - ${ACCOUNT} - Gmail`;
/** Gmail in its dark theme, as far as it says something here: the card its lists stand on, and the text of its rows. */
export const DARK = 'div.bkK > div.nH { background: #1f1f1f; } table.F { color: #e3e3e3; }';
export const NAMES = { 0: 'in use', 1: 'new' };

/** What `see` said, but for the cursor: Gmail has one on the rows of a search too, and the stand-in has not. */
export const bare = (seen) => ({ ...seen, rows: seen.rows.map(([n, top, says]) => [n, top, says.replace(/ ?cursor/, '')]) });

/** In every page, from before its first frame: `see()`, Home as it shows at this moment, and `film`, each thing it was since, with the time. */
const watching = () => {
  // (The empty page a tab begins with has no storage to ask.)
  if (location.protocol !== 'https:') return;
  const old = sessionStorage.getItem('tidings-v2') === '0';
  const r1 = (v) => Math.round(v * 10) / 10;
  const top = (e) => r1(e.getBoundingClientRect().top);
  const on = (e) => !!e && e.getBoundingClientRect().width > 0 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const all = (s, root = document) => [...(root?.querySelectorAll(s) ?? [])];
  const shadow = (s) => document.querySelector(s)?.shadowRoot;
  const grey = () => {
    if (old) return all('#gb-skel .s-card').filter(on).map((c) => [c.querySelector('.s-name').firstChild.textContent, c.querySelector('.s-name span').textContent, c.querySelectorAll('.s-row').length, top(c)]);
    const root = all('.tidings-band > [aria-hidden]').map((e) => e.shadowRoot).find((r) => r?.querySelector('.cards'));
    return all('.card', root).filter(on).map((c) => [c.querySelector('.name').firstChild.textContent, c.querySelector('.name span').textContent, c.querySelectorAll('.row').length, top(c)]);
  };
  // (Whether a row has Gmail's "Inbox" chip goes by its markup: the structure in use has it there and keeps it out of sight in an English Gmail, lib/gmail-dom/skin.ts. What a star is its class says at once, and its name later: lib/engine/dom.ts.)
  const about = (tr) => {
    const id = tr.getAttribute('data-tidings-row') ?? tr.querySelector('[data-thread-id]').getAttribute('data-thread-id').slice(1);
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
    const rows = old ? all('div[role="main"]:not(#gb-snap) .Nu.tf tr.zA, div[role="main"]:not(#gb-snap) .Nr.S2 tr.zA').filter(on) : all('#tidings-list [data-tidings-row]').filter(on);
    // (The one in use has a heading in the first row of its card, 44px over it.)
    const heads = old ? all('td[data-gbh-name]').filter((h) => on(h.closest('tr'))).map((h) => [h.getAttribute('data-gbh-name'), h.getAttribute('data-gbh-count'), r1(top(h.closest('tr')) - 44)]) : all('.tidings-card').filter(on).map((c) => [c.querySelector('.tidings-card-name').textContent, c.querySelector('.tidings-card-count').textContent, top(c)]);
    const panel = old ? shadow('gmail-bundles-panel') : shadow('#tidings-panel');
    const home = old ? all('.bun', panel)[0] : panel?.querySelector('[data-key="home"]');
    const head = old ? shadow('gmail-bundles-header') : shadow('#tidings-list > .tidings-head');
    const h2 = all('div[role="main"] h2.hP').find(on);
    return {
      grey: grey(),
      heads: heads.sort((p, q) => p[2] - q[2]),
      rows: rows.map(about).sort((p, q) => p[1] - q[1]),
      count: home?.querySelector('.c')?.textContent.trim() ?? null,
      title: on(old ? document.querySelector('gmail-bundles-header') : document.querySelector('#tidings-list > .tidings-head')) ? (head?.querySelector('h1')?.textContent ?? null) : null,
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

/** A browser with the extension, and one tab in it that shows Home in either structure: '0', the one in use, or '1'. */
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
    async open(mode, { first = false, css = '', ...setup } = {}) {
      b.serve('<!doctype html><title>Gmail</title>');
      await page.goto(ELSEWHERE);
      await switchTab(page, mode);
      if (first) await page.evaluate(() => localStorage.clear());
      b.serve((await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, ...setup }, PLAIN + css)).replace('<head>', `<head><title>${TITLE}</title>`));
      await page.goto(GMAIL + '#inbox');
    },
    /** Home has its rows, and nothing stands before them any more. */
    isIn: () => until(page, () => { const s = window.see(); return s.rows.length > 0 && !s.grey.length && s.heads.length > 0; }, null, 40_000),
    /** The same in both, one after the other. */
    async both(run) {
      const got = {};
      for (const mode of ['0', '1']) got[mode] = await run(mode);
      return got;
    },
    /** A click on Home in the panel. The mouse goes out of the way again. */
    async toHome(mode) {
      const at = await page.evaluate((old) => {
        const r = (old ? document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun') : document.querySelector('#tidings-panel').shadowRoot.querySelector('[data-key="home"]')).getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2];
      }, mode === '0');
      await page.mouse.click(...at);
      await page.mouse.move(2, 2);
    },
  };
}

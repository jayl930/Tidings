// A press of Refresh, from the press until all is in that it asked for. Gmail loads several times for it: its first page
// afresh, every further page of the inbox, and the search that says what is on Home (lib/app/homeSearch.ts). Its yellow
// "Loading..." came, went and came again over the first of these, and our own round sign in the place of Refresh was gone
// before the last (the owner, 2026-12-30: it looks like a fault). What is drawn in each frame is looked at:
// - Gmail's notice in none, while it loads behind our list, whoever asked for it.
// - Our round sign is one element, there from the press until Gmail has said what is on Home, and then gone.
// - An email that was asked for and is not there yet still has Gmail's notice, and one that is up has not.
// node e2e/v2-refresh.mjs <extension dir>. With SHOW=1 it prints what was drawn when.
import { begun, check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, launch, mail, report, stageIs, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
// (Three pages of the inbox, and mail with a star outside it: only a search knows of that.)
const MAILS = [...Array.from({ length: 120 }, (_, i) => mail(200 - i, { labels: i % 3 ? [] : ['Work'] })), mail(20, { inbox: false, starred: true })];

/** From now on, for each frame that is another one than the last: whether Gmail's notice is drawn, whether Gmail says that it loads, which element our round sign is (0: none), where Gmail is, and how many searches it has answered. */
const film = () =>
  page.evaluate(() => {
    const ids = new WeakMap();
    let n = 0;
    const drawn = (el) => {
      const r = el?.getBoundingClientRect();
      return !!r && r.width > 0 && r.height > 0 && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
    };
    const sign = () => {
      const el = [...document.querySelectorAll('#tidings-list .tidings-band > *')].find((e) => e.shadowRoot?.querySelector('.spin') && drawn(e));
      if (el && !ids.has(el)) ids.set(el, ++n);
      return el ? ids.get(el) : 0;
    };
    let [found, answers] = [window.gmail.found, 0];
    const t0 = performance.now();
    window.__film = [];
    window.__calmAt = null;
    const tick = () => {
      const notice = document.querySelector('body > div.vY');
      const at = location.hash.slice(1).split('/')[0];
      if (window.gmail.found !== found) [found, answers] = [window.gmail.found, answers + 1];
      const now = { yellow: drawn(notice.querySelector('.vh')), loads: !notice.classList.contains('nq'), sign: sign(), at, answers };
      const last = window.__film.at(-1);
      if (!last || JSON.stringify(last[1]) !== JSON.stringify(now)) window.__film.push([Math.round(performance.now() - t0), now]);
      window.__tick = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(window.__tick);
    tick();
  });
const cut = async (what) => {
  const seen = await page.evaluate(() => window.__film);
  if (process.env.SHOW) for (const [t, s] of seen) console.log(`     ${what}, ${t} ms: ${JSON.stringify(s)}`);
  const begins = (key) => seen.filter(([, s], i) => s[key] && !(i && seen[i - 1][1][key])).length;
  // (The first search is the one for Home. Where Gmail goes after it is its place behind our list, ahead of the next key, and nobody waits for that.)
  const all = seen.findIndex(([, s]) => s.answers);
  return {
    seen,
    yellow: begins('yellow'),
    loads: begins('loads'),
    signs: begins('sign'),
    // (From the first frame after the press to the one that has the answer.)
    gaps: all < 0 ? null : seen.slice(1, all).filter(([, s]) => !s.sign).length,
    late: all < 0 ? null : seen.slice(all).filter(([t, s]) => s.sign && t > seen[all][0] + 500).length,
    left: seen.at(-1)[1].sign,
    searched: all >= 0,
  };
};
/** Nothing is under way any more, for as long as a next load would take to begin. */
const over = () =>
  until(page, () => {
    const [t, s] = window.__film.at(-1);
    const from = performance.now();
    window.__calm ??= from;
    if (s.loads || window.__calmAt !== t) [window.__calm, window.__calmAt] = [from, t];
    return from - window.__calm > 2500;
  }, null, 60_000);

const REFRESH = '#tidings-list .tidings-band [aria-label="Refresh"]';
b.serve('<!doctype html><title>Gmail</title>');
await page.goto(ELSEWHERE);
b.serve(await fakeGmail({ mails: MAILS, page: 50, split: true, quirks: { bySelf: 0 } }));
await page.goto(GMAIL + '#inbox');
await begun(page);
await film();
await over();

/** What a refresh is to look like, whoever asked and wherever. */
async function refreshed(what, press) {
  await film();
  await press();
  await over();
  const is = await cut(what);
  check(`${what}: Gmail loads several times, and searches for Home`, [is.loads > 1, is.searched], [true, true]);
  check(`${what}: its notice is drawn in no frame`, is.yellow, 0);
  check(`${what}: our round sign is there once, from the press until all of that is in, and then gone`, [is.signs, is.gaps, is.late, is.left], [1, 0, 0, 0]);
}
const click = async () => page.locator(REFRESH).locator('visible=true').first().click();
await clickBundle(page, 'home');
await refreshed('from Home', click);
await clickBundle(page, 'label:Work');
await page.mouse.move(700, 500);
await refreshed('from a bundle', click);
// An email that Gmail has to load: until it is up its notice is there, for the user waits for it.
await page.evaluate(() => (window.gmail.newAfter = [1500, 1500]));
await film();
await page.keyboard.press('Enter');
await page.evaluate(() => window.gmail.busy(600));
await stageIs(page, 'read-split');
await over();
check('an email that is not there yet: its notice is drawn', (await cut('an email')).yellow, 1);
await film();
await page.evaluate(() => window.gmail.busy(600));
await over();
check('with the email up it is not', (await cut('beside an email')).yellow, 0);
// (While an email is read Gmail loads nothing else: what Refresh asked for goes as it is closed.)
await refreshed('with an email beside the list, which is closed then', async () => {
  await click();
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
});

report(b.errs);
await b.close();

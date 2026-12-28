// Nothing of the page moves for a notice, in the new structure (lib/engine/notice.ts), in a real browser with the
// extension loaded and the tab switched to it, on the stand-in of the unit tests in a real tab (e2e/lib/v2.mjs). The
// element Gmail's notice stands in is a line of the page above the row our list is in, 18px high: with display:none on
// it the whole list went up by as much for the ten seconds of a notice we keep from the user (live, round 26). In every
// frame the panel, our list with its header, its toolbar and its rows, Gmail's card and the open email start where they
// started:
// - while a notice for what nobody pressed a key for stands there, kept out of sight, as it comes and as it goes: for
//   mail made unread again behind our list, and for what z takes back without Gmail's Undo, with an email open as well;
// - with the notice Gmail has for a key of the user's;
// - with our own notice, alone and while Gmail's is up, as it comes and as it is closed;
// - with "Loading..." for a Refresh.
// And a strip of Gmail's that does take room above the row (what Gmail has there when it is offline was never measured:
// this one is made up) moves ours and Gmail's by the same, and leaves nothing behind.
import { check, launch, report, stageIs, until } from './lib/v2.mjs';
import { MAILS, noticing } from './lib/noticing.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const { open, taken, press, oursUp } = noticing(b, page);

/** From now on every frame is looked at: which notice is up in it, and how far down the window each part starts, px. */
const watch = () =>
  page.evaluate(() => {
    const top = (el) => {
      const r = el?.getBoundingClientRect();
      return r?.width && r.height ? Math.round(r.top * 100) / 100 : null;
    };
    const q = (s) => document.querySelector(s);
    const parts = () => ({
      panel: top(q('#tidings-panel')),
      list: top(q('#tidings-list')),
      header: top(q('#tidings-list > .tidings-head')),
      toolbar: top(q('#tidings-list > .tidings-band')),
      rows: top(q('#tidings-list > :last-child')),
      card: top(q('div.bkK > div.nH')),
      email: top(q('html[data-tidings-stage^="read"] h2.hP')),
      gmail: top(q('div.aeN')),
    });
    const now = () => {
      const up = q('div.b8.UC.bAp:not([data-tidings-notice])');
      const gmails = up && (up.querySelector('.vh').checkVisibility({ visibilityProperty: true }) ? 'shown' : 'hidden');
      return [gmails && `Gmail's ${gmails}`, q('[data-tidings-notice]') && 'ours', !q('body > div.vY.nq') && 'Loading'].filter(Boolean).join(', ') || 'none';
    };
    const run = (window.__run = { seen: {}, tops: {} });
    const look = () => {
      if (window.__run !== run) return;
      const state = now();
      run.seen[state] = (run.seen[state] ?? 0) + 1;
      for (const [part, at] of Object.entries(parts())) if (at !== null) (run.tops[part] ??= {})[at] = state;
      requestAnimationFrame(look);
    };
    look();
  });
/** What was seen since: the notices, and each part with every place it started at. */
const seen = async () => {
  const run = await page.evaluate(() => {
    const { __run } = window;
    window.__run = null;
    return __run;
  });
  console.log('     frames: ' + JSON.stringify(run.seen));
  return { notices: Object.keys(run.seen), tops: Object.fromEntries(Object.entries(run.tops).map(([part, at]) => [part, Object.keys(at).map(Number)])) };
};
const frames = (n) => page.evaluate((k) => new Promise((done) => { const next = () => (k-- ? requestAnimationFrame(next) : done()); next(); }), n);
/** Gmail's notice goes, as after its ten seconds. */
const goes = () => page.evaluate(() => window.gmail.unnote());
const hushed = (on) => until(page, (want) => document.documentElement.hasAttribute('data-tidings-hushed') === want, on, 20_000);
/** Where all of it starts, alone and beside an email. (Our list's header is 60px high, the toolbar 38.) */
const stood = (tops) => Object.fromEntries(Object.entries(tops).sort());
const LIST = { panel: [64], list: [64], header: [64], toolbar: [124], rows: [162], gmail: [64] };
const both = (all, ...some) => some.map((x) => all.includes(x));

const allRows = () => until(page, () => document.querySelectorAll('#tidings-list [data-tidings-row]').length === 6);

// ---- the page as it is without a notice ----
// (Gmail is at its inbox here with nothing asked of it: where it stands on page 2 already it opens nothing there.)
await open('1', { mails: MAILS, page: 3, ahead: false });
await allRows();
check('the element of the notice is a line of the page, 18px high', await page.evaluate(() => document.querySelector('div.b8.UC').getBoundingClientRect().height), 18);

// ---- e on unread mail of page 2: it is opened behind our list, and made unread again ----
await watch();
for (let i = 0; i < 4; i++) await press('j');
await press('e');
await hushed(true);
await frames(20);
await goes();
await hushed(false);
await frames(5);
let s = await seen();
check('a notice nobody asked for came, stood hidden and went', both(s.notices, "Gmail's shown", "Gmail's hidden", 'none'), [true, true, true]);
check('and nothing moved for it', stood(s.tops), stood(LIST));

// ---- z once Gmail's Undo is gone ----
await watch();
await press('z');
await hushed(true);
await frames(20);
await press('k');
await press('e');
await until(page, () => !document.documentElement.hasAttribute('data-tidings-hushed') && !!document.querySelector('.b8.UC.bAp #link_undo'), null, 20_000);
await frames(5);
s = await seen();
check("a hidden notice for z, then Gmail's own for the next e, which shows", both(s.notices, "Gmail's hidden", "Gmail's shown"), [true, true]);
check('and nothing moved for either', stood(s.tops), stood(LIST));

// ---- a Refresh ----
await goes();
await watch();
await page.evaluate(() => {
  const strip = document.querySelector('body > div.vY');
  strip.className = 'vY';
  strip.firstElementChild.style.display = '';
});
await frames(5);
await page.evaluate(() => {
  const strip = document.querySelector('body > div.vY');
  strip.className = 'vY nq';
  strip.firstElementChild.style.display = 'none';
});
await frames(5);
s = await seen();
check('"Loading..." comes and goes, and nothing moves for it', [s.notices.includes('Loading'), stood(s.tops)], [true, stood(LIST)]);

// ---- our own notice ----
await open('1');
await taken(false);
await watch();
await press('e');
// (One of Gmail's own takes ours away: ours comes last here.)
await page.evaluate(() => {
  window.__note = setInterval(() => document.querySelector('[data-tidings-notice]') || window.gmail.note('Message sent.', null), 300);
});
await oursUp();
await page.evaluate(() => clearInterval(window.__note));
await frames(20);
await page.locator('[data-tidings-notice] div.bBe').click();
await frames(5);
await goes();
await frames(5);
s = await seen();
check("our notice came, stood over Gmail's and was closed", both(s.notices, "Gmail's shown", "Gmail's hidden, ours", 'none'), [true, true, true]);
check('and nothing moved for it', stood(s.tops), stood(LIST));

await press('e');
await oursUp();
await frames(20);
check('nor alone', await page.evaluate(() => document.querySelector('#tidings-list').getBoundingClientRect().top), 64);

// ---- an email open beside our list ----
await open('1', { split: true });
await press('Enter');
await stageIs(page, 'read-split');
await page.waitForTimeout(800);
const email = await page.evaluate(() => Math.round(document.querySelector('h2.hP').getBoundingClientRect().top * 100) / 100);
await watch();
// (The two archives are taken back by a trip of Gmail's to All Mail: its own Undo is for the last one alone. Live round 26, STOP 2.)
for (const key of ['e', 'e']) await press(key);
await until(page, () => window.gmail.did.length === 2);
for (const key of ['z', 'z']) await press(key);
await hushed(true);
await frames(20);
s = await seen();
delete s.tops.email;
check('an email open: a hidden notice came, and nothing moved for it', [s.notices.includes("Gmail's hidden"), stood(s.tops)], [true, stood({ ...LIST, card: [64] })]);
// (The email that comes up glides to its place. Once it is there it stays there, too.)
await page.waitForTimeout(1000);
await watch();
await frames(5);
await goes();
await hushed(false);
await frames(5);
s = await seen();
check('nor as it went, the text of the email as little as the rest', [s.notices, stood(s.tops)], [["Gmail's hidden", 'none'], stood({ ...LIST, card: [64], email: [email] })]);

// ---- a strip that takes room ----
const tops = () => page.evaluate(() => ['#tidings-panel', '#tidings-list', '#tidings-list > :last-child', 'div.bkK > div.nH', 'h2.hP', 'div.aeH', 'div.aeN'].map((q) => Math.round(document.querySelector(q).getBoundingClientRect().top * 100) / 100));
const before = await tops();
await page.evaluate(() => {
  const strip = document.createElement('div');
  strip.id = 'fake-strip';
  strip.style.height = '32px';
  document.querySelector('div.tVu25').append(strip);
});
await frames(3);
const during = await tops();
await page.evaluate(() => document.getElementById('fake-strip').remove());
await frames(3);
check("a strip of Gmail's that takes room: ours and Gmail's go down by the same", during.map((y, i) => y - before[i]), before.map(() => 32));
check('and come back to where they were', await tops(), before);

report(b.errs);
await b.close();

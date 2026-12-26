// Mail that is brought back while another email is up is back in Gmail as well, and soon (the new structure): the email
// is left for it for a moment, in which the user touches nothing, and nobody sees that (the trip in lib/core/runner.ts,
// lib/screen/stay.ts). Seen on real Gmail in live round 24: e e, z z, and Gmail had both archived for as long as an
// email stayed up. Every frame that is painted is looked at:
// - e e z z with an email up, and nothing after that: both are in Gmail's inbox a few seconds later. The email stands
//   where it stood all along, as far down as it was read, and no frame shows an empty place or another email.
// - The tab loaded anew right behind the second z, on that email: the next tab does it, with the email up.
// - A key in the middle of it: the next email comes up, and Gmail is told all the same. (Every frame of that: v2-trip-key.mjs.)
// node e2e/v2-undo-open.mjs <extension dir> <the old stand-in page> <out dir>
import { check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, switchTab, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
await page.setViewportSize({ width: 1274, height: 911 });
const N = 20;
const MAILS = Array.from({ length: N }, (_, i) => mail(N - i, { unread: false }));
const press = (key) => page.keyboard.press(key);
const rest = (ms) => page.waitForTimeout(ms);
const inGmail = () => page.evaluate(() => window.gmail.query('inbox').map((f) => f.id));
const upIs = (n) => until(page, (id) => document.documentElement.getAttribute('data-tidings-stage') === 'read-split' && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === id, idOf(n));
const TALL = 'div.a3s { min-height: 2400px; background: linear-gradient(#fff, #000); }';

/** The third email is up, 300px down in it. The first two were archived with e, Gmail's Undo for them is gone, and z z has them back in our list. */
async function broughtBack() {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, split: true }, TALL));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, N);
  await rest(500);
  await press('Enter');
  await upIs(N);
  for (const n of [N - 1, N - 2]) {
    await press('e');
    await upIs(n);
    await rest(600);
  }
  await until(page, ([a, c]) => !window.gmail.query('inbox').some((f) => f.id === a || f.id === c), [idOf(N), idOf(N - 1)]);
  // (Another change that Gmail is told after them, so that its own Undo is for neither of the two.)
  await page.evaluate(() => document.querySelector('div.bBe')?.click());
  await rest(400);
  await page.evaluate(() => (document.querySelector('div[role="main"] h2.hP').closest('div.Tm').scrollTop = 300));
  await rest(200);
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
        there: !!body && !!el && (still ? still.contains(el) : !!el.closest('div.a3s')),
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
const title = (n) => MAILS.find((m) => m.id === idOf(n)).subject;
const back = (ms = 15_000) => until(page, ([a, c]) => [a, c].every((id) => window.gmail.query('inbox').some((f) => f.id === id)), [idOf(N), idOf(N - 1)], ms);

// ---- nothing is pressed after the second z ----
await broughtBack();
await film();
await press('z');
await rest(150);
await press('z');
const from = Date.now();
await back();
console.log(`     both are back in Gmail ${Date.now() - from} ms after the second z`);
await until(page, () => !document.getElementById('tidings-email-still'));
await rest(500);
const frames = await seen();
if (process.env.FILM) console.log(JSON.stringify(frames));
check('Gmail left the email for it', new Set(frames.map(({ now }) => now.gmail)).size > 1, true);
check('no frame shows an empty place, or another email', frames.filter(({ now }) => !now.there || now.email !== title(N - 2)), []);
check('the email stands in one place all along', new Set(frames.map(({ now }) => now.top)).size, 1);
await upIs(N - 2);
check('it is as far down as it was read', await page.evaluate(() => document.querySelector('div[role="main"] h2.hP').closest('div.Tm').scrollTop), 300);
check('the inbox is as it was before the first e', (await inGmail()).length, N);

// ---- the tab is loaded anew before Gmail was told ----
await broughtBack();
await press('z');
await rest(100);
await press('z');
const box = await page.evaluate(() => [...window.gmail.box.values()]);
const gone = box.filter((f) => !f.inbox).map((f) => f.id);
check('Gmail has at least one of them archived still, as the tab goes', gone.length > 0, true);
b.serve(await fakeGmail({ mails: MAILS.map((m) => ({ ...m, inbox: !gone.includes(m.id) })), quirks: { bySelf: 0 }, split: true }, TALL), { same: true });
await page.reload();
await upIs(N - 2);
await back();
check('the next tab has them back, with the email up', (await inGmail()).length, N);
await until(page, () => !document.getElementById('tidings-email-still'));
await upIs(N - 2);

// ---- a key while Gmail is away ----
await broughtBack();
await press('z');
await rest(100);
await press('z');
await until(page, () => !!document.getElementById('tidings-email-still'));
await press('j');
await upIs(N - 3);
check('the picture of the one before goes as the next one comes', await page.evaluate(() => !!document.getElementById('tidings-email-still')), false);
await back();
check('and both are back in Gmail all the same', (await inGmail()).length, N);

report(b.errs);
await b.close();

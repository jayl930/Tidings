// More bundles than a low window has room for, in a real browser on the stand-in for Gmail's page (e2e/lib/v2.mjs). Gmail's
// row takes its height from what is in it, so a panel as tall as its bundles would make the page run past the window
// (live 2026-12-21).
// - The panel's list scrolls, its foot stays in the window, and the page is no higher than the window.
// - The arrows, Home and End bring the bundle they go to into sight, all of it, in both directions.
// - A bundle that is cleared, the next one hanging under the edge of the panel's list: once the cleared one is gone that
//   one is in sight, so nothing is scrolled, and no row above it moves in any frame. (It was brought into sight where it
//   still showed, before it glided up, and every row jumped by 20 to 35px: live 2026-12-23.)
import { boxes, check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, launch, mail, panel, report, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const N = 24;
const LABELS = Array.from({ length: N }, (_, i) => `Label ${String(i + 1).padStart(2, '0')}`);

/** One mail for each label, and a window this high. */
async function open(height) {
  await page.setViewportSize({ width: 1280, height });
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  b.serve(await fakeGmail({ quirks: { bySelf: 0 }, mails: LABELS.map((l, i) => mail(N - i, { unread: false, labels: [l] })) }));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await until(page, (n) => document.getElementById('tidings-panel').shadowRoot.querySelectorAll('.bun[data-key^="label:"]').length === n, N);
}
/** The bundle that is lit, how much of its row is out of the part of the panel's list in sight, and how far that is scrolled. */
const lit = () =>
  page.evaluate(() => {
    const root = document.getElementById('tidings-panel').shadowRoot;
    const list = root.querySelector('.list');
    const on = root.querySelector('.bun.on');
    const [r, l] = [on, list].map((el) => el?.getBoundingClientRect());
    return { on: on?.getAttribute('data-key') ?? null, out: on ? Math.round(Math.max(0, l.top - r.top, r.bottom - l.bottom)) : null, down: list.scrollTop };
  });
/** The foot of the panel ends in the window, its list has more than it shows, and the page is as high as the window and not scrolled. */
const fits = async () => {
  const [p, x] = [await panel(page), await boxes(page)];
  const more = await page.evaluate(() => ((l) => l.scrollHeight > l.clientHeight + 100)(document.getElementById('tidings-panel').shadowRoot.querySelector('.list')));
  const high = page.viewportSize().height;
  return { more, foot: p.foot && p.foot[1] + p.foot[3] <= high, under: p.list && p.foot && p.list[1] + p.list[3] <= p.foot[1] + 0.5, over: Math.max(0, x.over), scrolled: x.scrolled };
};
const FITS = { more: true, foot: true, under: true, over: 0, scrolled: [0, 0] };

for (const height of [330, 480]) {
  const how = `a window of ${height}px`;
  await open(height);
  check(`${how}: the panel's list scrolls, its foot is in the window, the page is no higher`, await fits(), FITS);

  // The wheel over the panel scrolls its list, and nothing else.
  const at = (await panel(page)).list;
  await page.mouse.move(at[0] + 60, at[1] + at[3] / 2);
  await page.mouse.wheel(0, 200);
  await page.waitForTimeout(300);
  check(`${how}: the wheel scrolls it, and not the page`, [(await lit()).down > 0, await fits()], [true, FITS]);

  // From the first entry to the last with the arrows, and back.
  await page.mouse.move(0, 0);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Home');
  const keys = (await panel(page)).rows.map((r) => r.key);
  for (const [key, way] of [['ArrowDown', keys.slice(1)], ['ArrowUp', keys.slice(0, -1).reverse()]]) {
    const seen = [];
    for (let i = 0; i < way.length; i++) {
      await page.keyboard.press(key);
      seen.push(await lit());
    }
    check(`${how}, ${key}: it goes from one to the next`, seen.map((s) => s.on), way);
    check(`${how}, ${key}: each is in sight, all of it`, seen.filter((s) => s.out), []);
    check(`${how}, ${key}: the panel's list was scrolled for that`, new Set(seen.map((s) => s.down)).size > 3, true);
  }
  for (const [key, to] of [['End', keys.at(-1)], ['Home', keys[0]]]) {
    await page.keyboard.press(key);
    const s = await lit();
    check(`${how}, ${key}: that one is in sight`, [s.on, s.out], [to, 0]);
  }
  check(`${how}: the foot is where it was, the page as high`, await fits(), FITS);
}

// ---- a bundle is cleared, the next one is just under the edge ----
for (const [how, keys] of [['with e on its last mail', ['e']], ['with e in the panel', ['ArrowLeft', 'e']]]) {
  await open(480);
  const all = (await panel(page)).rows.map((r) => r.key);
  const [this_, next] = [all[8], all[9]];
  await page.evaluate((k) => ((r) => (r.parentElement.scrollTop = r.offsetTop - 100))(document.getElementById('tidings-panel').shadowRoot.querySelector(`[data-key="${k}"]`)), this_);
  await clickBundle(page, this_);
  await until(page, (k) => document.getElementById('tidings-panel').shadowRoot.querySelector('.bun.on')?.getAttribute('data-key') === k, this_);
  await page.mouse.move(0, 0);
  for (const key of keys.slice(0, -1)) await page.keyboard.press(key);
  await page.waitForTimeout(1000);
  const from = await page.evaluate((next) => {
    const root = document.getElementById('tidings-panel').shadowRoot;
    const list = root.querySelector('.list');
    const row = root.querySelector(`[data-key="${next}"]`);
    // (20px of the next one are out of sight.)
    list.scrollTop = row.offsetTop + row.offsetHeight - 20 - list.clientHeight;
    const above = [...root.querySelectorAll('.bun')][6];
    window.__frames = [];
    const look = () => {
      window.__frames.push([list.scrollTop, Math.round(above.getBoundingClientRect().top)]);
      requestAnimationFrame(look);
    };
    look();
    const [r, l] = [row, list].map((el) => el.getBoundingClientRect());
    return [list.scrollTop > 0, Math.round(r.bottom - l.bottom)];
  }, next);
  check(`cleared ${how}: before it the next bundle is 20px out of sight`, from, [true, 20]);
  await page.keyboard.press(keys.at(-1));
  await until(page, (k) => document.getElementById('tidings-panel').shadowRoot.querySelector('.bun.on')?.getAttribute('data-key') === k, next);
  await page.waitForTimeout(1500);
  const frames = await page.evaluate(() => window.__frames);
  check(`cleared ${how}: nothing is scrolled, and no row above it moves in any frame`, [frames.length > 20, new Set(frames.map(String)).size], [true, 1]);
  const s = await lit();
  check(`cleared ${how}: the next one is on screen, and in sight`, [s.on, s.out, (await panel(page)).rows.some((r) => r.key === this_)], [next, 0, false]);
}
report(b.errs);
await b.close();

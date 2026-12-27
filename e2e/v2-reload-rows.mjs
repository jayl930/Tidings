// F5 far down an inbox of several of Gmail's pages, in the new structure (lib/core/lastInbox.ts, live round 26, F), in
// both layouts, looked at in every frame that is painted:
// - with the cursor on a row of a further page: no other row has the cursor in any frame, and our list stands scrolled as
//   it was;
// - with the email of that row up in the split layout: its row is in our list with the cursor on it, in sight, as soon as
//   our list is there, with all the others above and below it; j and k go on from it;
// - Escape leaves the cursor on it in the next frame, and no row comes or goes from then on, while Gmail reads its pages.
import { b, gmail, known, uniq } from './lib/first.mjs';
import { check, report, toInbox, until } from './lib/v2.mjs';

const ROWS = 24;
const rows = (page) => until(page, () => !!document.querySelector('#tidings-list [data-tidings-row]')?.offsetHeight && !document.querySelector('[data-grey]'), null, 30_000);
await b.ctx.addInitScript(() => {
  if (!/^\/mail\//.test(location.pathname)) return;
  const marks = (window.__marks = []);
  const look = () => {
    const list = document.querySelector('#tidings-list');
    const all = list?.querySelectorAll('[data-tidings-row]') ?? [];
    if (all.length && list.checkVisibility({ visibilityProperty: true, opacityProperty: true })) {
      const on = list.querySelector('tr.btb');
      const box = on?.getBoundingClientRect();
      const now = JSON.stringify([on?.getAttribute('data-tidings-row').slice(-2) ?? null, all.length, !!box && box.top >= list.getBoundingClientRect().top && box.bottom <= innerHeight]);
      if (now !== marks.at(-1)) marks.push(now);
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});
const marks = (page) => page.evaluate(() => window.__marks.splice(0).map((x) => JSON.parse(x)));
const now = (page) =>
  page.evaluate(() => {
    const on = document.querySelector('#tidings-list tr.btb');
    const scroller = on?.closest('.tf');
    return { on: on?.getAttribute('data-tidings-row').slice(-2) ?? null, down: on ? Math.round(on.getBoundingClientRect().top - scroller.getBoundingClientRect().top) : null, scroll: Math.round(scroller?.scrollTop ?? -1) };
  });
const reads = (page, stage) => until(page, (stage) => document.documentElement.getAttribute('data-tidings-stage') === stage && !!document.querySelector('div[role="main"] h2.hP') && !document.getElementById('tidings-email-still'), stage, 15_000);

for (const split of [false, true]) {
  const where = split ? 'split layout' : 'alone';
  const o = { split, page: 5 };
  const page = await known('1', o);
  await page.setViewportSize({ width: 1400, height: 520 });
  const anew = async () => {
    b.serve(await gmail(o), { same: true });
    await page.reload();
    await rows(page);
  };
  await toInbox(page);
  await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, ROWS, 30_000);
  for (let i = 0; i < 16; i++) await page.keyboard.press('j'), await page.waitForTimeout(40);
  await page.waitForTimeout(800);
  // (Scrolled on by hand: the row is not where a key would have it.)
  await page.evaluate(() => void (document.querySelector('#tidings-list tr.btb').closest('.tf').scrollTop += 60));
  await page.waitForTimeout(1500);
  const was = await now(page);
  await anew();
  await page.waitForTimeout(6000);
  const seen = uniq(await marks(page), ([on]) => on).filter((on) => on !== null);
  check(`${where}: F5 on row 17: no other row has the cursor in any frame, and our list stands as it did`, [seen, await now(page)], [[was.on], was]);

  await page.keyboard.press('Enter');
  await reads(page, split ? 'read-split' : 'read');
  await page.waitForTimeout(1500);
  await anew().catch(() => {});
  if (!split) continue;
  await reads(page, 'read-split');
  await page.waitForTimeout(1500);
  check(`${where}: F5 with its email up: its row is there from the first frame of our list on, in sight, with all others`, uniq(await marks(page), (x) => x), [[was.on, ROWS, true]]);
  for (const [key, to] of [['j', -1], ['k', 0]]) {
    await page.keyboard.press(key);
    await page.waitForTimeout(1200);
    check(`${where}: ${key} goes on from it`, await page.evaluate(() => window.gmail.opened.slice(-2)), String(Number(was.on) + to).padStart(2, '0'));
  }
  await marks(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(8000);
  check(`${where}: Escape leaves the cursor on it, and no row comes or goes`, uniq(await marks(page), (x) => x), [[was.on, ROWS, true]]);
  await page.close();
}
report(b.errs);
await b.close();

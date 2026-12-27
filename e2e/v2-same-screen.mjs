// F5 in the new structure (lib/app/lastView.ts), frame by frame: the tab comes up on the screen it was on, as in the
// structure in use, where Gmail's own address is that of the bundle.
// - On a bundle: its name stands over our list from the first frame that has a header, there is no card of Home in any,
//   and the cursor is on the mail it was on, in sight, though that is far down.
// - With an email of the bundle up in the split layout: the bundle stands beside it.
// - On Home, Home. And a tab that comes to Gmail anew begins on Home as well.
import { b, gmail, known, print, uniq } from './lib/first.mjs';
import { check, clickBundle, ELSEWHERE, GMAIL, report, until } from './lib/v2.mjs';

const frames = (page) => page.evaluate(() => window.__film.map(({ t, frames, now }) => ({ t, frames, ...now })));
const rows = (page) => until(page, () => !!document.querySelector('#tidings-list [data-tidings-row]')?.offsetHeight && !document.querySelector('[data-grey]'), null, 30_000);
const now = (page) =>
  page.evaluate(() => {
    const on = document.querySelector('#tidings-list tr.btb');
    const box = on?.getBoundingClientRect();
    return { on: on?.getAttribute('data-tidings-row') ?? null, sight: !!box && box.top >= 0 && box.bottom <= innerHeight, rows: document.querySelectorAll('#tidings-list [data-tidings-row]').length, stage: document.documentElement.getAttribute('data-tidings-stage') };
  });
const names = (all) => uniq(all.filter((f) => f.header), (f) => f.header.split(' ')[0]);

for (const split of [false, true]) {
  const where = split ? 'split layout' : 'alone';
  const o = { split };
  const page = await known('1', o);
  await page.setViewportSize({ width: 1400, height: 420 });
  await clickBundle(page, 'label:Work');
  await page.waitForTimeout(600);
  for (let i = 0; i < 4; i++) await page.keyboard.press('j'), await page.waitForTimeout(80);
  await page.waitForTimeout(600);
  const was = await now(page);
  const anew = async () => {
    b.serve(await gmail(o));
    await page.reload();
    await rows(page);
    await page.waitForTimeout(1500);
    const all = await frames(page);
    print(where, all);
    return all;
  };
  const list = await anew();
  check(`${where}: F5 on a bundle: its name stands over our list from the first frame on, and there is no card of Home`, [names(list), uniq(list, (f) => f.cards.length)], [['Work'], [0]]);
  check(`${where}: with the cursor on the same mail, in sight`, await now(page), { ...was, sight: true });
  await page.keyboard.press('Enter');
  await until(page, () => /^read/.test(document.documentElement.getAttribute('data-tidings-stage')) && !!document.querySelector('div[role="main"] h2.hP'), null, 15_000);
  await page.waitForTimeout(1200);
  const up = await now(page);
  if (split) {
    const beside = await anew();
    check(`${where}: F5 with an email of it up: the bundle stands beside that`, [names(beside), await now(page)], [['Work'], up]);
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  await clickBundle(page, 'home');
  await page.waitForTimeout(600);
  check(`${where}: F5 on Home: Home`, names(await anew()), ['Home']);
  await clickBundle(page, 'label:Work');
  await page.waitForTimeout(600);
  b.serve(await gmail(o));
  await page.goto(ELSEWHERE);
  await page.goto(GMAIL + '#inbox');
  await rows(page);
  check(`${where}: a tab that comes to Gmail anew begins on Home`, names(await frames(page)), ['Home']);
  await page.close();
}
report(b.errs);
await b.close();

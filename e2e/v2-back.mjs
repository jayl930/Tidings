// After an email is closed our list stands as it did before it, to the pixel (lib/screen/still.ts), in a real browser with
// the extension loaded and the tab switched to the new structure. Seen on real Gmail in live round 19: in "View all" the
// list stood 340px off after Escape, with another row at the top. Beside an email the rows are twice as high, and j and k
// had scrolled the list there.
// - In the split layout and without it, in "View all" and in the whole inbox, with rows in the thousands of pixels: the
//   email of a row in the upper part of what is in sight, and of one at its end.
// - Escape right away, after j and k back to the same row, and after the wheel over the list beside the email.
// - After j to a row that was not in sight then, that row is in sight.
import { ACCOUNT, begun, check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, launch, mail, report, stageIs, switchTab, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
await page.setViewportSize({ width: 1274, height: 911 });
const wait = (ms) => page.waitForTimeout(ms);
const old = { inbox: false, trash: false };
const N = 260;
/** Every other one was archived. */
const MAILS = [...Array.from({ length: N }, (_, i) => mail(N + 1 - i, { labels: ['Work'], unread: false, ...(i % 2 ? old : {}) })), mail(1)];
await b.keep('settings:' + ACCOUNT, { pinned: ['Work'] });

const rowsIn = () => until(page, () => document.querySelectorAll('#tidings-list [data-tidings-row]').length > 90);
async function open(split, view) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ mails: MAILS, page: 100, split, quirks: { bySelf: 0 } }));
  await page.goto(GMAIL + '#inbox');
  await stageIs(page, 'list');
  await begun(page);
  if (view === 'inbox') await toInbox(page);
  else {
    await clickBundle(page, 'label:Work');
    await wait(300);
    await page.keyboard.press('v');
  }
  await rowsIn();
  await wait(1500);
}
/** How far our list is scrolled, the topmost row that is in sight whole, the cursor's, and whether that is in sight whole. */
const stands = () =>
  page.evaluate(() => {
    const list = document.querySelector('#tidings-list .tf');
    const [box, sight] = [list.getBoundingClientRect(), list.clientHeight];
    const rows = [...list.querySelectorAll('[data-tidings-row]')].map((r) => [r.getAttribute('data-tidings-row'), r.getBoundingClientRect(), r.classList.contains('btb')]);
    const cursor = rows.find((r) => r[2]);
    return { scroll: list.scrollTop, top: rows.find((r) => r[1].top >= box.top)[0], cursor: cursor?.[0], seen: !!cursor && cursor[1].top >= box.top && cursor[1].bottom <= box.top + sight };
  });

/** The email of the `i`th row in sight is opened by a click, `keys` are pressed, and Escape. */
async function read(split, i, keys) {
  await page.evaluate(() => (document.querySelector('#tidings-list .tf').scrollTop = 1613));
  await wait(150);
  const y = await page.evaluate((i) => {
    const { top } = document.querySelector('#tidings-list .tf').getBoundingClientRect();
    return [...document.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => r.getBoundingClientRect()).filter((r) => r.top >= top)[i].top + 20;
  }, i);
  const { scroll, top } = await stands();
  await page.mouse.click(700, y);
  await stageIs(page, split ? 'read-split' : 'read');
  await wait(400);
  for (const k of keys) {
    if (k !== 'wheel') await page.keyboard.press(k);
    else {
      await page.mouse.move(300, 500);
      await page.mouse.wheel(0, 700);
    }
    await wait(350);
  }
  await page.keyboard.press('Escape');
  await stageIs(page, 'list');
  await wait(500);
  return { was: { scroll, top }, is: await stands() };
}

for (const [split, view] of [[true, 'all'], [true, 'inbox'], [false, 'all']]) {
  await open(split, view);
  const where = `${view === 'all' ? '"View all"' : 'the inbox'}${split ? ', split layout' : ''}`;
  for (const [i, keys] of [[5, []], [16, []], [16, ['j', 'k']], ...(split ? [[16, ['j', 'j', 'j', 'k', 'k', 'k']], [5, ['wheel']]] : [])]) {
    const { was, is } = await read(split, i, keys);
    check(`${where}: row ${i} in sight, ${keys.join(' ') || 'nothing'}, and Escape: the list stands as before`, [is.scroll, is.top, is.seen], [was.scroll, was.top, true]);
  }
  const { is } = await read(split, 16, ['j', 'j', 'j']);
  check(`${where}: on to an email further down than was in sight: its row is in sight`, is.seen, true);
}

report(b.errs);
await b.close();

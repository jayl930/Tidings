// The scroll bars of our list and of the email (lib/engine/scrollBars.ts), as they are painted (on Gmail's page as it was
// seen live: e2e/lib/v2.mjs), with the scroll bars Playwright otherwise leaves out.
// - 6px wide, 3px from the edge and clear of both ends, in a room of 12px that is there all the time: also beside a list
//   with a row or two and an email of one line, so rows and text are as wide as beside long ones.
// - Not seen at rest, nor in any frame while the keys go through the list and the emails. Seen while the wheel turns over
//   them, each for itself, and gone after that, by degrees.
// - Held with the mouse it is seen, and it scrolls.
// node e2e/v2-scroll-bars.mjs <extension dir>
import { record } from './lib/frames.mjs';
import { check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, stageIs, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2], '', { bars: true });
const page = await b.ctx.newPage();
await page.setViewportSize({ width: 1316, height: 800 });
const rest = (ms = 700) => page.waitForTimeout(ms);
const LIST = '#tidings-list .tf';
const EMAIL = 'div.nH.bkK > div.nH div.Tm';
/** (Rows and text are out of sight: whatever is dark in the room of a bar is that bar.) */
const CSS = 'div.a3s, #tidings-list td { visibility: hidden; }';

async function open(many, high = 1600) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  b.serve(await fakeGmail({ mails: Array.from({ length: many }, (_, i) => mail(many - i, { unread: false })), split: true, quirks: { bySelf: 0 } }, `${CSS} div.a3s { min-height: ${high}px; }`));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, many);
  await page.keyboard.press('Enter');
  await stageIs(page, 'read-split');
  await until(page, (id) => document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === id, idOf(many));
  await rest(1000);
}
const boxes = () =>
  page.evaluate((all) => all.map((q) => {
    const el = document.querySelector(q);
    const r = el.getBoundingClientRect();
    return { right: r.right, top: r.top + el.clientTop, bottom: r.bottom, room: el.offsetWidth - el.clientWidth, wide: Math.round(el.firstElementChild.getBoundingClientRect().width), middle: r.left + r.width / 2 };
  }), [LIST, EMAIL]);
/** The bar in this room, in a frame: how dark it is, of 255 (0: none is seen), its top and bottom, and how wide. */
function barIn(png, at) {
  const dark = (x, y) => 255 - png.data[(Math.round(y) * png.width + Math.round(x)) * png.channels];
  const ys = [];
  // (Not the last 16px: there the card is round.)
  for (let y = Math.ceil(at.top); y < Math.min(at.bottom - 16, png.height); y++) if (dark(at.right - 6, y) > 9) ys.push(y);
  if (!ys.length) return { dark: 0 };
  const y = ys[Math.floor(ys.length / 2)];
  const xs = Array.from({ length: at.room }, (_, i) => Math.floor(at.right) - at.room + i).filter((x) => dark(x, y) > 60);
  return { dark: dark(at.right - 6, y), top: ys[0] - at.top, wide: xs.length, off: Math.round(at.right - 1 - xs.at(-1)) };
}

await open(60);
const rec = await record(page);
const long = await boxes();
check('both have a room of 12px', long.map((x) => x.room), [12, 12]);
await rec.now();
rec.cut();
for (const k of ['j', 'j', ...Array(12).fill('j'), 'k', 'k']) {
  await page.keyboard.press(k);
  await rest(120);
}
await rest();
await rec.now();
const byKeys = rec.cut();
check('through list and emails by the keys no bar is seen in any frame', [byKeys.length > 20, byKeys.filter((png) => long.some((at) => barIn(png, at).dark)).length], [true, 0]);

for (const [i, what] of ['our list', 'the email'].entries()) {
  await page.mouse.move(long[i].middle, 500);
  await rest(1200);
  await rec.now();
  rec.cut();
  for (let n = 0; n < 5; n++) {
    await page.mouse.wheel(0, 40);
    await rest(200);
  }
  await rest(1300);
  await rec.now();
  const frames = rec.cut();
  const [its, other] = [i, 1 - i].map((n) => frames.map((png) => barIn(png, long[n])));
  const most = its.reduce((a, c) => (c.dark > a.dark ? c : a), { dark: 0 });
  check(`${what}, by the wheel: its bar is grey, 6px wide and 3px from the edge`, [Math.abs(most.dark - 101) <= 3, most.wide, most.off], [true, 6, 3]);
  check(`${what}: and it keeps clear of the upper end`, its.filter((x) => x.dark && x.top < 4), []);
  const from = its.findIndex((x) => x.dark);
  const goes = its.slice(from).map((x) => x.dark);
  check(`${what}: seen at once and for as long as the wheel turns, then it goes by degrees, and is gone`, [goes.some((v, n) => n && v > goes[n - 1] + 3), goes.some((v) => v > 0 && v < 90), goes.at(-1)], [false, true, 0]);
  check(`${what}: the other bar is not seen`, other.filter((x) => x.dark).length, 0);
}

// Held with the mouse.
await page.evaluate((q) => (document.querySelector(q).scrollTop = 0), EMAIL);
await page.mouse.move(long[1].right - 6, long[1].top + 30);
await page.mouse.down();
await page.mouse.move(long[1].right - 6, long[1].top + 130, { steps: 5 });
await rest(1200);
await rec.now();
check('held with the mouse the bar scrolls the email, and is seen for as long', [await page.evaluate((q) => document.querySelector(q).scrollTop > 100, EMAIL), Math.abs(barIn(rec.cut().at(-1), long[1]).dark - 101) <= 3], [true, true]);
await page.mouse.up();
await rec.stop();

await open(2, 20);
check('a list of two rows and a short email: nothing to scroll, and all is as wide as beside a long one', (await boxes()).map((x) => [x.room, x.wide]), long.map((x) => [x.room, x.wide]));

report(b.errs);
await b.close();

// The word that a change could not be made, in the new structure (lib/screen/notice.ts, lib/engine/notice.ts),
// in a real browser with the extension loaded and the tab switched to it, on the stand-in of the unit tests in
// a real tab (e2e/lib/v2.mjs), made to take no press of its buttons where a change is to fail. (Where it stands with
// the panel folded, beside an email and over a notice of Gmail's: v2-notice-place.mjs.)
// - e, and Gmail does not take it: the row leaves our list at once, comes back, and our notice says so, in
//   Gmail's own notice area, announced as Gmail's is;
// - a later archive that works brings Gmail's own notice, and ours is gone;
// - Gmail's own notice and ours stand at the same place, 24px in from the left edge of our list; and in Gmail's own
//   place when nothing of ours runs. Both are 52px high (how wide goes by the words), 24px from the window's bottom,
//   laid out alike inside, and cover no part of our panel;
// - the button on ours takes it away, by a click and by Enter (which opens no email), and the next change that
//   cannot be made shows it again; under the pointer it has the round shade Gmail's has, also where no rule of
//   Gmail's reaches it;
// - left alone it goes by itself after its ten seconds (waited for: the page has no way to shorten them).
import { check, idOf, launch, report, sight } from './lib/v2.mjs';
import { at, CANNOT, MAILS, noticing, place } from './lib/noticing.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const { open, taken, notices, press, oursUp, oursGone, gmailsUp } = noticing(b, page);
const ALL = MAILS.map((m) => m.id);
const but = (...ns) => ALL.filter((id) => !ns.map(idOf).includes(id));
const boxes = [];
/** For whoever reads the run: the boxes as they were. */
const note = (state, whose, x) => boxes.push(`${state}: ${whose} [${x?.box?.join(', ')}], our list from ${n.list}`);
let n;

// ---- Gmail without us: where its own notice stands ----
await open('none');
await page.evaluate((id) => window.gmail.rowEl(id).querySelector('li.bqX.brq').click(), idOf(5));
await gmailsUp();
n = await notices();
check("plain: Gmail's notice stands 24px right of where its menu ends", place(n.gmails), { ...at(68), covers: null });
note('without us', "Gmail's", n.gmails);
/** What stands behind the button of a notice, away from the pointer and under it. */
const shade = async (sel) => {
  const look = () => page.evaluate((s) => {
    const cs = getComputedStyle(document.querySelector(s), '::before');
    return [cs.content, cs.position, cs.top, cs.left, cs.width, cs.height, cs.borderRadius, cs.backgroundColor, cs.opacity];
  }, sel);
  await page.mouse.move(600, 300);
  const off = await look();
  await page.locator(sel).hover();
  const on = await look();
  await page.mouse.move(600, 300);
  return { off: off[7], on };
};
const gmailsShade = await shade('div.b8.UC.bAp div.bBe');
check("plain: Gmail's button has a round shade under the pointer", [gmailsShade.on[7], gmailsShade.off === gmailsShade.on[7]], ['rgba(255, 255, 255, 0.08)', false]);
await page.locator('div.b8.UC.bAp div.bBe').click();
n = await notices();
check("plain: Gmail's own button takes Gmail's notice away", [n.gmails.up, n.gmails.box], [false, null]);

// ---- e, and Gmail does not take it ----
await open('1');
await taken(false);
await press('e');
let s = await sight(page);
check('e: the row leaves our list at once, and nothing is said yet', [s.rows, (await notices()).ours], [but(6), null]);
await oursUp();
const from = Date.now();
s = await sight(page);
n = await notices();
check('Gmail did not take it: the row is back, and our notice says so', [s.rows, n.ours.says], [ALL, CANNOT]);
check("it stands right after Gmail's own, announced as Gmail's is", [n.ours.after, n.ours.role, n.ours.live, n.ours.atomic], [true, 'alert', 'assertive', 'true']);
check('panel wide: our notice starts 24px in from the left edge of our list', [n.panel, n.list, place(n.ours)], ['wide', 68 + 264, at(332)]);
note('panel wide', 'ours', n.ours);
await oursGone(15_000);
const stood = Date.now() - from;
check('left alone, it goes by itself after ten seconds', [stood > 9000, stood < 12_000], [true, true]);

// ---- a later archive that works ----
await press('e');
await oursUp();
await taken(true);
await press('e');
await gmailsUp();
await oursGone(1000);
n = await notices();
check("a later archive that works: Gmail's own notice, with its Undo, and ours is gone", [n.ours, n.gmails.up, n.gmails.undo], [null, true, true]);
check("panel wide: Gmail's own notice stands where ours did", place(n.gmails), at(332));
note('panel wide', "Gmail's", n.gmails);

// ---- the button that closes ours ----
// (No rule of Gmail's for it reaches ours here: the shade under the pointer is ours to give.)
await open('1', {}, 'div.b8[data-tidings-notice] div.bBe::before { content: none; background: none; }');
await taken(false);
const sent = () => page.evaluate(() => [document.activeElement === document.body, window.gmail.opened, document.documentElement.getAttribute('data-tidings-stage')]);
await press('e');
await oursUp();
check('our notice comes and the focus stays where it was', await sent(), [true, null, 'list']);
check("under the pointer its button has the shade Gmail's has", (await shade('[data-tidings-notice] div.bBe')).on, gmailsShade.on);
await page.locator('[data-tidings-notice] div.bBe').click();
check('a click on its button takes our notice away at once', (await notices()).ours, null);
await press('e');
await oursUp();
check('the next change that cannot be made shows it again', (await notices()).ours.says, CANNOT);
await page.locator('[data-tidings-notice] div.bBe').focus();
await press('Enter');
check('Enter on its button takes it away at once', (await notices()).ours, null);
await page.waitForTimeout(1000);
check('and opens no email', await sent(), [true, null, 'list']);
await press('e');
await oursUp();
n = await notices();
check('and the next one shows it again, at its place', [n.ours.says, place(n.ours)], [CANNOT, at(332)]);

for (const line of boxes) console.log(line);

report(b.errs);
await b.close();

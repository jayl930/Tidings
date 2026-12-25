// The word that a change could not be made, in the new structure (lib/screen/notice.ts, lib/engine/notice.ts),
// in a real browser with the extension loaded and the tab switched to it, on the stand-in of the unit tests in
// a real tab (e2e/lib/v2.mjs), made to take no press of its buttons where a change is to fail.
// - e, and Gmail does not take it: the row leaves our list at once, comes back, and our notice says so, in
//   Gmail's own notice area, announced as Gmail's is;
// - a later archive that works brings Gmail's own notice, and ours is gone;
// - Gmail's own notice and ours stand at the same place, also when ours comes while Gmail's is up, and it is
//   where the structure in use puts it: Gmail's own place moved by the panel's width, so 24px in from the
//   left edge of our list, with the panel wide, folded to its rail, and with an email beside the list; and in
//   Gmail's own place when nothing of ours runs. Both are 52px high (how wide goes by the words), 24px from
//   the window's bottom, laid out alike inside, and cover no part of our panel;
// - the button on ours takes it away, by a click and by Enter (which opens no email), and the next change that
//   cannot be made shows it again; under the pointer it has the round shade Gmail's has, also where no rule of
//   Gmail's reaches it;
// - left alone it goes by itself after its ten seconds (waited for: the page has no way to shorten them).
import { check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, sight, stageIs, switchTab, toInbox, until } from './lib/v2.mjs';

const ext = process.argv[2];
const b = await launch(ext);
const page = await b.ctx.newPage();
const MAILS = [6, 5, 4, 3, 2, 1].map((n) => mail(n));
const ALL = MAILS.map((m) => m.id);
const but = (...ns) => ALL.filter((id) => !ns.map(idOf).includes(id));
const INSET = 24;

/** A tab on Gmail's page: switched to the new structure ('1') or to neither ('none'). */
async function open(mode, setup = {}, css = '') {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, mode);
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, ...setup }, css));
  await page.goto(GMAIL + '#inbox');
  if (mode === 'none') await until(page, (n) => document.querySelectorAll('div[role="main"] tr.zA').length === n, MAILS.length);
  else await toInbox(page);
  // The first read of the inbox comes to its end.
  await page.waitForTimeout(2500);
}
const press = (key) => page.keyboard.press(key);
/** Whether Gmail takes the presses of its buttons from now on. */
const taken = (yes) => page.evaluate((on) => void (window.gmail.quirks = { ...window.gmail.quirks, dropped: on ? 0 : 1 }), yes);
/** Both notices: what each says and where its words' box stands (null: not in sight), our list's left edge, and the page's word for the panel. */
const notices = () =>
  page.evaluate(() => {
    const round = (v) => Math.round(v * 10) / 10;
    const at = (el) => {
      const r = el?.querySelector('.vh')?.getBoundingClientRect();
      return r && r.width && r.bottom > 0 ? [r.left, r.top, r.width, r.height].map(round) : null;
    };
    // Where the words and the button stand in the box: the words from its left edge and its top, the button from its right edge and its top.
    const inside = (el) => {
      const [b, w, c] = ['.vh', '.bAq', '.bBe'].map((s) => el?.querySelector(s)?.getBoundingClientRect());
      return b?.width && w && c ? [w.left - b.left, w.top - b.top, b.right - c.right, c.top - b.top, c.width, c.height].map(round) : null;
    };
    // How much of our panel the box covers, in px across and down.
    const side = document.getElementById('tidings-panel')?.getBoundingClientRect();
    const covers = (el) => {
      const r = el?.querySelector('.vh')?.getBoundingClientRect();
      if (!r?.width || !side?.width) return null;
      const [x, y] = [Math.min(r.right, side.right) - Math.max(r.left, side.left), Math.min(r.bottom, side.bottom) - Math.max(r.top, side.top)];
      return x > 0 && y > 0 ? [round(x), round(y)] : 'nothing';
    };
    const ours = document.querySelector('[data-tidings-notice]');
    const gmails = document.querySelector('div.b8.UC:not([data-tidings-notice])');
    const list = document.getElementById('tidings-list')?.getBoundingClientRect();
    return {
      ours: ours && { says: ours.textContent, box: at(ours), inside: inside(ours), covers: covers(ours), after: ours.previousElementSibling === gmails, role: ours.getAttribute('role'), live: ours.getAttribute('aria-live'), atomic: ours.getAttribute('aria-atomic') },
      gmails: { up: gmails.classList.contains('bAp'), says: gmails.querySelector('.bAq')?.textContent ?? null, box: at(gmails), inside: inside(gmails), covers: covers(gmails), undo: !!gmails.querySelector('#link_undo') },
      list: list && list.width ? Math.round(list.left * 10) / 10 : null,
      panel: document.documentElement.getAttribute('data-tidings-panel'),
    };
  });
const oursUp = () => until(page, () => !!document.querySelector('[data-tidings-notice]'), null, 40_000);
const oursGone = (ms) => until(page, () => !document.querySelector('[data-tidings-notice]'), null, ms);
const gmailsUp = () => until(page, () => !!document.querySelector('div.b8.UC.bAp:not([data-tidings-notice])'));
const CANNOT = "Couldn't archive the conversation.";
/** Where a notice stands: its left edge, its height, what is under it, what is where inside it, and what it covers of our panel. */
const place = (x) => x && { left: x.box?.[0], high: x.box?.[3], under: x.box && Math.round((800 - x.box[1] - x.box[3]) * 10) / 10, inside: x.inside, covers: x.covers };
/** The same for one that stands as it should, with our list's left edge at `left`. */
const at = (left) => ({ left: left + INSET, high: 52, under: 24, inside: [24, 18, 16, 16, 20, 20], covers: 'nothing' });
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
const wide = n.ours.box;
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

// ---- ours comes while Gmail's own is up ----
await open('1');
await taken(false);
await press('e');
// (Gmail shows notices of its own all the while, about something else and with no Undo: one is up when ours comes.)
await page.evaluate(() => {
  window.__note = setInterval(() => document.querySelector('[data-tidings-notice]') || window.gmail.note('Message sent.', null), 300);
});
await oursUp();
await page.evaluate(() => clearInterval(window.__note));
n = await notices();
check("ours comes while Gmail's is up: ours is what shows, in the same place, and Gmail's stays in the page as it is", [n.ours.says, n.ours.box, n.gmails], [CANNOT, wide, { up: true, says: 'Message sent.', box: null, inside: null, covers: null, undo: false }]);

// ---- the panel folded to its rail by hand ----
await open('1');
await b.keep('prefs', { collapsed: true });
await until(page, () => document.documentElement.getAttribute('data-tidings-panel') === 'rail');
await taken(false);
await press('e');
await oursUp();
n = await notices();
check('panel folded: our notice starts 24px in from the left edge of our list', [n.panel, n.list, place(n.ours)], ['rail', 68 + 64, at(132)]);
note('panel folded', 'ours', n.ours);
await taken(true);
await press('e');
await gmailsUp();
await oursGone(1000);
n = await notices();
check("panel folded: Gmail's own notice stands there too", [n.panel, place(n.gmails)], ['rail', at(132)]);
note('panel folded', "Gmail's", n.gmails);
await b.keep('prefs', { collapsed: false });

// ---- an email beside our list ----
await open('1', { split: true });
await taken(false);
await press('Shift+I');
await oursUp();
await press('Enter');
await stageIs(page, 'read-split');
n = await notices();
check('an email opened beside our list: our notice stays, 24px in from the left edge of our list', [n.ours?.says, n.panel, n.list, place(n.ours)], ["Couldn't mark as read.", 'rail', 68 + 64, at(132)]);
note('email beside the list', 'ours', n.ours);
await page.waitForTimeout(500);
await taken(true);
await press('e');
await gmailsUp();
await oursGone(1000);
await stageIs(page, 'read-split');
n = await notices();
check("an email beside our list: Gmail's own notice stands there too", [n.panel, n.list, place(n.gmails)], ['rail', 68 + 64, at(132)]);
note('email beside the list', "Gmail's", n.gmails);

for (const line of boxes) console.log(line);

report(b.errs);
await b.close();

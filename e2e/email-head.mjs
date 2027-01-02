// The head of an email beside our list, in a real browser on the stand-in for Gmail's page (e2e/lib/v2.mjs): what lies
// over what there. Gmail's buttons and its own three icons stand in a bar at the top, the email under it (lib/engine/reader.ts).
// - A click of the mouse on a label chip gets to the chip and one on its x to the x, with a chip or two and with many,
//   also in a narrow pane. (The box the buttons are in once reached over the chips, and its
//   empty part took the click: live 2026-12-22.) The x takes that label off in Gmail and leaves the email up.
// - Gmail's Back stands left of the buttons, and a click on it closes the email as the left arrow does (lib/engine/backButton.ts).
// - So does a click on each of the buttons and icons, also with the email scrolled under them.
// - The bar has a line under it while the email is scrolled, and none at rest or under an email too short to scroll.
// - An email wider than its pane keeps them in sight, and Gmail's Reply bar, which sticks to the bottom of the pane,
//   does not come over them, but lies over what is in the head of a message (its buttons have a z-index of 1: live 2026-12-23).
import { check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, stageIs, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const FEW = ['Alpha', 'Beta'];
const MANY = ['Alpha', 'Beta', 'Projects/A long name of a customer', 'Projects/Another long name', 'Waiting for an answer', 'Receipts', 'Travel'];

/** An email with these labels is up beside our list, in a window this wide. */
async function open(labels, width, more = {}, css = '') {
  await page.setViewportSize({ width, height: 800 });
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  b.serve(await fakeGmail({ split: true, quirks: { bySelf: 0 }, mails: [3, 2, 1].map((n) => mail(n, { unread: false, labels: n === 3 ? labels : ['Alpha'] })), ...more }, css));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await page.keyboard.press('Enter');
  await until(page, (id) => window.gmail.opened === id && !!document.querySelector(`div[role="main"] h2.hP[data-thread-perm-id="${id}"]`), idOf(3));
  await stageIs(page, 'read-split');
  // (It has come in: while it does, what is in it lies under the bar.)
  await until(page, () => !document.querySelector('div.nH.bkK div.AO').getAnimations().length);
}
/** In the middle of each of these stands what is there to be clicked: what does not, with what lies over it. */
const covered = (what) =>
  page.evaluate((what) => {
    const els = [...document.querySelectorAll(what)].filter((el) => el.getClientRects().length);
    if (!els.length) return ['none of them is there'];
    return els.flatMap((el) => {
      const r = el.getBoundingClientRect();
      const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
      const on = document.elementFromPoint(x, y);
      return el.contains(on) ? [] : [`${el.className} ${el.textContent.trim()} at ${Math.round(x)}, ${Math.round(y)}: ${on?.className || on?.id || on?.localName}`];
    });
  }, what);
const CHIP = 'div[role="main"] .ahR .hN';
const BACK = 'div.nH.bkK div.aeH .T-I[act="19"]';
const X = 'div[role="main"] .ahR .hO';
const BUTTON = 'div.nH.bkK div.aeH .T-I[act], div[role="main"] .bHJ > div';
/** The labels the email has in Gmail's mailbox, and the chips it shows. */
const labels = () => page.evaluate((id) => [window.gmail.box.get(id).labels, [...document.querySelectorAll('div[role="main"] .ahR .hN')].filter((c) => c.getClientRects().length).map((c) => c.getAttribute('data-name'))], idOf(3));

for (const [how, has, width] of [
  ['two chips, a wide pane', FEW, 1800],
  ['two chips, a narrow pane', FEW, 1000],
  ['many chips, a wide pane', MANY, 1800],
  ['many chips, a narrow pane', MANY, 1000],
]) {
  await open(has, width);
  const stand = await page.evaluate(([chip, bar]) => {
    const [c, a] = [document.querySelector(chip), document.querySelector(bar)].map((el) => el.getBoundingClientRect());
    return { under: c.top >= a.bottom, chips: document.querySelectorAll(chip).length };
  }, [CHIP, 'div.nH.bkK div.aeH']);
  check(`${how}: the chips are there, under the bar`, [stand.chips, stand.under], [has.length + 1, true]);
  check(`${how}: nothing lies over a chip`, await covered(CHIP), []);
  check(`${how}: nor over its x`, await covered(X), []);
  check(`${how}: nor over a button`, await covered(BUTTON), []);
  const scrolled = (y) => page.evaluate(async (y) => {
    document.querySelector('div[role="main"] h2.hP').closest('div.Tm').scrollTop = y;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, y);
  /** The colour of the line under the bar. */
  const line = () => page.evaluate(() => getComputedStyle(document.querySelector('div.nH.bkK div.aeH')).borderBottomColor);
  const [CLEAR, LINE] = ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.12)'];
  const rest = await line();
  await scrolled(200);
  check(`${how}: nor with the email scrolled under them`, await covered(BUTTON), []);
  check(`${how}: the bar has a line under it once the email is scrolled, and none at rest`, [rest, await line()], [CLEAR, LINE]);
  await scrolled(1e6);
  check(`${how}: the line is there at the email's end as well`, await line(), LINE);
  await scrolled(0);
  // (An email too short to be scrolled had the line all the time: live 2027-01-01.)
  const short = await page.addStyleTag({ content: 'div.a3s { min-height: 0 !important; }' });
  await scrolled(0);
  check(`${how}: nor under an email too short to be scrolled`, await line(), CLEAR);
  await short.evaluate((el) => el.remove());
  // (Nor did it go when a scrolled email gave way to a short one: the motion kept its last place as its timeline went. Live 2027-01-01.)
  await scrolled(30);
  const shorter = await page.addStyleTag({ content: 'div.a3s { min-height: 0 !important; }' });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  check(`${how}: nor under a short one that comes where a scrolled one was`, await line(), CLEAR);
  await shorter.evaluate((el) => el.remove());
  await scrolled(0);

  // With the mouse: on a chip, which Gmail has the click of, and on the x of the last label.
  await page.evaluate(() => {
    window.__clicked = [];
    document.addEventListener('click', (e) => window.__clicked.push([e.target.className, e.target.closest('.ahR')?.querySelector('.hN').getAttribute('data-name') ?? null]), true);
  });
  const last = has.at(-1);
  for (const part of ['.hN', '.hO']) {
    const at = await page.locator(`div[role="main"] .ahR:has(.hN[data-name="${last}"]) ${part}`).boundingBox();
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  }
  check(`${how}: a click on the last chip and one on its x get to them`, await page.evaluate(() => window.__clicked), [['hN', last], ['hO', last]]);
  await until(page, ([id, l]) => !window.gmail.box.get(id).labels.includes(l) && !document.querySelector(`div[role="main"] .hN[data-name="${l}"]`)?.getClientRects().length, [idOf(3), last]).catch(() => {});
  check(`${how}: that label is off, and no other`, await labels(), [has.slice(0, -1), ['Inbox', ...has.slice(0, -1)]]);
  check(`${how}: Back stands over the sender's picture, on the line of the buttons and clear of them`, await page.evaluate((back) => {
    const card = document.querySelector('div.nH.bkK > div.nH').getBoundingClientRect();
    const [b, a] = [back, 'div.nH.bkK div.aeH .T-I[act="7"]'].map((s) => document.querySelector(s).getBoundingClientRect());
    return [Math.round(b.left - card.left) <= 28, Math.round(b.top - card.top), a.top - b.top, a.left - b.right >= 8];
  }, BACK), [true, 20, 0, true]);
  check(`${how}: the email stays up`, await page.evaluate(() => [window.gmail.opened, document.documentElement.getAttribute('data-tidings-stage')]), [idOf(3), 'read-split']);

  // Back closes the email as the left arrow does: in the step of the click, with the keys on its row.
  const [x, y] = await page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, BACK);
  await page.evaluate(() => (window.__stage = null));
  await page.evaluate(() => addEventListener('click', () => queueMicrotask(() => setTimeout(() => (window.__stage = document.documentElement.getAttribute('data-tidings-stage')))), true));
  await page.mouse.click(x, y);
  await until(page, () => window.__stage);
  check(`${how}: a click on Back closes the email at once`, (await page.evaluate(() => window.__stage)).startsWith('list'), true);
  await until(page, () => window.gmail.opened === null);
  await page.keyboard.press('Enter');
  await until(page, (id) => window.gmail.opened === id, idOf(3));
  await stageIs(page, 'read-split');
}

// ---- an email wider than its pane ----
// (Gmail has an email in a table, which gets as wide as what is in it: its own icons at the right end are out of sight then.
// Its text is 1600px wide. In its head a button as Gmail makes them, and under all of it Gmail's Reply bar.)
const TABLE = 'div.id { width: max-content; min-width: 100%; }';
const WIDE = '<div style="width: 1600px; height: 30px; background: #eee"></div><button style="position: relative; width: 40px; height: 20px; margin: 1000px 0 1200px; padding: 0; border: 0"><span id="in-head" style="position: absolute; inset: 0; z-index: 1; background: #c00"></span></button>';
for (const width of [1800, 1000]) {
  const how = `an email wider than its pane, in a window of ${width}px`;
  await open(FEW, width, { texts: { [idOf(3)]: WIDE } }, TABLE);
  await page.evaluate(() => {
    const bar = Object.assign(document.createElement('div'), { className: 'nH btDi4d' });
    bar.style.cssText = 'position: sticky; bottom: 0; height: 60px; background: #fff';
    document.querySelector('div[role="main"] h2.hP').closest('div.id').append(bar);
    dispatchEvent(new Event('resize'));
  });
  await page.waitForTimeout(300);
  const look = () =>
    page.evaluate((button) => {
      const card = document.querySelector('div.nH.bkK > div.nH').getBoundingClientRect();
      const scroller = document.querySelector('div[role="main"] h2.hP').closest('div.Tm');
      const all = [...document.querySelectorAll(button)].filter((el) => el.getClientRects().length).map((el) => el.getBoundingClientRect());
      return { over: scroller.scrollWidth > scroller.clientWidth, icons: document.querySelector('[aria-label="In new window"]').getBoundingClientRect().right > card.right, many: all.length > 3, out: all.filter((r) => r.left < card.left || r.right > card.right || r.top < card.top).length, page: document.documentElement.scrollWidth - innerWidth };
    }, BUTTON);
  check(`${how}: all buttons are in sight, and the page is no wider`, await look(), { over: true, icons: false, many: true, out: 0, page: 0 });
  check(`${how}: nothing lies over them`, await covered(BUTTON), []);
  await page.evaluate(() => (document.querySelector('div[role="main"] h2.hP').closest('div.Tm').scrollLeft = 300));
  await page.waitForTimeout(200);
  {
    const { over, many, out, page: more } = await look();
    check(`${how}: scrolled to the right they are still there`, [over, many, out, more], [true, true, 0, 0]);
  }
  // What is in the way of the Reply bar: the button of the message, brought to where the bar is.
  const front = (what) =>
    page.evaluate((what) => {
      const el = [...document.querySelectorAll(what)].find((el) => el.getClientRects().length);
      const bar = document.querySelector('.btDi4d');
      const scroller = bar.closest('div.Tm');
      scroller.scrollLeft = 0;
      if (scroller.contains(el)) scroller.scrollTop += el.getBoundingClientRect().top - bar.getBoundingClientRect().top - 20;
      const [r, at] = [el, bar].map((x) => x.getBoundingClientRect());
      const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
      const on = document.elementFromPoint(x, y);
      return y < at.top || y > at.bottom ? `not where the bar is: ${y} of ${at.top} to ${at.bottom}` : on === bar ? 'the bar' : on?.id || on?.className;
    }, what);
  check(`${how}: Gmail's Reply bar lies over the button of a message`, await front('#in-head'), 'the bar');
  await page.setViewportSize({ width, height: 200 });
  await page.evaluate(() => (document.querySelector('.btDi4d').closest('div.Tm').scrollTop = 0));
  await page.waitForTimeout(300);
  check(`${how}: and in a very low window not over ours`, await covered(BUTTON), []);
}
report(b.errs);
await b.close();

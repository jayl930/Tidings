// The ordinary screens of e2e/v2-ordinary.mjs in a narrow window (1100 x 700) with Gmail in its dark theme: the main
// parts stand where it was approved, in the approved colours (e2e/lib/approved.mjs). They are looked at at rest:
// - a bundle's list with the panel wide, and folded by hand;
// - an email read, in place of the list, and beside it in Gmail's split layout.
// The places are read from the page: the panel, the list, its header, two rows, the divider, the subject and the text of
// the email (1px off at the most); and no part lies over another or reaches out of the window.
// What most of a part is painted in is read from a picture of the page, and the colours its letters are written in from
// the page (how a letter is smoothed at its edges hangs on the machine). No part is light.
// How each kind of row looks: v2-look.mjs. How the page gets from one to the other: v2-ordinary.mjs, frame by frame.
// node e2e/v2-ordinary-look.mjs <extension dir>
import { unlike } from './lib/approved.mjs';
import { filmed } from './lib/failing.mjs';
import { decodePng } from './lib/frames.mjs';
import { check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, stageIs, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
// (Of the rows that are looked at none is under the mouse, and none the one the cursor is on: the stand-in page has no cursor of Gmail's.)
const [UNREAD, READ, OPEN] = [6, 4, 5];
const MAILS = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(n, { unread: n === UNREAD, labels: n > 2 ? ['Work'] : ['Receipts'] }));
// (The count of a list and its arrows stand side by side, as Gmail has them.)
const CSS = `html, body { background: #111 !important; }
div.bkK > div.nH, div.Tm:has(h2.hP):not(:has(div.S3 h2.hP)), div.a98.iY { background: #1f1f1f !important; }
table.F, div.aeF { color: #e3e3e3; }
div.b8 { opacity: 0 !important; }
div.ar5 > span.Di { display: flex; height: 20px; }`;
await page.setViewportSize({ width: 1100, height: 700 });

async function open(split) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  b.serve(await fakeGmail({ mails: MAILS, split, quirks: { bySelf: 0 } }, CSS));
  await page.goto(GMAIL + '#inbox');
  await until(page, () => /^list/.test(document.documentElement.getAttribute('data-tidings-stage') ?? ''), null, 30_000);
  await clickBundle(page, 'label:Work');
  await until(page, () => document.querySelectorAll('#tidings-list [data-tidings-row]').length === 6);
  await page.mouse.move(640, 5);
  await page.waitForTimeout(700);
}
/** The main parts as they stand on the page, those that are there: where (`at` in e2e/lib/approved.mjs), and every colour something in it is written in. */
const places = () =>
  page.evaluate(
    (ids) => {
      const seen = (s) => [...document.querySelectorAll(s)].find((e) => e.getBoundingClientRect().width > 0);
      const row = (id) => seen(`#tidings-list [data-tidings-row="${id}"]`);
      const written = (el) => {
        const all = (root) => [...root.querySelectorAll('*')].flatMap((e) => [e, ...(e.shadowRoot ? all(e.shadowRoot) : [])]);
        const inked = [el, ...(el.shadowRoot ? all(el.shadowRoot) : []), ...all(el)].filter((e) => e.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) && !/^(style|script)$/.test(e.localName));
        return [...new Set(inked.map((e) => getComputedStyle(e).color))].sort();
      };
      const out = {
        panel: seen('#tidings-panel'),
        list: seen('#tidings-list'),
        header: seen('#tidings-list > .tidings-head'),
        'an unread row': row(ids[0]),
        'a read row': row(ids[1]),
        divider: seen('#tidings-divide'),
        subject: seen('div[role="main"] h2.hP'),
        text: seen('div[role="main"] .a3s'),
      };
      const there = Object.entries(out).filter(([, e]) => window.at(e));
      return { at: Object.fromEntries(there.map(([k, e]) => [k, window.at(e)])), written: Object.fromEntries(there.map(([k, e]) => [k, written(e)])) };
    },
    [idOf(UNREAD), idOf(READ)],
  );
/** What most of each part is painted in. */
function grounds(png, at) {
  const { width, height } = page.viewportSize();
  const out = {};
  for (const [name, [left, top, wide, high]] of Object.entries(at)) {
    const count = new Map();
    // (Of a large part every other pixel.)
    const by = wide * high > 60_000 ? 2 : 1;
    for (let y = Math.max(0, Math.ceil(top) + 1); y < Math.min(height, Math.floor(top + high) - 1); y += by)
      for (let x = Math.max(0, Math.ceil(left) + 1); x < Math.min(width, Math.floor(left + wide) - 1); x += by) {
        const i = (y * png.width + x) * png.channels;
        const c = (png.data[i] << 16) | (png.data[i + 1] << 8) | png.data[i + 2];
        count.set(c, (count.get(c) ?? 0) + 1);
      }
    const rgb = (c) => [c >> 16, (c >> 8) & 255, c & 255];
    out[name] = rgb([...count].reduce((p, q) => (q[1] > p[1] ? q : p), [0, 0])[0]);
  }
  return out;
}
/** Parts that have to stand side by side or one under the other, and what reaches out of the window. */
function crossed(at) {
  const { width, height } = page.viewportSize();
  const out = [];
  const [right, bottom] = [(b) => b[0] + b[2], (b) => b[1] + b[3]];
  const beside = (p, q) => at[p] && at[q] && right(at[p]) > at[q][0] + 1 && out.push(`${p} reaches over ${q}`);
  beside('panel', 'list');
  beside('list', 'divider');
  beside('divider', 'subject');
  beside('panel', 'subject');
  if (at['an unread row'] && bottom(at['an unread row']) > at['a read row'][1] + 1) out.push('one row lies on the next');
  if (at.header && at['an unread row'] && bottom(at.header) > at['an unread row'][1] + 1) out.push('the header lies over the rows');
  // (The text of an email goes on below the window, and is scrolled.)
  for (const [name, b] of Object.entries(at)) if (b[0] < 0 || right(b) > width + 1 || (name !== 'text' && bottom(b) > height + 1)) out.push(`${name} reaches out of the window`);
  return out;
}

const see = async (when) => {
  const { at, written } = await places();
  const png = decodePng(await page.screenshot());
  const name = `1100 x 700, dark, ${when}`;
  const picture = [['now', png.file]];
  const ground = grounds(png, at);
  check(`${name}: the main parts stand where it was approved`, [Object.keys(at).length > 2, filmed(unlike(`${when}: the places`, at, 1), picture)], [true, []]);
  check(`${name}: side by side, one under the other, and inside the window`, filmed(crossed(at), picture), []);
  check(`${name}: and have the approved colours`, filmed([...unlike(`${when}: painted`, ground, 3), ...unlike(`${when}: written`, written)], picture), []);
  check(`${name}: none of them is light`, filmed(Object.entries(ground).filter(([, c]) => Math.max(...c) > 110).map(([n, c]) => `${n}: ${c}`), picture), []);
  if (process.env.BOXES) console.log(name, JSON.stringify(at), JSON.stringify(ground), JSON.stringify(written));
};
for (const split of [false, true]) {
  await open(split);
  if (!split) {
    await see('a bundle');
    for (const when of ['the panel folded', 'and unfolded']) {
      await page.keyboard.press('\\');
      await page.waitForTimeout(700);
      await see(when);
    }
  }
  await page.locator(`#tidings-list [data-tidings-row="${idOf(OPEN)}"] .bog`).first().click();
  await until(page, (id) => [...document.querySelectorAll('div[role="main"] h2.hP')].some((h) => h.offsetWidth && h.getAttribute('data-thread-perm-id') === id), idOf(OPEN));
  await stageIs(page, split ? 'read-split' : 'read');
  await page.mouse.move(640, 5);
  await page.waitForTimeout(700);
  await see(split ? 'an email beside the list' : 'an email');
}

report(b.errs);
await b.close();

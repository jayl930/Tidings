// The ordinary screens of e2e/v2-ordinary.mjs in a narrow window (1100 x 700) with Gmail in its dark theme: the main
// parts stand where they stand in the structure in use, and have its colours. Both structures get the same mail on the
// same page in the same window (e2e/lib/v2.mjs), and are looked at at rest:
// - a bundle's list with the panel wide, and folded by hand;
// - an email read, in place of the list, and beside it in Gmail's split layout.
// The places are read from the page: the panel, the list, its header, two rows, the divider, the subject and the text of
// the email (1px at the most between them); and no part lies over another or reaches out of the window.
// The colours are read from a picture of the page: what most of a part is painted in, and its lightest letters. No part
// is light.
// How each kind of row looks: v2-look.mjs. How the page gets from one to the other: v2-ordinary.mjs, frame by frame.
// node e2e/v2-ordinary-look.mjs <extension dir> <the old stand-in page> <out dir>
import { filmed } from './lib/failing.mjs';
import { decodePng } from './lib/frames.mjs';
import { check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, idOf, inUse, launch, mail, report, stageIs, switchTab, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
// (Of the rows that are looked at none is under the mouse, and none the one the cursor is on: the stand-in page has no cursor of Gmail's.)
const [UNREAD, READ, OPEN] = [6, 4, 5];
const MAILS = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(n, { unread: n === UNREAD, labels: n > 2 ? ['Work'] : ['Receipts'] }));
// (The count of a list and its arrows stand side by side, as Gmail has them: the rows of the structure in use begin under them.)
const CSS = `html, body { background: #111 !important; }
div.bkK > div.nH { background: #1f1f1f !important; }
table.F, div.aeF { color: #e3e3e3; }
div.b8 { opacity: 0 !important; }
div.ar5 > span.Di { display: flex; height: 20px; }`;
await page.setViewportSize({ width: 1100, height: 700 });

async function open(mode, split) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, mode);
  b.serve(await fakeGmail({ mails: MAILS, split, quirks: { bySelf: 0 } }, CSS));
  await page.goto(GMAIL + '#inbox');
  if (mode === '0') await inUse(page, 'Work');
  else {
    await until(page, () => /^list/.test(document.documentElement.getAttribute('data-tidings-stage') ?? ''), null, 30_000);
    await clickBundle(page, 'label:Work');
    await until(page, () => document.querySelectorAll('#tidings-list [data-tidings-row]').length === 6);
  }
  await page.mouse.move(640, 5);
  await page.waitForTimeout(700);
}
/** The main parts as they stand on the page: [left, top, width, height], those that are there. */
const places = (mode, split) =>
  page.evaluate(
    ([old, ids, split]) => {
      const box = (el) => {
        const r = el?.getBoundingClientRect();
        return r?.width && r.height ? [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10) : null;
      };
      const seen = (s) => box([...document.querySelectorAll(s)].find((e) => e.getBoundingClientRect().width > 0));
      const row = (id) => (old ? box([...document.querySelectorAll('div[role="main"] tr.zA')].find((r) => r.offsetWidth && r.querySelector(`[data-thread-id="#${id}"]`))) : seen(`#tidings-list [data-tidings-row="${id}"]`));
      const out = {
        panel: seen(old ? 'gmail-bundles-panel' : '#tidings-panel'),
        // (The structure in use has Gmail's own list: beside an email in a part of the card, by itself all of it.)
        list: seen(!old ? '#tidings-list' : split ? 'div[role="main"] .Nu.tf' : seen('div[role="main"] h2.hP') ? 'none' : 'div.nH.bkK > div.nH'),
        header: seen(old ? '.gmail-bundles-header-slot' : '#tidings-list > .tidings-head'),
        'an unread row': row(ids[0]),
        'a read row': row(ids[1]),
        divider: seen(old ? 'div[role="main"] .Nt' : '#tidings-divide'),
        subject: seen('div[role="main"] h2.hP'),
        text: seen('div[role="main"] .a3s'),
      };
      return Object.fromEntries(Object.entries(out).filter(([, v]) => v));
    },
    [mode === '0', [idOf(UNREAD), idOf(READ)], split],
  );
/** What most of each part is painted in, and what is furthest from that in it: its letters. */
function colours(png, at) {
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
    const ground = rgb([...count].reduce((p, q) => (q[1] > p[1] ? q : p), [0, 0])[0]);
    const far = (c) => Math.max(...rgb(c).map((v, i) => Math.abs(v - ground[i])));
    out[name] = { ground, letters: rgb([...count.keys()].reduce((p, q) => (far(q) > far(p) ? q : p), 0)) };
  }
  return out;
}
const near = (p, q, by) => p && q && p.every((v, i) => Math.abs(v - q[i]) <= by);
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

for (const split of [false, true]) {
  const seen = {};
  const see = async (mode, when) => {
    const at = await places(mode, split);
    const png = decodePng(await page.screenshot());
    (seen[when] ??= {})[mode] = { at, png, colours: colours(png, at) };
  };
  for (const mode of ['0', '1']) {
    await open(mode, split);
    // (Gmail's rows are the narrow ones in its split layout, also with nothing beside them: on this page the structure in use cannot turn them. So the list by itself is looked at in the usual layout.)
    if (!split) {
      await see(mode, 'a bundle');
      for (const when of ['the panel folded', 'and unfolded']) {
        await page.keyboard.press('\\');
        await page.waitForTimeout(700);
        await see(mode, when);
      }
    }
    const row = mode === '1' ? `#tidings-list [data-tidings-row="${idOf(OPEN)}"] .bog` : `div[role="main"] tr.zA:has([data-thread-id="#${idOf(OPEN)}"]) .bog >> visible=true`;
    await page.locator(row).first().click();
    await until(page, (id) => [...document.querySelectorAll('div[role="main"] h2.hP')].some((h) => h.offsetWidth && h.getAttribute('data-thread-perm-id') === id), idOf(OPEN));
    if (mode === '1') await stageIs(page, split ? 'read-split' : 'read');
    await page.mouse.move(640, 5);
    await page.waitForTimeout(700);
    await see(mode, split ? 'an email beside the list' : 'an email');
  }
  for (const [when, { 0: was, 1: is }] of Object.entries(seen)) {
    const name = `1100 x 700, dark, ${when}`;
    const pictures = [['in use', was.png.file], ['new', is.png.file]];
    const names = [...new Set([...Object.keys(was.at), ...Object.keys(is.at)])];
    const moved = names.filter((n) => !near(was.at[n], is.at[n], 1)).map((n) => `${n}: ${JSON.stringify(is.at[n] ?? null)}, in use ${JSON.stringify(was.at[n] ?? null)}`);
    check(`${name}: the main parts stand where they do in the structure in use`, [names.length > 2, filmed(moved, pictures)], [true, []]);
    check(`${name}: side by side, one under the other, and inside the window`, filmed(crossed(is.at), pictures), []);
    // (Letters are smoothed at their edges: the furthest colour of one stem or another.)
    const other = names.filter((n) => is.colours[n] && was.colours[n] && !(near(is.colours[n].ground, was.colours[n].ground, 3) && near(is.colours[n].letters, was.colours[n].letters, 48))).map((n) => `${n}: ${JSON.stringify(is.colours[n])}, in use ${JSON.stringify(was.colours[n])}`);
    check(`${name}: and have its colours`, filmed(other, pictures), []);
    const light = Object.entries(is.colours).filter(([, c]) => Math.max(...c.ground) > 110).map(([n, c]) => `${n}: ${c.ground}`);
    check(`${name}: none of them is light`, filmed(light, pictures), []);
    if (process.env.BOXES) console.log(name, JSON.stringify(is.at), JSON.stringify(is.colours));
  }
}

report(b.errs);
await b.close();

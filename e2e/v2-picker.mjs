// The label picker of the new structure (lib/screen/picker.ts) in a real browser, beside the one of the
// structure in use, which is the measure. One page has the extension on Gmail's page and its picker open; the
// other has ours by itself (e2e/v2/picker.ts), over a core with the same conversations and the same labels. The
// same keys are pressed on both, and after each step every element of the two is held against each other: which
// there are, what they say, where they stand to the pixel, and how they look (colours, letters, edges, shade).
// - as it opens, for an email with two labels, one of them nested;
// - the cursor two rows down; a search, with what was typed in bold; a search that finds nothing;
// - one step back to all labels, and one more out of it;
// - for two ticked rows, one label on both and one on one of them;
// - in the dark theme; and the looks of a change on its way and of one Gmail did not make.
// Then ours alone, with real typing:
// - the l that opens it is not typed into it, however long it is held; after Enter the next name takes the
//   place of the last; what is typed with the focus somewhere else is in the box;
// - a Korean syllable is put together in the box to its end, and Enter during it picks nothing.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, ELSEWHERE, GMAIL, launch, mail, report, until } from './lib/v2.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const b = await launch(process.argv[2]);

/** The picker of the page, out of either structure: its shadow root, once it is open. */
const ROOT = `(document.querySelector('gmail-bundles-labels') ?? document.getElementById('tidings-picker'))?.shadowRoot`;
const LOOKS = ['color', 'background-color', 'opacity', 'font-family', 'font-size', 'font-weight', 'line-height', 'padding', 'margin', 'border', 'border-radius', 'box-shadow', 'cursor', 'overflow', 'text-overflow', 'stroke', 'stroke-width', 'fill', 'z-index', 'pointer-events'];
/** Every element of it, from the dim down: what it is, what it says, where it stands, how it looks. Null: closed. */
const look = async (page) => {
  // (It comes up with a short motion, and a check takes a moment to its full colour: only in the tab in front.)
  await page.bringToFront();
  await page.waitForTimeout(350);
  return page.evaluate(
    ([find, props]) => {
      const root = new Function(`return ${find}`)();
      const wrap = root?.querySelector('.lp-wrap');
      if (!wrap?.querySelector('.lp')) return null;
      return [...wrap.querySelectorAll('*')].map((el) => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('');
        const says = ['role', 'aria-checked', 'aria-selected', 'title', 'placeholder', 'd'].map((a) => (a === 'role' && el.className === 'lp' ? null : el.getAttribute(a)));
        return { is: `${el.localName}.${el.getAttribute('class') ?? ''}`, own, says, at: [r.left, r.top, r.width, r.height].map((n) => Math.round(n * 10) / 10), value: el.value, looks: props.map((p) => `${p}: ${s.getPropertyValue(p)}`) };
      });
    },
    [ROOT, LOOKS],
  );
};
/** The two pickers are the same, element by element. How many there were is said, so that none of it can be empty. */
async function same(what) {
  const [theirs, ours] = [await look(old), await look(page)];
  check(`${what}: open in both`, [!!theirs, !!ours], [true, true]);
  if (!theirs || !ours) return;
  check(`${what}: the elements`, ours.map((e) => e.is), theirs.map((e) => e.is));
  const wrong = [];
  ours.forEach((e, i) => {
    const t = theirs[i];
    if (!t || t.is !== e.is) return;
    for (const k of ['own', 'says', 'at', 'value']) if (JSON.stringify(e[k]) !== JSON.stringify(t[k])) wrong.push([e.is, k, e[k], t[k]]);
    e.looks.forEach((l, j) => l !== t.looks[j] && wrong.push([e.is, l, t.looks[j]]));
  });
  check(`${what}: every element alike`, wrong.slice(0, 6), []);
  console.log(what, ours.length, 'elements');
}

// ---- the structure in use, its picker on the stand-in's page ----
const old = await b.ctx.newPage();
await old.addInitScript(() => localStorage.setItem('fake-label-menu', '1'));
// (Asked for by name: a tab where nobody says anything runs the new one. It is said before anything of the page runs.)
await old.addInitScript(() => location.hostname === 'mail.google.com' && sessionStorage.setItem('tidings-v2', '0'));
/** The stand-in's page with `from` in it as `to`. */
const changed = (html, from, to) => {
  if (html.split(from).length !== 2) throw new Error(`the stand-in's page has no such line any more: ${from}`);
  return html.replace(from, () => to);
};
let html = fs.readFileSync(process.argv[3], 'utf8');
// Two labels more: no row carries them, so nobody knows their colour. (The second is 한강: the page does not
// say how its letters are written.)
html = changed(html, 'const colors={', "const colors={Travel:'rgb(1, 2, 3)','\\ud55c\\uac15':'rgb(4, 5, 6)',");
// Its label menu says of a label that only some of the ticked rows have it, as Gmail's does.
html = changed(html, 'const shown=l=>{let on=sel.every(d=>d[2].includes(l));', "const shown=l=>{let on=sel.every(d=>d[2].includes(l))||(sel.some(d=>d[2].includes(l))?'mixed':false);");
b.serve(html);
await old.goto(GMAIL + '#inbox');
await until(old, () => document.querySelector('gmail-bundles-panel')?.shadowRoot?.querySelector('.bun') && document.querySelectorAll('tr.zA').length > 3);
await old.waitForTimeout(1500);
/** l, and Gmail's menu has been read: the labels no row carries are there too. */
const openOld = async () => {
  await old.keyboard.press('l');
  await until(old, (find) => new Function(`return ${find}`)()?.querySelector('.lp-i[title="Travel"]'), ROOT);
};
for (let i = 0; i < 3; i++) await old.keyboard.press('j');
await openOld();
const seen = await old.evaluate((find) => {
  const root = new Function(`return ${find}`)();
  const at = root.querySelector('.lp').style;
  const inbox = data.map((d) => ({ senders: [d[0]], subject: d[1], labels: d[2] }));
  return { left: parseFloat(at.left), top: parseFloat(at.top), inbox, labels: [...root.querySelectorAll('.lp-i')].map((el) => ({ label: el.title, color: el.querySelector('.lp-sq').style.background })) };
}, ROOT);

// ---- ours, with the same mail and the same labels ----
const { outputFiles } = await build({ entryPoints: [path.join(here, 'v2/picker.ts')], bundle: true, format: 'iife', platform: 'browser', target: 'es2022', write: false, logLevel: 'warning' });
const page = await b.ctx.newPage();
b.serve(`<!doctype html><html><head><meta charset="utf-8"></head><body><button>somewhere else</button><script>${outputFiles[0].text}</script></body></html>`);
await page.goto(ELSEWHERE);
await page.evaluate(
  ([s, mails]) => {
    // (16px in from the left of what it stands over, 56px under its top.)
    window.page = window.makePicker({ mails, labels: s.labels, area: { left: s.left - 16, top: s.top - 56, width: 492 } });
  },
  [seen, seen.inbox.map((m, i) => mail(20 - i, m))],
);
/** The same key on both. */
const both = async (...keys) => {
  for (const key of keys) for (const p of [old, page]) await p.keyboard.press(key);
};
const typeBoth = async (text) => {
  for (const p of [old, page]) await p.keyboard.type(text);
};

for (let i = 0; i < 3; i++) await page.evaluate(() => window.page.core.move(1));
await page.keyboard.press('l');
await same('as it opens');
await both('ArrowDown', 'ArrowDown');
await same('two rows down');
await typeBoth('ac');
await same('a search');
await typeBoth('xyz');
await same('a search that finds nothing');
await both('ArrowLeft');
await same('back to all labels');
await both('ArrowLeft');
check('one more step back closes both', [await look(old), await look(page)], [null, null]);

// ---- two ticked rows ----
await old.evaluate(() => [2, 3].forEach((i) => document.querySelectorAll('tr.zA')[i].querySelector('[role=checkbox]').click()));
await page.evaluate((ids) => ids.forEach((id) => window.page.core.pick(id)), [18, 17].map((n) => 'thread-f:' + (1000 + n)));
await openOld();
await page.keyboard.press('l');
await same('for two ticked rows');

// ---- the looks of a change on its way, and of one Gmail did not make: by the words of the row, put on by hand ----
const marked = (word) => Promise.all([old, page].map((p) => p.evaluate(([find, w]) => new Function(`return ${find}`)().querySelector('.lp-i').classList.add(w), [ROOT, word])));
await marked('pending');
await same('a change on its way');
await marked('failed');
await same('a change Gmail did not make');
await both('Escape');

// ---- in the dark theme ----
await old.evaluate(() => {
  const s = document.createElement('style');
  s.textContent = 'body,.col,[role=main]{background:#1f1f1f !important}';
  document.head.append(s);
});
await until(old, () => document.body.classList.contains('gb-dark'));
await page.evaluate(() => void (window.page.dark = true));
await openOld();
await page.keyboard.press('l');
await same('in the dark theme');
await both('Escape');

// ---- ours alone: real typing ----
const box = () =>
  page.evaluate(() => {
    const root = document.getElementById('tidings-picker')?.shadowRoot;
    const input = root?.querySelector('input');
    return input ? [input.value, root.activeElement === input, root.querySelector('.hi')?.title ?? null] : null;
  });
const told = () => page.evaluate(() => window.page.core.commands.open().map((c) => (c.op.on ? '+' : '-') + c.op.label));
await page.evaluate(() => {
  // What gets past the picker.
  window.heard = [];
  for (const type of ['keydown', 'keypress', 'keyup']) document.addEventListener(type, (e) => window.heard.push(`${type} ${e.key}`));
});
await page.focus('button');
for (let i = 0; i < 3; i++) await page.keyboard.down('l');
await page.keyboard.up('l');
check('the l that opens it is not typed into it', (await box())?.slice(0, 2), ['', true]);
await page.keyboard.type('trav');
await page.keyboard.press('Enter');
check('Enter puts the label on', [await told(), await box()], [['+Travel'], ['trav', true, 'Travel']]);
await page.keyboard.type('rec');
check('the next name takes the place of the last', await box(), ['rec', true, 'Receipts']);
await page.focus('button');
await page.keyboard.type('eip');
check('what is typed with the focus somewhere else is in the box', await box(), ['receip', true, 'Receipts']);
await page.keyboard.press('ArrowLeft');
// A syllable, as an input method puts it together.
const ime = await b.ctx.newCDPSession(page);
await page.evaluate(() => {
  window.ends = 0;
  document.getElementById('tidings-picker').shadowRoot.querySelector('input').addEventListener('compositionend', () => window.ends++);
});
for (const text of ['ㅎ', '하', '한']) await ime.send('Input.imeSetComposition', { text, selectionStart: 1, selectionEnd: 1 });
const ends = () => page.evaluate(() => window.ends);
check('a syllable is put together to its end, and searched for on the way', [await box(), await ends()], [['한', true, '한강'], 0]);
await page.keyboard.press('Enter');
check('Enter during it picks nothing and leaves the picker open', [await told(), await box()], [['+Travel'], ['한', true, '한강']]);
await ime.send('Input.insertText', { text: '한' });
await page.keyboard.press('Enter');
check('once the syllable is done, Enter picks', [await told(), await box(), await ends()], [['+Travel', '+한강'], ['한', true, '한강'], 1]);
await page.keyboard.press('Escape');
check('closed, the focus is where it was, and nobody else heard a key but the l that opened it', [await box(), await page.evaluate(() => document.activeElement.localName), await page.evaluate(() => window.heard)], [null, 'button', ['keydown l', 'keyup l']]);

await b.close();
report(b.errs);

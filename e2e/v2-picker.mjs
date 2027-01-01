// The label picker (lib/screen/picker.ts) in a real browser, in a page by itself (e2e/v2/picker.ts), over a core with a
// few conversations and labels. Keys are pressed, and after each step every element is held against what was approved
// (e2e/lib/approved.mjs): which there are, what they say, where they stand to the pixel, and how they look (colours,
// letters, edges, shade).
// - as it opens, for an email with two labels, one of them nested;
// - the cursor two rows down; a search, with what was typed in bold; a search that finds nothing;
// - one step back to all labels, and one more out of it;
// - for two ticked rows, one label on both and one on one of them;
// - in the dark theme; and the looks of a change on its way and of one Gmail did not make.
// Then with real typing:
// - the l that opens it is not typed into it, however long it is held; after Enter the next name takes the
//   place of the last; what is typed with the focus somewhere else is in the box;
// - a Korean syllable is put together in the box to its end, and Enter during it picks nothing.
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { letters, unlike } from './lib/approved.mjs';
import { check, ELSEWHERE, launch, mail, report } from './lib/v2.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const b = await launch(process.argv[2]);

/** Every element of it, from the dim down: what it is, what it says, where it stands, how it looks. Null: closed. */
const look = async () => {
  // (It comes up with a short motion, and a check takes a moment to its full colour.)
  await page.waitForTimeout(350);
  return page.evaluate(() => {
    const wrap = document.getElementById('tidings-picker')?.shadowRoot?.querySelector('.lp-wrap');
    return wrap?.querySelector('.lp') ? window.drawn(wrap) : null;
  });
};
/** Every element of it is as it was approved. How many there were is said, so that none of it can be empty. */
async function same(what) {
  const ours = await look();
  check(`${what}: open, and every element as it was approved`, [!!ours, unlike(what, ours)], [true, []]);
  console.log(what, ours?.length, 'elements');
}

// Six conversations, and the labels in Gmail's order. (No row carries Travel and 한강, so nobody knows their colour.)
const LABELS = [
  { label: 'Work', color: 'rgb(179, 239, 211)' },
  { label: '3.Clients/1. Active/Acme', color: 'rgb(200, 200, 255)' },
  { label: 'Travel', color: '' },
  { label: '한강', color: '' },
  { label: 'Newsletters', color: 'rgb(255, 214, 224)' },
  { label: 'Receipts', color: 'rgb(253, 224, 140)' },
];
const INBOX = [
  ['Stratechery', 'AI chips', ['Newsletters']],
  ['TLDR', 'Browsers', ['Newsletters']],
  ['Linear', '3 issues', ['Work']],
  ['Priya', 'Roadmap', ['Work', '3.Clients/1. Active/Acme']],
  ['Stripe', 'Receipt', ['Receipts']],
  ['Mom', 'Flights', []],
].map(([sender, subject, labels], i) => mail(20 - i, { senders: [sender], subject, labels }));

const { outputFiles } = await build({ entryPoints: [path.join(here, 'v2/picker.ts')], bundle: true, format: 'iife', platform: 'browser', target: 'es2022', write: false, logLevel: 'warning' });
const page = await b.ctx.newPage();
b.serve(letters(`<!doctype html><html><head><meta charset="utf-8"><style>body { font: 14px sans-serif; }</style></head><body><button>somewhere else</button><script>${outputFiles[0].text}</script></body></html>`));
await page.goto(ELSEWHERE);
await page.evaluate(
  ([mails, labels]) => {
    window.page = window.makePicker({ mails, labels, area: { left: 654, top: 64, width: 492 } });
  },
  [INBOX, LABELS],
);
const press = async (...keys) => {
  for (const key of keys) await page.keyboard.press(key);
};

for (let i = 0; i < 3; i++) await page.evaluate(() => window.page.core.move(1));
await press('l');
await same('as it opens');
check(
  'what is typed begins where the names of the labels do (the owner, 2027-01-01)',
  await page.evaluate(() => {
    const root = document.getElementById('tidings-picker').shadowRoot;
    return root.querySelector('.lp-h input').getBoundingClientRect().left - root.querySelector('.lp-n').getBoundingClientRect().left;
  }),
  0,
);
await press('ArrowDown', 'ArrowDown');
await same('two rows down');
await page.keyboard.type('ac');
await same('a search');
await page.keyboard.type('xyz');
await same('a search that finds nothing');
await press('ArrowLeft');
await same('back to all labels');
await press('ArrowLeft');
check('one more step back closes it', await look(), null);

// ---- two ticked rows ----
await page.evaluate((ids) => ids.forEach((id) => window.page.core.pick(id)), [18, 17].map((n) => 'thread-f:' + (1000 + n)));
await press('l');
await same('for two ticked rows');

// ---- the looks of a change on its way, and of one Gmail did not make: by the words of the row, put on by hand ----
const marked = (word) => page.evaluate((w) => document.getElementById('tidings-picker').shadowRoot.querySelector('.lp-i').classList.add(w), word);
await marked('pending');
await same('a change on its way');
await marked('failed');
await same('a change Gmail did not make');
await press('Escape');

// ---- in the dark theme ----
await page.evaluate(() => void (window.page.dark = true));
await press('l');
await same('in the dark theme');
await press('Escape');

// ---- real typing ----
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

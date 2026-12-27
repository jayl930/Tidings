// The whole window at once, in the new structure and in the structure in use, which is the approved look: the same mail in
// the same window, brought to the same place (e2e/lib/whole.mjs), and every part of it held against the other one's: the
// panel and each of its rows, the header, the toolbar, the rows with their marks, the frame. By its box (1px at the most),
// its colours and its letters.
// The other scripts look at one part each, in a wide window in the light theme (v2-looks.mjs, v2-parity.mjs, v2-cards.mjs,
// v2-picker.mjs). This one takes the smallest window we look at, in Gmail's dark theme: whatever takes its size from the
// window or its colour from the theme is seen here first.
// - Home, with the cursor on a mail further down.
// - A bundle with the panel folded away.
// - An email that has the screen to itself, white in the dark window, with the panel beside it.
// What differs on purpose is named below. All scenes at all sizes, as pictures: e2e/tools/pairs.mjs.
import { check, launch, report } from './lib/v2.mjs';
import { apart, whole } from './lib/whole.mjs';

/**
 * What is another one on the stand-in, or on purpose: the line at the foot of the panel (the stand-in tells the structure in
 * use no number of unread mails), and Gmail's own clip, which is out of sight in the structure in use, where a drawn one
 * stands after the subject (e2e/v2-looks.mjs).
 */
const OTHER = /^panel \.sum: (words|box): |^row \d+ \d+ clip: only in the new one /;

const b = await launch(process.argv[2]);
const at = { width: 1024, height: 700, theme: 'dark', scenes: ['the cursor two down', 'folded panel', 'alone, an email'] };
const is = await whole(b, { ...at, mode: '1' });
const was = await whole(b, { ...at, mode: '0', like: is });

check('every scene could be brought about in both', [was.errors, is.errors, Object.keys(is).sort()], [undefined, undefined, ['alone, an email', 'bundle, folded panel', 'home, the cursor two down']]);
for (const name of Object.keys(is).filter((k) => k !== 'errors')) {
  const names = Object.keys(is[name].parts);
  check(`${name}: there is something to compare`, [names.length > 40, names.includes('panel'), 'on and off' in is[name].parts], [true, true, true]);
  check(`${name}: every part is where it is in the structure in use, in its colours`, apart(was[name]?.parts ?? {}, is[name].parts).filter((line) => !OTHER.test(line)), []);
}

report(b.errs);
await b.close();

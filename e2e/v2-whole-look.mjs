// The whole window at once beside what was approved (e2e/lib/approved.mjs): the same mail in the same window, brought
// to the same place (e2e/lib/whole.mjs), and every part of it: the panel and each of its rows, the header, the toolbar,
// the rows with their marks, the frame. By its box (1px at the most), its colours and its letters. The other scripts
// look at one part each, in a wide window in the light theme (v2-looks.mjs, v2-parity.mjs, v2-cards.mjs,
// v2-picker.mjs). This one takes the smallest window we look at, in Gmail's dark theme: whatever takes its size from
// the window or its colour from the theme is seen here first.
// - Home, with the cursor on a mail further down.
// - A bundle with the panel folded away.
// - An email that has the screen to itself, white in the dark window, with the panel beside it.
import { unlike } from './lib/approved.mjs';
import { check, launch, report } from './lib/v2.mjs';
import { whole } from './lib/whole.mjs';

const b = await launch(process.argv[2]);
const is = await whole(b, { width: 1024, height: 700, theme: 'dark', scenes: ['the cursor two down', 'folded panel', 'alone, an email'] });

check('every scene could be brought about', [is.errors, Object.keys(is).sort()], [undefined, ['alone, an email', 'bundle, folded panel', 'home, the cursor two down']]);
for (const name of Object.keys(is).filter((k) => k !== 'errors')) {
  const names = Object.keys(is[name].parts);
  check(`${name}: the parts are there`, [names.length > 40, names.includes('panel'), 'on and off' in is[name].parts], [true, true, true]);
  check(`${name}: every part is where it was approved, in its colours`, unlike(name, is[name].parts, 1), []);
}

report(b.errs);
await b.close();

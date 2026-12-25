// The most ordinary five minutes with the new structure, in a real browser with the extension loaded and the tab
// switched to it, on the stand-in of the unit tests in a real tab (e2e/lib/v2.mjs), with an email in place of our list
// (Gmail's usual layout; beside it: e2e/v2-ordinary-split.mjs). From the first frame of a tab on Home down into the first
// bundle; three emails read with j; one archived from the list and one with it open; z; the next bundle; e on the whole of
// it, and z; a label with l; the panel folded and unfolded. After every step the page stands as it should, and on the way:
// - every frame the browser painted has our list or an email in it, never anything of Gmail's own lists or menus;
// - no part lies over another: the panel, our list, the reader stand side by side, and no row of ours on the next one;
// - our rows are those from before the step or those from after it, never some of both;
// - the cursor is always in sight, on a row or in the panel;
// - nothing jumps: from one frame to the next no part and no row goes further than its motion takes it in that time.
// Every motion by itself, moment by moment: v2-motion.mjs, v2-motion-email.mjs, v2-fold.mjs, v2-clear.mjs.
// With STEPS=1 each step says how the page stood after it, and how many frames there were.
// node e2e/v2-ordinary.mjs <extension dir> <the old stand-in page> <out dir>
import { ordinary } from './lib/ordinary.mjs';

await ordinary(false);

// Right split, in a bundle, an email open: e, d, m, !, [ or ]. Gmail takes the email out and goes on to the next one by
// itself, 140-200ms after it got the key (live 2026-12-24). Our code also sent it a j once the row had faded
// (0.17s), "to move its cursor on", whenever the cursor was still on that row: at about the same moment. A j Gmail
// acted on after its own step went one email further: the pane showed the email TWO below, the one right below was
// skipped, and the one that came up was marked read unseen (live: 1 of 2 and 1 of 6 archives after a label; the j
// went out on a plain e too). Nothing but Gmail's own step may move it.
// The stand-in page's Gmail takes its own step and acts on a j as late as each run says. "slow" has the order of
// things that skipped an email, with room for a slow test machine.
// node e2e/e-open-slow.mjs <extension dir> <fixture.html>
import { eOpen, LIVE, QUICK, SLOW } from './lib/e-open.mjs';
await eOpen([['e', 'quick', QUICK], ['e', 'as live', LIVE], ['e', 'slow', SLOW], ['d', 'slow', SLOW], ['m', 'slow', SLOW], ['!', 'slow', SLOW], ['[', 'slow', SLOW], [']', 'slow', SLOW]]);

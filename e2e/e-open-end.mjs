// Right split, in a bundle, the LAST email of the list open: e or d. At the end of its list Gmail has no email to go on
// to: the archived one stays in the pane, and its cursor goes to the row above only as the row pops out, 0.76-1.04s
// after the key (plain Gmail, live 2026-12-24, 4 of 4). With nothing sent there, the archived email stood in the pane
// for good, and ↑ went on from the row Gmail's cursor had gone to: the email right above the archived one never
// showed. There, and only there, one k of ours opens the email above, and ↑ then goes one email up.
// ] on the first email of a list is taken to be the same the other way round (not measured): one j opens the email
// below.
// (In the middle of a list nothing of ours may move Gmail's cursor: e-open-slow.)
// node e2e/e-open-end.mjs <extension dir> <fixture.html>
import { eOpen, LIVE, QUICK, SLOW } from './lib/e-open.mjs';
await eOpen([['e', 'quick', QUICK, 'end'], ['e', 'as live', LIVE, 'end'], ['e', 'slow', SLOW, 'end'], ['d', 'as live', LIVE, 'end'], [']', 'as live', LIVE, 'top']]);

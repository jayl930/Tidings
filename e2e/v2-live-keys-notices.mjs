// The hurried user for the real Gmail (e2e/live/keys.js) on the stand-in: that it does notice what is wrong. A picture that is
// up for longer than it is told, an email that is not where it was, or its text (by where that stands, not by how far the
// email is scrolled), another email in its place, a change Gmail is never told of. The rest of it: v2-live-keys.mjs.
import { b, begin, drive, MAILS, SEED, TEXT, why, WIDE } from './lib/live-keys.mjs';
import { check, report } from './lib/v2.mjs';

/** Each is broken from the z's on, and what the tool says of it. */
const BROKEN = [
  ['the picture is up for more than 5 ms', { limits: { picture: 5 } }, '', /the picture is up for more than 5 ms/],
  ['the picture stands over an email that has just come up', { limits: { fresh: 1e6 } }, '', /the picture came over/],
  // (Told so for one frame. Put on the page itself, it is taken off again before a frame shows it.)
  ['another email stands in its place', {}, "const e = window.__eyes; const each = e.each; e.each = (t, f) => { e.each = each; each(t, { ...f, stage: 'read-split', email: 'thread-f:9', picture: false }); };", /thread-f:9 is up in the place of/],
  // (Every 0.7 s, for the first round with nothing behind the z's may be a later one. With text that is still in sight further down.)
  ['the text of the email goes 60px down by itself, and the email is scrolled as far as before', { seed: 45, texts: Object.fromEntries(MAILS.map((m) => [m.id, TEXT])) }, "const st = document.head.appendChild(document.createElement('style')); st.textContent = 'div.a3s { transform: translateY(60px); }'; setInterval(() => (st.disabled = !st.disabled), 700);", /what is read in the email st(ood|ands) -?\d+ px from its place/],
  ['Gmail is never told of a change', { limits: { owed: 4000 } }, "setInterval(() => localStorage.setItem('tidings-owed:x:y', '[{}]'), 50);", /^Gmail is still owed \d/],
];
for (const [what, options, js, says] of BROKEN) {
  await begin(options.texts && { texts: options.texts });
  const is = await drive({ seed: options.seed ?? SEED, keys: 120, trips: 1, limits: { ...WIDE, ...options.limits } }, js);
  check(`it says so where ${what}`, says.test(why(is)) || why(is), true);
}
report(b.errs);
await b.close();

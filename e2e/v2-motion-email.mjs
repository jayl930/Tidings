// The email beside our list while the rows move, as it is painted (on Gmail's page as it was seen live:
// e2e/lib/v2.mjs). When it is archived, the rows glide and Gmail's reader goes on to the next one, which may come up in
// the middle of the motion: in every frame the reader shows the email that was up (a picture of it, on its way to pale:
// lib/engine/emailStill.ts), nothing, or the next one, each laid out as it is at rest (lib/engine/reader.ts). So too
// when the first one is opened, and whether Gmail's reader starts an email 46px in or 72px. No part of an email is ever
// seen moving to its place by itself. What is where is read from the frames (e2e/lib/frames.mjs): each part of the
// reader has a colour of its own, put there by the test. (The rows themselves: v2-motion.mjs.) Nothing here goes by how
// long a motion takes: a busy machine paints fewer frames of it, and hands on fewer still.
// node e2e/v2-motion-email.mjs <extension dir>
import { decodePng, record } from './lib/frames.mjs';
import { check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const rec = await record(page);
const N = 40;
/** A long subject and a short one in turn, so that the reader is laid out another way for each next email. */
const MAILS = Array.from({ length: N }, (_, i) => mail(N - i, { unread: false, labels: ['Work'], subject: i % 2 ? 'Short' : 'A subject with enough words in it that it goes on for more than one line in any window we look at here' }));
const press = (key) => page.keyboard.press(key);
const rest = () => page.waitForTimeout(700);
const shot = async () => decodePng(await page.screenshot());
async function open(css) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, split: true }, css));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, N);
  await rest();
}

/** What of Gmail's reader is looked for in a frame, each in a colour of its own, and where it shows: [left, top, right, bottom] in the picture's px. */
const PARTS = { subject: [250, 0, 250], archive: [0, 250, 250], more: [0, 0, 250], chips: [250, 250, 0], text: [250, 120, 0] };
// (The button by its class: the still picture of an email that left the list has no numbers on its buttons.)
const PARTS_CSS = `h2.hP { background: rgb(${PARTS.subject}); } div.aeH .T-I.lR { background: rgb(${PARTS.archive}); } div.aeH .nf { background: rgb(${PARTS.more}); } div.hN { background: rgb(${PARTS.chips}); } div.a3s { background: rgb(${PARTS.text}); }`;
/** So far off its colour, of 255, a part counts as there in full. */
const FULL = 5;
/** And so far off as all but there. */
const NEARLY = 40;
const COLOURS = Object.values(PARTS);
/** What was read of a frame, by how far off a colour may be: most of them are asked for more than once. */
const known = new WeakMap();
function reader(png, off = FULL) {
  const had = known.get(png) ?? known.set(png, {}).get(png);
  return (had[off] ??= read(png, off));
}
// (A million pixels a frame, and hundreds of frames: numbers alone, and nothing made for a pixel. With a list made for each
// it took 0.06 or 0.18s a frame, by where in the picture the parts stood: 90s more for this script on GitHub, 2026-12-30.)
function read({ data, width, height, channels }, off) {
  const boxes = COLOURS.map(() => [width, height, -1, -1]);
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += channels) {
      for (let n = 0; n < COLOURS.length; n++) {
        const c = COLOURS[n];
        if (Math.abs(data[i] - c[0]) > off || Math.abs(data[i + 1] - c[1]) > off || Math.abs(data[i + 2] - c[2]) > off) continue;
        const at = boxes[n];
        if (x < at[0]) at[0] = x;
        if (y < at[1]) at[1] = y;
        if (x > at[2]) at[2] = x;
        at[3] = y;
      }
    }
  }
  return JSON.stringify(Object.fromEntries(Object.keys(PARTS).map((name, n) => [name, boxes[n]]).filter(([, at]) => at[2] >= 0)));
}
/** How much is seen of an email's text, of 100, where it is seen most: next to nothing where the reader is empty. (Blue is what its colour has none of.) */
function textIn(png) {
  let most = 0;
  for (let y = 300; y < png.height; y += 40) for (let x = Math.round(png.width / 2); x < png.width - 100; x += 40) most = Math.max(most, 255 - png.data[(y * png.width + x) * png.channels + 2]);
  return Math.round(most / 2.55);
}
const NOTHING = '{}';
/** The bar alone, as this email has it: it stays from one email to the next. */
const barOf = (place) => JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(place)).filter(([k]) => k === 'archive' || k === 'more')));
/** The email `n` up in the reader, and at rest. */
const upNow = async (n) => {
  await until(page, (id) => document.documentElement.getAttribute('data-tidings-stage') === 'read-split' && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === id, idOf(n));
  await rest();
  return reader(await shot());
};
const seenIn = (frames) => [...new Set(frames.map((png) => reader(png)))];
/**
 * An email that folds the panel comes in from the right with the page (lib/engine/glide.ts; moment by moment:
 * v2-fold.mjs). By the time it shows in full there is next to nothing left of the way: every part of it is as
 * high as it will be, and 2px to the right at the most.
 */
const comesIn = (frame, place) => {
  const [now, then] = [JSON.parse(frame), JSON.parse(place)];
  return Object.keys(then).every((k) => now[k]?.every((v, i) => (i % 2 ? v === then[k][i] : v >= then[k][i] && v <= then[k][i] + 2)));
};
/**
 * The same for a frame in which the email is there in full, and Gmail's buttons over it are not yet. They are an element of
 * their own with a motion of its own, and in a painted frame they can be a step behind: 97 of 255 off their colours where
 * the email was 86 (2026-12-26). They have to be all but there by then, and in their place.
 */
const nearlyIn = (frames, seen, place) => frames.filter((png) => reader(png) === seen).every((png) => comesIn(reader(png, NEARLY), place));
/**
 * From one email to the next beside our list the one fades out as it goes a little way up, and the next one rises in
 * (lib/engine/emailMotion.ts; moment by moment: v2-read-next.mjs). It is found here by its colours, and so only where it
 * shows in full: next to nothing of that way is left then. All of it is there, and at most 1px higher or lower.
 */
const isAt = (frame, place) => {
  const [now, then] = [JSON.parse(frame), JSON.parse(place)];
  return Object.keys(then).every((k) => now[k]?.every((v, i) => Math.abs(v - then[k][i]) <= i % 2));
};
/** Of what the frames showed: what is neither nothing, or the bar alone, nor one of these emails in its place. */
const elsewhere = (seen, ...places) => seen.filter((v) => ![NOTHING, barOf(places[0])].includes(v) && !places.some((place) => place && isAt(v, place)));
// (Where Gmail's reader starts an email was seen to differ: e2e/lib/v2.mjs has the one, this the other.)
const starts = {};
for (const [own, css] of [[46, ''], [72, 'div.fake-top, div.bh { padding-left: 72px; }']]) {
  const what = `the reader starting at ${own}`;
  await open(PARTS_CSS + css);
  /** What the reader shows for each email when it is opened at rest. */
  const still = {};
  for (const n of [N, N - 1, N - 2, N - 3]) {
    rec.cut();
    await press(n === N ? 'Enter' : 'j');
    still[n] = await upNow(n);
    const frames = rec.cut();
    check(`${what}: in every frame an email that is opened stands in its place, or is not there yet`, elsewhere(seenIn(frames), still[n], still[n + 1]).filter((v) => !(n === N && (comesIn(v, still[n]) || nearlyIn(frames, v, still[n])))), []);
  }
  starts[own] = still[N];
  check(`${what}: it is laid out another way for a long subject than for a short one`, [still[N] === still[N - 2], still[N - 1] === still[N - 3], still[N] === still[N - 1], Object.keys(JSON.parse(still[N])).length], [true, true, false, 5]);
  await press('k');
  await upNow(N - 2);
  rec.cut();
  await press('e');
  const onE = await upNow(N - 3);
  const onWay = rec.cut();
  const inE = seenIn(onWay);
  check(`${what}, e on the email being read: in every frame the reader shows that email, nothing, or the next one, each in its place`, elsewhere(inE, still[N - 2], still[N - 3]), []);
  check(`${what}, e on the email being read: the buttons over it are there in every frame, in their place`, [...new Set(onWay.map((png) => barOf(reader(png))))], [barOf(still[N - 2])]);
  check(`${what}, e on the email being read: the next one stands as when it is opened from the list`, onE, still[N - 3]);
  // (The one goes out as the next one rises in from nothing, and both are seen: `goesOut` in lib/engine/emailStill.ts.)
  check(`${what}, e on the email being read: in no frame there is neither of the two to be seen`, onWay.length ? onWay.map(textIn).filter((n) => n < 25) : 'no frame', []);
  // The next email comes up while the rows make room for the one that comes back: pressed in the page, in the step
  // the next one comes on show.
  for (const n of [N - 1, N]) {
    await press('k');
    await upNow(n);
  }
  rec.cut();
  await page.evaluate(() => {
    window.__met = null;
    const up = () => document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id');
    const was = up();
    const seen = new MutationObserver(() => {
      const is = up();
      if (!is || is === was) return;
      seen.disconnect();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', keyCode: 90, bubbles: true, cancelable: true }));
      window.__met = document.querySelectorAll('#tidings-list [data-tidings-glides]').length > 0;
    });
    seen.observe(document.body, { childList: true, subtree: true });
  });
  await press('e');
  const onZ = await upNow(N - 1);
  const inZ = seenIn(rec.cut());
  check(`${what}, z as the next email comes up: the rows glide while it is laid out`, await page.evaluate(() => window.__met), true);
  check(`${what}, z as the next email comes up: in every frame the reader shows an email in its place, or nothing but the bar`, elsewhere(inZ, still[N], still[N - 1]), []);
  check(`${what}, z as the next email comes up: it stays, in its place`, onZ, still[N - 1]);
}
check("an email stands in the same place wherever Gmail's reader starts it", starts[72], starts[46]);

await rec.stop();
report(b.errs);
await b.close();

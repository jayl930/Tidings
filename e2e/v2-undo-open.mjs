// Mail that is brought back while another email is up is back in Gmail as well, and soon (the new structure): the email
// is left for it for a moment, in which the user touches nothing, and nobody sees that (the trip in lib/core/runner.ts,
// lib/screen/stay.ts). Seen on real Gmail in live round 24: e e, z z, and Gmail had both archived for as long as an
// email stayed up. Every frame that is painted is looked at:
// - e e z z with an email up, and nothing after that: both are in Gmail's inbox a few seconds later. The email stands
//   where it stood all along, as far down as it was read, and no frame shows an empty place or another email.
// - The tab loaded anew right behind the second z, on that email: the next tab does it, with the email up.
// - A key in the middle of it: the next email comes up, and Gmail is told all the same. (Every frame of that: v2-trip-key.mjs.)
// node e2e/v2-undo-open.mjs <extension dir> <the old stand-in page> <out dir>
import { N, title, undoOpen } from './lib/undo-open.mjs';
import { check, launch, report, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
await page.setViewportSize({ width: 1274, height: 911 });
const { press, rest, inGmail, upIs, broughtBack, loadedAnew, film, seen, back } = undoOpen(b, page);

// ---- nothing is pressed after the second z ----
await broughtBack();
await film();
await press('z');
await rest(150);
await press('z');
const from = Date.now();
await back();
console.log(`     both are back in Gmail ${Date.now() - from} ms after the second z`);
await until(page, () => !document.getElementById('tidings-email-still'));
await rest(500);
const frames = await seen();
if (process.env.FILM) console.log(JSON.stringify(frames));
check('Gmail left the email for it', new Set(frames.map(({ now }) => now.gmail)).size > 1, true);
check('no frame shows an empty place, or another email', frames.filter(({ now }) => !now.there || now.email !== title(N - 2)), []);
check('the email stands in one place all along', new Set(frames.map(({ now }) => now.top)).size, 1);
await upIs(N - 2);
check('it is as far down as it was read', await page.evaluate(() => document.querySelector('div[role="main"] h2.hP').closest('div.Tm').scrollTop), 300);
check('the inbox is as it was before the first e', (await inGmail()).length, N);

// ---- the tab is loaded anew before Gmail was told ----
await broughtBack();
await press('z');
await rest(100);
await press('z');
const gone = await loadedAnew();
check('Gmail has at least one of them archived still, as the tab goes', gone.length > 0, true);
await upIs(N - 2);
await back();
check('the next tab has them back, with the email up', (await inGmail()).length, N);
await until(page, () => !document.getElementById('tidings-email-still'));
await upIs(N - 2);

// ---- a key while Gmail is away ----
await broughtBack();
await press('z');
await rest(100);
await press('z');
await until(page, () => !!document.getElementById('tidings-email-still'));
await press('j');
await upIs(N - 3);
check('the picture of the one before goes as the next one comes', await page.evaluate(() => !!document.getElementById('tidings-email-still')), false);
await back();
check('and both are back in Gmail all the same', (await inGmail()).length, N);

report(b.errs);
await b.close();

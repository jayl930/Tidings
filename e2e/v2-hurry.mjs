// An email the user waits for goes before a read of the inbox, in a real browser (the new structure): asked for in the
// middle of a read of three pages it is up as fast as without one, also with Gmail on a further page at that moment.
// The page starts the app itself, so that the reads begin when the test says so (e2e/lib/by-page.mjs).
// node e2e/v2-hurry.mjs
import { byPage, scene } from './lib/by-page.mjs';
import { check, idOf, mail, report, until } from './lib/v2.mjs';

const { page, errs, close, open, address, isBack, press } = await byPage(Array.from({ length: 130 }, (_, i) => mail(130 - i, { unread: false })));
/** The email is asked for: how long it takes to be up, ms. `ago`: a read of the inbox began this long before. */
async function took(id, ago) {
  if (ago !== null) await page.evaluate(() => window.tidings.app.runner.refresh());
  if (ago) await page.waitForTimeout(ago);
  const at = await address();
  const ms = await page.evaluate(
    (want) =>
      new Promise((done) => {
        const { app } = window.tidings;
        const since = performance.now();
        app.core.open(want);
        app.engine.hurry();
        const look = () => (app.engine.showing() === want ? done(performance.now() - since) : requestAnimationFrame(look));
        look();
      }),
    id,
  );
  await press('Escape');
  await isBack();
  await until(page, () => window.tidings.app.runner.idle());
  return { ms, at };
}
// (Gmail has an email it showed before at hand: what is measured is the way there, not Gmail's loading.)
await scene('an email in the middle of a read', async () => {
  await open({ page: 50 });
  const ID = idOf(125);
  await took(ID, null);
  const from = new Set();
  const times = { list: [], read: [] };
  for (let i = 0; i < 10; i++) {
    times.list.push((await took(ID, null)).ms);
    const r = await took(ID, 100 + i * 170);
    times.read.push(r.ms);
    from.add(r.at);
  }
  const mean = (list) => Math.round(list.reduce((sum, v) => sum + v, 0) / list.length);
  console.log(`an email is up after ${mean(times.list)} ms from the list, and after ${mean(times.read)} ms in the middle of a read (asked for at ${[...from].join(', ')}): ${times.read.map(Math.round).join(' ')}`);
  check('an email opened in the middle of a read of three pages is up as fast as from the list', mean(times.read) - mean(times.list) < 250, true);
  check('some were asked for with Gmail on a further page', [...from].some((at) => /^inbox\/p/.test(at)), true);
});

report(errs);
await close();

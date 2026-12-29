// What stands in the email's place beside our list, in every frame, between one email and the next (on Gmail's page as
// it was seen live: e2e/lib/v2.mjs). The rules are in lib/screen/reading.ts, the picture in lib/engine/emailStill.ts,
// their scenes in lib/screen/reading.test.ts. Here, with Gmail as quick as the real one:
// - An email that was archived or deleted, or that lost the bundle's label by one of Gmail's own means, stays to be
//   seen, pale after a moment, until the next one is there: no frame has an empty place, and none has Gmail's own list. It stands where
//   it stood, as far down as it was read, and is as strong as it is to be.
// node e2e/v2-pane.mjs <extension dir>
import { check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const N = 20;
const MAILS = Array.from({ length: N }, (_, i) => mail(N - i, { labels: ['Work'], subject: i % 2 ? 'Short' : 'A subject with enough words in it that it goes on for more than one line in any window we look at here' }));
const press = (key) => page.keyboard.press(key);
const rest = (ms = 700) => page.waitForTimeout(ms);

async function open() {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  b.serve(await fakeGmail({ mails: MAILS, split: true, quirks: { bySelf: 0 } }));
  await page.goto(GMAIL + '#inbox');
  await until(page, () => /^list/.test(document.documentElement.getAttribute('data-tidings-stage') ?? ''), null, 30_000);
  await clickBundle(page, 'label:Work');
  await page.mouse.move(0, 0);
  await rest(1500);
  // (On the real one an email is up 0.22 to 0.27s after it was asked for.)
  await page.evaluate(() => {
    for (const id of window.gmail.box.keys()) window.gmail.loaded.add(id);
    window.gmail.againAfter = 245;
  });
}
const upNow = async (n) => {
  await until(page, (id) => document.documentElement.getAttribute('data-tidings-stage') === 'read-split' && !document.getElementById('tidings-email-still') && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === id, idOf(n));
  await rest();
};
/** From here on, in every frame: what is seen in the email's place, how much of it, where its text begins, how far down it is. */
const watch = () =>
  page.evaluate(() => {
    const me = (window.__me = {});
    window.__seen = [];
    const look = () => {
      if (window.__me !== me) return;
      const card = document.querySelector('div.nH.bkK').getBoundingClientRect();
      const front = document.elementFromPoint(card.left + card.width / 2, card.top + 500);
      const still = document.getElementById('tidings-email-still');
      const from = front?.closest('#tidings-email-still') ?? (front?.closest('div[role="main"]')?.querySelector('h2.hP') && front.closest('div.nH.bkK > div.nH'));
      const email = from?.querySelector('div.Tm > div.aeF');
      const id = document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') ?? null;
      const text = from?.querySelector('div.a3s').getBoundingClientRect();
      const is = {
        what: !from ? 'nothing' : still === from ? 'picture' : id,
        strong: email ? +getComputedStyle(email).opacity : 0,
        at: text ? [Math.round(text.left), Math.round(text.top - (parseFloat(getComputedStyle(email).translate.split(' ')[1]) || 0) + from.querySelector('div.Tm').scrollTop)] : null,
        down: from?.querySelector('div.Tm').scrollTop ?? 0,
        t: performance.now(),
      };
      window.__seen.push(is);
      requestAnimationFrame(look);
    };
    look();
  });
const seen = () => page.evaluate(() => ((window.__me = null), window.__seen));
const each = (xs) => xs.filter((x, i) => x !== xs[i - 1]);

// ---- an email that left the list ----
await open();
// (Gmail takes long for the next one: the one before stays in full for 450 ms.)
await page.evaluate(() => Object.assign(window.gmail, { newAfter: [900, 900], againAfter: 900 }));
await press('Enter');
await upNow(N);
let at = N;
for (const [name, does] of [
  ['e', () => press('e')],
  ['d', () => press('d')],
  ["Gmail's own Archive", () => page.locator('div.aeH .T-I[act="7"]').click()],
]) {
  await page.evaluate(() => void (document.querySelector('div.Tm:has(h2.hP)').scrollTop = 120));
  await rest(200);
  await watch();
  await does();
  await upNow(at - 1);
  const frames = await seen();
  const pale = frames.filter((f) => f.what === 'picture');
  check(`${name}: in every frame that email, then a picture of it, then the next one`, each(frames.map((f) => f.what)), [idOf(at), 'picture', idOf(at - 1)]);
  check(`${name}: the picture goes pale and stays so`, [pale.every((f, i) => !i || f.strong <= pale[i - 1].strong), pale.at(-1).strong], [true, 0.4]);
  check(`${name}: it stands where the email stood, as far down as it was read, and the next one starts at its top`, [each(pale.map((f) => `${f.at} ${f.down}`)), frames.at(-1).down], [[`${frames[0].at} 120`], 0]);
  console.log(`     ${name}: the picture for ${Math.round(pale.at(-1).t - pale[0].t)} ms, the next one in full after ${Math.round(frames.find((f) => f.what === idOf(at - 1) && f.strong > 0.99).t - pale[0].t)} ms`);
  at--;
}

report(b.errs);
await b.close();

// The browser's Back right after an email was archived from inside, in a real browser (the new structure: lib/app/steps.ts).
// Gmail leaves such an email by itself for its list, half of the times by a step of its own on top of that of the email. The
// two steps are gone once nothing is asked of Gmail any more. Back pressed before that brought the email up again. So:
// emails are archived until Gmail has left one that way, and the browser's own Back is pressed while both steps are there.
// It leads to the screen before the list, and in no frame painted on the way is an email on show.
// node e2e/v2-steps-left.mjs <extension dir>
import { begun, check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, launch, mail, report, resting, stageIs, switchTab, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
await page.setViewportSize({ width: 1274, height: 911 });
const MAILS = Array.from({ length: 40 }, (_, i) => 40 - i).map((n) => mail(n, { unread: false, labels: [['A', 'B'][n % 2]] }));
const rest = (ms) => page.waitForTimeout(ms);
const header = () => page.evaluate(() => document.querySelector('#tidings-list > .tidings-head')?.shadowRoot?.querySelector('h1')?.textContent ?? '');
const index = () => page.evaluate(() => navigation.currentEntry.index);

b.serve('<!doctype html><title>Gmail</title>');
await page.goto(ELSEWHERE);
await switchTab(page, '1');
b.serve(await fakeGmail({ mails: MAILS, split: false, page: 10, labels: ['A', 'B'] }));
await page.goto(GMAIL + '#inbox');
await stageIs(page, 'list');
await begun(page);
await resting(page);
const first = await index();

let pressed = 0;
for (let n = 0; n < 16 && pressed < 2; n++) {
  if ((await index()) === first) {
    await clickBundle(page, 'label:A');
    await rest(1200);
  }
  await page.keyboard.press('Enter');
  await until(page, () => window.gmail.onShow === 'reader');
  await rest(500);
  await page.keyboard.press('e');
  // Gmail's own step is there, on top of that of the email; or it went back, and there is none.
  const left = await page.evaluate(async (at) => {
    for (const end = performance.now() + 4000; performance.now() < end; await new Promise((r) => setTimeout(r, 1))) {
      const now = navigation.currentEntry.index;
      if (now === at + 1) return false;
      if (now === at + 3) return true;
    }
    return null;
  }, first);
  if (left) {
    await page.evaluate(() => {
      window.seen = [];
      const look = () => (window.seen.push(document.documentElement.getAttribute('data-tidings-stage')), (window.looking = requestAnimationFrame(look)));
      look();
    });
    const from = await index();
    await page.goBack({ waitUntil: 'commit' });
    await rest(2500);
    const seen = await page.evaluate(() => (cancelAnimationFrame(window.looking), window.seen));
    // (Too late: Gmail was done, and the tab back on the list. That is what e2e/v2-steps.mjs has.)
    if (from !== first + 3) continue;
    pressed++;
    check(`Back ${pressed}: the screen before is on show`, [await header(), await index()], ['Home', first]);
    check(`Back ${pressed}: an email is on show in no frame`, seen.slice(2).filter((s) => !/^list/.test(s ?? '')), []);
  }
  await rest(1500);
}
check('Back was pressed with the steps of an archived email still there', pressed, 2);

report(b.errs);
await b.close();

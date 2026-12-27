// The browser's Back and Forward with our screens, in a real browser (the new structure: lib/app/steps.ts). Four rounds:
// Gmail in its split layout and without it, and in each of them standing on the list the user looks at
// (lib/engine/ahead.ts) and staying at its inbox. In each:
// - three bundles are clicked, two emails are read in the third, one after the other. Back all the way: the list they
//   were opened from, then each bundle, then Home, from where one more would leave the page. Every single Back changes
//   what is on show.
// - Forward all the way: the bundles again, and the email that was read last.
// - an email that was closed leaves no step behind: Back leads to the bundle before.
// - a view of Gmail's own in between is come back to as well.
// - the tab is loaded anew in the middle: Back leads through the screens of before, never to a page of search results.
// node e2e/v2-back.mjs <extension dir>
import { begun, check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, resting, stageIs, switchTab, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
await page.setViewportSize({ width: 1274, height: 911 });
const MAILS = Array.from({ length: 30 }, (_, i) => 30 - i).map((n) => mail(n, { unread: false, labels: [['A', 'B', 'C'][n % 3]] }));
const rest = (ms) => page.waitForTimeout(ms);
/** What is on show: the bundle the header names, and the email that is up; or the address of a view of Gmail's own. */
const shows = () => page.evaluate(() => {
  const stage = document.documentElement.getAttribute('data-tidings-stage');
  if (stage === 'native') return location.hash;
  const email = window.gmail.onShow === 'reader' && /^read/.test(stage) ? ` email ${Number(window.gmail.opened.slice(-3))}` : '';
  return (document.querySelector('#tidings-list > .tidings-head')?.shadowRoot?.querySelector('h1')?.textContent ?? stage) + email;
});
const index = () => page.evaluate(() => navigation.currentEntry.index);
/** The step of the browser's own (as its button and its keys have it), and what is on show once it is quiet. */
async function step(way) {
  await (way < 0 ? page.goBack({ waitUntil: 'commit' }) : page.goForward({ waitUntil: 'commit' }));
  await rest(900);
  return shows();
}
const click = async (name) => {
  await clickBundle(page, `label:${name}`);
  await rest(1200);
};

for (const split of [true, false])
  for (const ahead of [true, false]) {
    const at = `${split ? 'split' : 'one column'}, Gmail ${ahead ? 'ahead' : 'at its inbox'}: `;
    b.serve('<!doctype html><title>Gmail</title>');
    await page.goto(ELSEWHERE);
    await switchTab(page, '1');
    const html = await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, split, page: 10, labels: ['A', 'B', 'C'], ahead });
    b.serve(html);
    await page.goto(GMAIL + '#inbox');
    await stageIs(page, 'list');
    await begun(page);
    await resting(page);
    const first = await index();
    check(at + 'nothing is done yet, and no step is there to go back over', [await shows(), first], ['Home', first]);

    for (const name of ['A', 'B', 'C']) await click(name);
    check(at + 'each bundle that is clicked is one step', [await shows(), (await index()) - first], ['C', 3]);
    for (const [key, n] of [['Enter', 29], ['j', 26]]) {
      await page.keyboard.press(key);
      await until(page, (id) => window.gmail.opened === id && window.gmail.onShow === 'reader', idOf(n));
      await rest(1000);
    }
    const read = await shows();
    check(at + 'two emails read one after the other are one step', [read, (await index()) - first], ['C email 26', 4]);
    const back = [];
    while ((await index()) > first) back.push(await step(-1));
    check(at + 'Back all the way: the list, each bundle, Home', back, ['C', 'B', 'A', 'Home']);
    const on = [];
    for (let n = 0; n < 4; n++) on.push(await step(1));
    check(at + 'Forward all the way: the bundles, and the email again', on, ['A', 'B', 'C', read]);

    await page.keyboard.press('Escape');
    await rest(1500);
    check(at + 'the email is closed, and its step is gone', [await shows(), (await index()) - first], ['C', 3]);
    check(at + 'Back from there leads to the bundle before', await step(-1), 'B');

    await page.evaluate(() => window.gmail.visit('starred'));
    await stageIs(page, 'native');
    await rest(800);
    await click('A');
    check(at + "a bundle clicked beside a view of Gmail's own", await shows(), 'A');
    check(at + 'Back leads to that view, and from there to the bundle before it', [await step(-1), await step(-1)], ['#starred', 'B']);

    // Loaded anew, the tab has its history still.
    await click('C');
    b.serve(html, { same: true });
    await page.reload({ waitUntil: 'commit' });
    await stageIs(page, 'list');
    await begun(page);
    await rest(1500);
    check(at + 'F5: the bundle is on show again', await shows(), 'C');
    const anew = [];
    while ((await index()) > first) anew.push(await step(-1));
    check(at + 'Back leads through the bundles of before', anew, ['B', 'A', 'Home']);
  }

report(b.errs);
await b.close();

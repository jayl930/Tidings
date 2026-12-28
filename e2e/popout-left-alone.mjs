// Gmail's other pages on mail.google.com are left alone: an email in a window of its own (Cmd-click on a row, "Open in new
// window") and the print views. (The panel once came up in such a window and sent it to Home, and the email never showed:
// live 2026-12-19.) In a real browser on the stand-in for Gmail's page (e2e/lib/v2.mjs), whose app page is held against them.
import { check, ELSEWHERE, fakeGmail, GMAIL, launch, mail, report, toInbox } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
await page.goto(ELSEWHERE);
b.serve(await fakeGmail({ mails: [2, 1].map((n) => mail(n, { labels: ['Alpha'] })), quirks: { bySelf: 0 } }));

/** What of ours is on the page: elements by their ids, and the words we write on the page itself. */
const ours = () =>
  page.evaluate(() => [
    ...[...document.querySelectorAll('[id^="tidings"]')].map((el) => el.id),
    ...[...document.querySelectorAll('*')].flatMap((el) => [...el.attributes].map((a) => a.name)).filter((name) => name.startsWith('data-tidings')),
  ]);

// The page with our panel first: what is looked for has to be there where we are.
await page.goto(GMAIL + '#inbox');
await toInbox(page);
const there = await ours();
check("on Gmail's app page there is our panel, our list and our word on the page", ['tidings-panel', 'tidings-list', 'data-tidings-stage'].filter((x) => !there.includes(x)), []);

for (const [what, address] of [
  ['an email in its own window', GMAIL + 'popout?ver=x&search=query&th=%23thread-f:1001&cvid=1'],
  ['a print view', GMAIL + '?ik=abc&view=pt&search=all&permthid=thread-f:1001'],
]) {
  await page.goto(address);
  await page.waitForFunction(() => !!window.gmail);
  await page.waitForTimeout(3000);
  check(`${what}: nothing of ours is on it`, await ours(), []);
  check(`${what}: it is where it was opened`, page.url(), address);
}
report(b.errs);
await b.close();

// The last mail of the inbox is archived in the new structure: our list is there, with nothing in it, until Gmail has
// done it and says that the inbox is empty. Never is Gmail's own list in sight, which has the mail for that long, as if
// the key had not been heard. In a real browser with the extension loaded and the tab switched to it (e2e/lib/v2.mjs),
// every picture the browser painted read for what is in it (e2e/lib/insight.mjs). For one mail in the whole inbox, by the
// key in the list, and for the last bundle, by the key in the panel; in both of Gmail's layouts.
//
// WAITS for the stage of an empty inbox (lib/screen/stage.ts): it is Gmail's own list from the key on, so the mail is in
// sight again for the moment Gmail takes. Until then this script fails, and has no place in timings.json.
// node e2e/v2-last-out.mjs <extension dir>
import { COLORS, insight } from './lib/insight.mjs';
import { begun, check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, launch, mail, report, sight, switchTab, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const eyes = await insight(page);
const press = (key) => page.keyboard.press(key);

for (const split of [false, true]) {
  for (const [what, mails, keys] of [['one mail in the whole inbox', [mail(9)], ['e']], ['the last bundle', [mail(9, { labels: ['Club'] }), mail(8, { labels: ['Club'] })], ['ArrowLeft', 'e']]]) {
    b.serve('<!doctype html><title>Gmail</title>');
    await page.goto(ELSEWHERE);
    await switchTab(page, '1');
    b.serve(await fakeGmail({ mails, quirks: { bySelf: 0 }, split }, COLORS));
    await page.goto(GMAIL + '#inbox');
    await toInbox(page);
    await begun(page);
    if (mails.length > 1) await clickBundle(page, 'label:Club');
    await page.waitForTimeout(500);
    await eyes.seen();
    for (const key of keys) await press(key);
    await until(page, () => window.gmail.did.length === 1 && !!document.querySelector('div[role="main"] td.TC'));
    await page.waitForTimeout(500);
    check(`${split ? 'split' : 'alone'}, ${what}: our list, and then Gmail's word that there is nothing, with none of its rows before it`, await eyes.seen(), ['our rows', "Gmail's empty card"]);
    check(`${split ? 'split' : 'alone'}, ${what}: it is out of the inbox`, [(await sight(page)).stage, await page.evaluate(() => [...window.gmail.box.values()].filter((f) => f.inbox).length)], ['native', 0]);
  }
}

await eyes.stop();
report(b.errs);
await b.close();

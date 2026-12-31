// A row under the mouse, in the narrow list beside the reading pane: Gmail puts the row's buttons where the date stood, and
// the names give way to them. In a real browser with the extension loaded, in a bundle beside an email and in Gmail's
// own Sent: the row stays as high as it was, so that nothing below it moves, and the names, short or long, read or unread, end
// before the buttons.
// node e2e/v2-row-hover.mjs <extension dir>
import { ACCOUNT, check, fakeGmail, GMAIL, launch, mail, report, stageIs, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const LONG = ['Alexandria Montgomery', 'Bartholomew Richardson'];
// (Every third of them is in the stand-in's Sent too.)
const MAILS = Array.from({ length: 16 }, (_, i) => mail(16 - i, { unread: i % 4 < 2, ...(i % 2 && { senders: LONG }) }));
// (How Gmail divides the first line of a narrow row, live 2026-12-31: the names take what is left, up to a width that goes
// by the buttons under the mouse and by the date otherwise. What finds no room goes to the next line.)
const CSS = `
.Zs tr.zA td { box-sizing: content-box; }
.Zs tr.zA td.PF { flex-basis: 4px; } .Zs tr.zA td.oZ-x3 { flex-basis: 30px; } .Zs tr.zA td.apU { flex-basis: 20px; } .Zs tr.zA td.WA { flex-basis: 0; }
div.ae4.Zs tr.zA td.yX { flex: 1 1 120px; max-width: calc(100% - 156px); }
div.ae4.Zs tr.zA:hover td.yX { max-width: calc(100% - 220px); }
.Zs tr.zA td.yf { display: none; }
.Zs tr.zA td.a4W { order: 1; }
.Zs tr.zA td.xW { flex-basis: 102px; }
.Zs tr.zA:hover td.xW, .Zs tr.zA td.bq4 { display: none; }
.Zs tr.zA:hover td.bq4 { display: block; flex-basis: 166px; }`;
b.serve(await fakeGmail({ mails: MAILS, split: true, account: ACCOUNT, quirks: { bySelf: 0 } }, CSS));
// (So wide that the list beside an email has the width it had there.)
await page.setViewportSize({ width: 1100, height: 800 });
await page.goto(GMAIL + '#inbox');
await stageIs(page, 'list');

/** Each of the first rows with the mouse on it: how high it is, by how much the one below moved, and whether the names run into the buttons. */
async function each(list) {
  const rows = page.locator(`${list} tr.zA`);
  const out = [];
  for (let i = 0; i < 4; i++) {
    await page.mouse.move(5, 5);
    const at = () => rows.evaluateAll((all, n) => {
      const [row, next] = [all[n], all[n + 1]].map((r) => r.getBoundingClientRect());
      const [names, buttons] = ['td.yX', 'td.bq4'].map((q) => all[n].querySelector(q).getBoundingClientRect());
      return { high: Math.round(row.height), next: next.top, buttons: buttons.width, clear: names.right <= buttons.left && names.top === buttons.top };
    }, i);
    const rest = await at();
    await rows.nth(i).hover({ position: { x: 100, y: 50 } });
    const under = await at();
    out.push([rest.high, under.high, under.next - rest.next, under.buttons, under.clear]);
  }
  return out;
}
const STILL = Array(4).fill([60, 60, 0, 166, true]);

await toInbox(page);
await page.keyboard.press('Enter');
await stageIs(page, 'read-split');
await page.waitForTimeout(600);
check('in our list beside an email a row under the mouse stays as high as it is, its names clear of the buttons', await each('#tidings-list'), STILL);

await page.keyboard.press('Escape');
await page.evaluate(() => window.gmail.visit('sent'));
await until(page, () => document.documentElement.hasAttribute('data-tidings-dressed') && document.querySelectorAll('div.bkK div[role="main"] tr.zA').length > 0);
await page.waitForTimeout(400);
check("and so it does in Gmail's own Sent", await each('div.bkK div[role="main"]'), STILL);

report(b.errs);
await b.close();

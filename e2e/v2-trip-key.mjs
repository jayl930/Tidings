// A user who reads on while Gmail is away from the email that is up (the new structure: a trip, lib/core/runner.ts and
// lib/screen/stay.ts), with the times real Gmail takes. Live round 23: after j, e and a click the place of the email was
// empty for 0.75 to 1.35 s, once the email of before stood in it with the cursor on the next, and the next one
// was there. Every frame that is painted is looked at (e2e/lib/pane.mjs), for a key right
// after the picture came (Gmail is on its way to its list) and for one when Gmail is at the first of the two:
// - What stands there is the email they left, pale, and then the next one: no empty place, and not the old one as it was.
// - Both that were brought back are in Gmail's inbox in the end.
// SAY=1 says all that was seen.
// node e2e/v2-trip-key.mjs <extension dir>
import { asReal, film, seen } from './lib/pane.mjs';
import { check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, switchTab, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
await page.setViewportSize({ width: 1274, height: 911 });
const N = 20;
const MAILS = Array.from({ length: N }, (_, i) => mail(N - i, { unread: false }));
const press = (key) => page.keyboard.press(key);
const rest = (ms) => page.waitForTimeout(ms);
const upIs = (n) => until(page, (id) => document.documentElement.getAttribute('data-tidings-stage') === 'read-split' && !document.getElementById('tidings-email-still') && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === id, idOf(n));
const both = () => until(page, ([a, c]) => [a, c].every((id) => window.gmail.query('inbox').some((f) => f.id === id)), [idOf(N), idOf(N - 1)], 15_000);
const pictured = () => until(page, () => !!document.getElementById('tidings-email-still'));
const click = async (n) => {
  const r = await page.locator(`#tidings-list [data-tidings-row="${idOf(n)}"]`).boundingBox();
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
};

/** The third email is up, the first two were archived from the bare list and are back in ours. Gmail's own Undo did one of them, and the other has it leave the email. */
async function away() {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, split: true }));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await asReal(page);
  await rest(1000);
  await press('e');
  await rest(250);
  await press('e');
  await rest(1200);
  await press('Enter');
  await upIs(N - 2);
  await rest(3000);
  await press('z');
  await rest(220);
  await press('z');
  await pictured();
}

for (const [what, go] of [['j', () => press('j')], ['e', () => press('e')], ['a click', () => click(N - 3)]]) {
  for (const after of [15, 400]) {
    await away();
    await rest(after);
    await film(page);
    await go();
    await upIs(N - 3);
    await rest(2500);
    const all = await seen(page);
    const name = `${what}, ${after} ms after the picture came`;
    if (process.env.SAY) console.log(name, all.map((l) => `\n   ${l.at} for ${l.ms}: ${l.pane}, ${l.front} in front, cursor ${l.cursor}, Gmail at ${l.address}`).join(''));
    // (The key itself takes a frame or two, and an email that rises in is not seen in its first one.)
    const then = all.filter((l) => l.cursor === N - 3);
    check(`${name}: the place of the email is never empty`, then.filter((l) => l.front === 'nothing' && l.frames > 2), []);
    check(`${name}: the email of before is not there as if it were the next one`, then.filter((l) => (l.pane === `email ${N - 2}` || l.pane === `picture ${N - 2}`) && l.frames > 2), []);
    const up = then.find((l) => l.pane.startsWith(`email ${N - 3}`));
    check(`${name}: it is there within 1.4 s`, up.at < 1400 ? 'yes' : up.at, 'yes');
    await both();
    if (what === 'e') await until(page, (id) => !window.gmail.query('inbox').some((f) => f.id === id), idOf(N - 2), 15_000);
    check(`${name}: in the end both are in Gmail's inbox`, await page.evaluate(() => window.gmail.query('inbox').length), what === 'e' ? N - 1 : N);
  }
}

report(b.errs);
await b.close();

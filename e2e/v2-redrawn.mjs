// Mail archived on the phone, of which "View all" of its bundle has told us, in a real browser: as a label is put on
// another mail Gmail draws its list anew 0.9 s later, with the archived one still in it. Our list is not to have it again.
// node e2e/v2-redrawn.mjs <extension dir>
import { ACCOUNT, begun, check, clickBundle, fakeGmail, GMAIL, idOf, launch, mail, report, resting, stageIs } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const WATCH = 6000;
const MAILS = Array.from({ length: 30 }, (_, i) => 30 - i).map((n) => mail(n, { unread: false, labels: [n % 2 ? 'Club' : 'Work'] }));
await b.keep('settings:' + ACCOUNT, { pinned: ['Work'] });
const GONE = idOf(28);
b.serve(await fakeGmail({ mails: MAILS, split: false, page: 10, labels: ['Club', 'Work'], quirks: { bySelf: 0 } }));
for (let n = 0; n < 3; n++) {
  const page = await b.ctx.newPage();
  await page.setViewportSize({ width: 1274, height: 911 });
  await page.goto(GMAIL + '#inbox');
  await stageIs(page, 'list');
  await begun(page);
  await resting(page);
  await clickBundle(page, 'label:Work');
  await page.waitForTimeout(3000);
  const has = () => page.evaluate((id) => !!document.getElementById('tidings-list')?.innerHTML.includes(id), GONE);
  check(`${n}: it is in the bundle`, await has(), true);
  await page.evaluate((id) => window.gmail.elsewhere(id, { type: 'archive' }), GONE);
  await page.keyboard.press('v');
  await page.waitForTimeout(4000);
  await page.keyboard.press('v');
  await page.waitForTimeout(1500);
  check(`${n}: a search has told that it is gone`, await has(), false);
  // The cursor's mail gets a label, by the picker.
  await page.keyboard.press('l');
  await page.waitForTimeout(500);
  await page.keyboard.type('Club');
  await page.waitForTimeout(200);
  await page.keyboard.press('Enter');
  const seen = await page.evaluate(
    async ([id, ms]) => {
      const spans = [];
      const from = performance.now();
      let since = null;
      while (performance.now() - from < ms) {
        const on = !!document.getElementById('tidings-list')?.innerHTML.includes(id);
        const at = Math.round(performance.now() - from);
        if (on && since === null) since = at;
        if (!on && since !== null) spans.push([since, at]), (since = null);
        await new Promise((r) => requestAnimationFrame(r));
      }
      if (since !== null) spans.push([since, 'the end']);
      return spans;
    },
    [GONE, WATCH],
  );
  check(`${n}: it is not back (ms after the label)`, seen, []);
  await page.close();
}
report(b.errs);
await b.close();

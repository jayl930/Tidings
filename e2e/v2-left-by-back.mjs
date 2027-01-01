// Gmail's own Move to on the email that is up, which Gmail does not take; z; and the user leaves the email, by the browser's
// Back or by Gmail's Back button, so many ms after z: it must not come up again (lib/engine/hands.ts, `left`).
// node e2e/v2-left-by-back.mjs <extension dir>
import { begun, check, clickBundle, fakeGmail, GMAIL, launch, mail, report, resting, stageIs, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
await page.setViewportSize({ width: 1274, height: 911 });
const MAILS = Array.from({ length: 12 }, (_, i) => 12 - i).map((n) => mail(n, { unread: false, labels: ['A'] }));
const rest = (ms) => page.waitForTimeout(ms);
/** The middle of what the user presses, as it is on screen. */
const middle = (sel, words) =>
  page.evaluate(([s, w]) => {
    const el = [...document.querySelectorAll(s)].find((e) => e.getClientRects().length && (!w || e.textContent.trim() === w));
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  }, [sel, words]);
const press = async (sel, words) => {
  const at = await middle(sel, words);
  if (!at) throw new Error(`nothing to press: ${sel}`);
  await page.mouse.click(...at);
};
const WAYS = { browser: () => page.goBack({ waitUntil: 'commit' }), button: () => press('div[act="19"]') };
/** Before the repair the email was up again 4.1 s after z, at each of these moments; Gmail's own button never had that. */
const AGAIN_MS = 5500;
for (const [way, moments] of [['browser', [100, 500, 800]], ['button', [500]]])
  for (const after of moments) {
    b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, split: false, page: 20, labels: ['A'], ahead: false }));
    await page.goto('about:blank');
    await page.goto(GMAIL + '#inbox');
    await stageIs(page, 'list');
    await begun(page);
    await resting(page);
    await clickBundle(page, 'label:A');
    await rest(1200);
    await page.keyboard.press('Enter');
    await until(page, () => window.gmail.onShow === 'reader');
    await rest(2500);
    const was = await page.evaluate(() => {
      window.gmail.quirks = { ...window.gmail.quirks, dropped: 1 };
      return window.gmail.opened;
    });
    await page.keyboard.press('v');
    await rest(300);
    await press('.aX2 .J-N', 'Trash');
    await rest(160);
    await page.keyboard.press('z');
    await rest(after);
    const still = await page.evaluate(() => window.gmail.opened);
    await WAYS[way]();
    const seen = await page.evaluate(async (ms) => {
      const all = [];
      for (const t0 = performance.now(); performance.now() - t0 < ms; await new Promise(requestAnimationFrame)) {
        const now = `${document.documentElement.getAttribute('data-tidings-stage')} ${window.gmail.onShow === 'reader' ? window.gmail.opened : '-'}`;
        if (all.at(-1) !== now) all.push(now);
      }
      return all;
    }, AGAIN_MS);
    check(`${way}, ${after} ms after z: the email was up, and does not stay or come again`, [still === was, seen.at(-1).startsWith('list')], [true, true]);
  }
report(b.errs);
await b.close();

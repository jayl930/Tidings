// What stands at the top of the card is one row, by what is drawn and not by the boxes around it: the arrow that folds the
// panel, the dot and name of the bundle on screen, the buttons for the whole bundle, Gmail's buttons over an email beside
// the list and its own at their right end. (The header over the list was 2px higher than the rest: the owner saw it,
// 2026-12-30.) With the panel open and folded, in a wide and a narrow window, and with no email up.
// The line under it is one too: the first line of an email's subject is level with the buttons over our list (it stood
// 10px under them: the owner saw it, 2027-01-01).
import { begun, check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, stageIs, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();

/** How far the middle of each drawing is from 30px under the top of the card, where that is more than half a pixel; and how many of each kind there are. */
const row = () =>
  page.evaluate(() => {
    const top = document.getElementById('tidings-list').getBoundingClientRect().top;
    const head = document.querySelector('#tidings-list > .tidings-head').shadowRoot;
    const drawn = (root, what) => [...root.querySelectorAll(what)].filter((el) => el.getClientRects().length);
    const kinds = {
      arrow: drawn(document.getElementById('tidings-panel').shadowRoot, '.head button:last-of-type svg'),
      dot: drawn(head, '.bh-dot, .bh-home'),
      name: drawn(head, 'h1'),
      bundle: drawn(head, '.bh-acts svg'),
      email: drawn(document, 'div.nH.bkK div.aeH .T-I[act]'),
      right: drawn(document, 'div.nH.bkK div[role="main"] .bHJ > div'),
    };
    const off = [];
    // (Of the email's buttons those on the first line: in a narrow window there may be a second one.)
    const line = Math.min(...kinds.email.map((el) => el.getBoundingClientRect().top));
    for (const [kind, els] of Object.entries(kinds))
      for (const el of els) {
        const r = el.getBoundingClientRect();
        if (kind === 'email' && r.top > line + 1) continue;
        const from = r.top + r.height / 2 - top - 30;
        if (Math.abs(from) > 0.5) off.push(`${kind} ${Math.round(from * 10) / 10}`);
      }
    return { off, there: Object.entries(kinds).filter(([, els]) => els.length).map(([kind]) => kind).join(' ') };
  });
/** How far the middle of the subject's first line is under the middle of the buttons over our list, px: but for what a second line of the email's buttons makes their bar higher by. */
const second = () =>
  page.evaluate(() => {
    const mid = (r) => r.top + r.height / 2;
    const button = [...document.querySelectorAll('#tidings-list .T-I')].find((el) => el.getClientRects().length);
    const h2 = document.querySelector('div.nH.bkK div[role="main"] h2.hP');
    const top = h2.getBoundingClientRect().top;
    const more = document.querySelector('div.nH.bkK div.aeH').getBoundingClientRect().height - 60;
    return Math.round((top + parseFloat(getComputedStyle(h2).lineHeight) / 2 - more - mid(button.getBoundingClientRect())) * 10) / 10;
  });
const panelIs = () => page.evaluate(() => document.documentElement.getAttribute('data-tidings-panel'));
const HEAD = 'arrow dot name bundle';

for (const width of [1800, 1000]) {
  await page.setViewportSize({ width, height: 800 });
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  b.serve(await fakeGmail({ split: true, quirks: { bySelf: 0 }, labels: ['Work'], mails: [3, 2, 1].map((n) => mail(n, { unread: false, labels: n > 1 ? ['Work'] : [] })) }));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await begun(page);
  check(`${width}: the whole inbox`, (await row()).off, []);
  for (const [key, name] of [['home', 'Home'], ['nolabel', 'No label'], ['label:Work', 'Work']]) {
    await clickBundle(page, key);
    await until(page, (name) => document.querySelector('#tidings-list > .tidings-head').shadowRoot.querySelector('h1')?.textContent === name, name);
    check(`${width}: ${name}, no email up`, await row(), { off: [], there: key === 'label:Work' ? HEAD : 'arrow dot name' });
  }
  await page.keyboard.press('Enter');
  await until(page, (id) => window.gmail.opened === id, idOf(3));
  await stageIs(page, 'read-split');
  await until(page, () => !document.querySelector('div.nH.bkK div.AO').getAnimations().length);
  check(`${width}: beside an email`, await row(), { off: [], there: `${HEAD} email right` });
  check(`${width}: the subject is level with the buttons over our list`, await second(), 0);
  const was = await panelIs();
  await page.keyboard.press('\\');
  await page.waitForTimeout(600);
  check(`${width}: with the panel turned the other way`, await row(), { off: [], there: `${HEAD} email right` });
  check(`${width}: which was folded, and is open`, [was, await panelIs()], ['rail', 'wide']);
}
report(b.errs);
await b.close();

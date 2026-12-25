// Where the parts of the new structure meet: one key right behind another that is somebody else's work. In a real
// browser with the extension loaded and the tab switched to it, Gmail's page being the stand-in of the unit tests in a
// real tab (e2e/lib/v2.mjs). In both of Gmail's layouts, the scenes one after the other in the same tab:
// - l on a row, a label picked, and e right behind: that very mail has the label and is archived;
// - s on an email that is up, and Esc right behind: the star is on our row at once, and stays; then off again, the same
//   way. With Gmail's own keys on, and with them off;
// - z when Gmail's Undo is long gone, for mail that stands on no page of Gmail's any more, and the next email opened
//   while Gmail is away for it: the mail is back, and the email comes up;
// - on Home: a label put on mail that is not in the inbox, and that very email opened at once, and once more as soon as
//   Gmail has it up behind our list for the label: it comes up with the label on it, and stays.
// For each of them every picture the browser painted is read for what is in sight (e2e/lib/insight.mjs): our rows or
// the email, never Gmail's own list, its label menu or an empty reader. And in the end Gmail's mailbox, the rows of its
// own list and ours say the same of every conversation.
// node e2e/v2-mix.mjs <extension dir>
import { COLORS, insight } from './lib/insight.mjs';
import { begun, check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, sight, stageIs, switchTab, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const HAVE = { 8: ['Alpha'], 6: ['Beta'], 2: ['Alpha', 'Beta'] };
// (12 and 10 are archived, and have a star: they stand on Home.)
const MAILS = [mail(12, { inbox: false, starred: true, unread: false }), mail(10, { inbox: false, starred: true, unread: false }), ...[8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(n, { unread: n % 3 === 0, labels: HAVE[n] ?? [] }))];
const eyes = await insight(page);
// The user has asked for less motion: an email then stands there as soon as it is up. (With motion the first one beside our
// list comes in from the right, 60 ms after the page has set off, and an empty reader is in the frames before it, which is
// how it is meant to be: v2-fold.mjs, v2-motion-email.mjs and v2-ordinary.mjs look at that. Here none may be seen at all.)
await page.emulateMedia({ reducedMotion: 'reduce' });

/** A tab on Gmail's page, switched to the new structure, the whole inbox in our list. Gmail's answers come as fast as on the real one. */
async function open(split) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, split }, COLORS));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await begun(page);
  await page.evaluate(() => void (window.gmail.noticeMs = [60, 400]));
}
const press = async (...keys) => {
  for (const k of keys) await page.keyboard.press(k);
};
/** The cursor goes to the row of this conversation. */
async function to(n) {
  for (let i = 0; i < 12; i++) {
    const { rows, cursor } = await sight(page);
    const by = rows.indexOf(idOf(n)) - rows.indexOf(cursor[0]);
    if (!by) return;
    await press(by > 0 ? 'j' : 'k');
  }
}
/** What Gmail changed since the last call, in words. */
let from = 0;
const did = async () => {
  const all = await page.evaluate(() => window.gmail.did.map((d) => [d.op.type, ...(d.op.type === 'label' ? [d.op.label] : []), ...('on' in d.op ? [d.op.on ? 'on' : 'off'] : []), ...d.ids.map((id) => Number(id.slice(9)) - 1000)].join(' ')));
  return all.slice(from, (from = all.length));
};
/** Gmail has made so many changes since then. */
const made = (n) => until(page, (want) => window.gmail.did.length >= want, from + n);
const emailIs = async (n, split) => {
  await until(page, (want) => document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === want, idOf(n));
  await stageIs(page, split ? 'read-split' : 'read');
};
/** Long enough for whatever may still come of the keys: Gmail on its way out for a change, or back. */
const LATER = 1600;
/** Gmail is on its inbox's own list, and nothing more comes of what was asked of it. */
async function home() {
  await until(page, () => window.gmail.onShow === 'home' && location.hash === '#inbox');
  await page.waitForTimeout(LATER);
  await until(page, () => window.gmail.onShow === 'home' && location.hash === '#inbox');
}
/** What each of our rows says otherwise than Gmail's mailbox, and what each row of Gmail's own list does: unread, starred, its labels; and which conversations are missing from the lists or too many. (`all`: our list has the whole inbox.) */
const differs = (all = true) =>
  page.evaluate((all) => {
    const says = (row) => [row.classList.contains('zE') ? 'unread' : 'read', row.querySelector('.T-KT').classList.contains('aXw') ? 'no star' : 'star', ...[...new Set([...row.querySelectorAll('.at')].map((c) => c.getAttribute('title')))].filter((l) => l !== 'Inbox').sort()].join(', ');
    const { box, order } = window.gmail;
    const inbox = order.filter((id) => box.get(id).inbox).join(' ');
    const wrong = [];
    for (const [whose, rows, whole] of [
      ['ours', [...document.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => [r.getAttribute('data-tidings-row'), says(r)]), all],
      ["Gmail's", [...document.querySelectorAll('div.nH.bkK div[role="main"] tr.zA')].map((r) => [r.querySelector('[data-thread-id]').getAttribute('data-thread-id').slice(1), says(r)]), true],
    ]) {
      if (whole && rows.map(([id]) => id).join(' ') !== inbox) wrong.push(`${whose}: the rows are ${rows.map(([id]) => id)}`);
      for (const [id, said] of rows) {
        const f = box.get(id);
        const is = [f.unread ? 'unread' : 'read', f.starred ? 'star' : 'no star', ...[...f.labels].sort()].join(', ');
        if (said !== is) wrong.push(`${whose}: ${id} says ${said}, and is ${is}`);
      }
    }
    return wrong;
  }, all);
/** One of the scenes: one that comes to nothing does not keep the others from being looked at. */
async function scene(what, run) {
  await eyes.seen();
  await did();
  try {
    await run((said, got, want) => check(`${what}: ${said}`, got, want));
  } catch (e) {
    check(what, String(e).slice(0, 300), 'it came to its end');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(3000);
  }
}
const star = (n) => page.evaluate((id) => !document.querySelector(`#tidings-list [data-tidings-row="${id}"] .T-KT`).classList.contains('aXw'), idOf(n));
const chips = (n) => page.evaluate((id) => [...new Set([...document.querySelectorAll(`#tidings-list [data-tidings-row="${id}"] .at`)].map((c) => c.getAttribute('title')))], idOf(n));

for (const split of [false, true]) {
  const how = split ? 'split' : 'alone';
  const email = split ? 'an email and our rows' : 'an email';
  await open(split);

  await scene(`${how}: a view of Gmail's own`, async (check) => {
    await page.evaluate(() => window.gmail.visit('sent'));
    await until(page, () => window.gmail.onShow === 'other');
    check('the pictures tell when something of Gmail\'s is in sight', (await eyes.seen()).at(-1), "Gmail's rows");
    await page.evaluate(() => window.gmail.visit('inbox'));
    await home();
  });

  await scene(`${how}: l, a label, and e right behind`, async (check) => {
    await to(7);
    await press('l', 'a', 'l', 'Enter', 'Escape', 'e');
    const { rows, cursor } = await sight(page);
    check('the row leaves our list at once, the cursor on the one below', [rows.includes(idOf(7)), cursor], [false, [idOf(6)]]);
    await made(2);
    await home();
    check('Gmail put the label on and archived it, that mail and no other', [await did(), await page.evaluate((id) => window.gmail.box.get(id).labels, idOf(7))], [['label Alpha on 7', 'archive 7'], ['Alpha']]);
    check('nothing but our rows was in sight', await eyes.seen(), ['our rows']);
    check('Gmail and our list say the same', await differs(), []);
  });

  for (const on of [true, false]) {
    // (Its keys on in the one layout, off in the other.)
    await page.evaluate((keys) => void (window.gmail.keys = keys), split);
    await scene(`${how}: s ${on ? 'on' : 'off'} on an email that is up, and Esc right behind`, async (check) => {
      await to(5);
      await press('Enter');
      await emailIs(5, split);
      await page.waitForTimeout(500);
      await press('s', 'Escape');
      check('our row says so at once', [(await sight(page)).stage, await star(5)], ['list', on]);
      await made(1);
      await home();
      check('Gmail made that one change', await did(), [`star ${on ? 'on' : 'off'} 5`]);
      check('the email was in sight, and then our rows', await eyes.seen(), ['our rows', email, 'our rows']);
      check('Gmail and our list say the same', await differs(), []);
    });
  }

  await scene(`${how}: z long after, and the next email opened while Gmail is away for it`, async (check) => {
    await to(8);
    await press('e');
    await until(page, () => document.querySelector('.b8.UC.bAp .bAq')?.textContent === 'Conversation archived.');
    await page.click('.b8.UC.bAp .bBe');
    await until(page, () => !document.querySelector('.b8.UC.bAp'));
    await page.waitForTimeout(800);
    await press('z');
    await until(page, () => location.hash.startsWith('#all/'));
    await press('j', 'Enter');
    await emailIs(6, split);
    await page.waitForTimeout(LATER);
    check('the email comes up and stays, and nothing else was in sight before it', [await eyes.seen(), (await sight(page)).email], [['our rows', email], idOf(6)]);
    // (Gmail marks it as read while it is up, now and then only after a few seconds. Left before that it stays unread, and our list hears of it when the inbox is read next.)
    await until(page, (id) => !window.gmail.box.get(id).unread, idOf(6));
    await press('Escape');
    check('closed again, our list is there at once, with both', [(await sight(page)).stage, (await sight(page)).rows.slice(0, 2)], ['list', [idOf(8), idOf(6)]]);
    await made(2);
    await home();
    check('Gmail has it back in the inbox', await did(), ['archive 8', 'inbox 8']);
    check('from then on nothing but our rows was in sight', await eyes.seen(), [email, 'our rows']);
    check('Gmail and our list say the same', await differs(), []);
  });

  // (12 right behind the keys of the picker. 10 once Gmail has it up behind our list, to put the label on it there.)
  for (const [n, when] of [[12, 'at once'], [10, 'while Gmail is at it for the label']]) {
    await scene(`${how}: on Home, a label on mail that is not in the inbox, and that email opened ${when}`, async (check) => {
      await clickBundle(page, 'home');
      await to(n);
      await eyes.seen();
      await press('l', 'a', 'l', 'Enter', 'Escape');
      if (n === 10) await until(page, () => location.hash.startsWith('#all/'));
      await press('Enter');
      check('the row has the label at once', await chips(n), ['Alpha']);
      await emailIs(n, split);
      await page.waitForTimeout(LATER);
      check('the email comes up and stays, with the label on it, and nothing else was in sight before it', [await eyes.seen(), (await sight(page)).email, await page.evaluate(() => !!document.querySelector('div[role="main"] h2.hP + div')?.textContent.includes('Alpha'))], [['our rows', email], idOf(n), true]);
      check('Gmail made that one change', await did(), [`label Alpha on ${n}`]);
      await press('Escape');
      check('closed again, Home is there at once, the cursor on that row', [(await sight(page)).stage, (await sight(page)).cursor, await chips(n)], ['list', [idOf(n)], ['Alpha']]);
      await home();
      check('and stays', [await eyes.seen(), await did()], [[email, 'our rows'], []]);
      check('Gmail and our list say the same', await differs(false), []);
    });
  }
}

await eyes.stop();
report(b.errs);
await b.close();

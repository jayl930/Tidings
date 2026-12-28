// Gmail at an email or a list that nobody asked for, in the new structure (lib/engine/strays.ts), in a real browser with
// the extension loaded: real keys, the tab's own address, the frames that were painted. Gmail's page is the stand-in of the
// unit tests in a real tab (e2e/lib/v2.mjs). (e2e/v2-away.mjs has the same for a star, and for one email alone.)
// - e, e on two mails of the second page and Enter on the one below, while Gmail is on its way to one of the two (live round
//   23), with Gmail going to its list of all mail by itself twice, some 1 and 3s after the Enter: no painted
//   frame shows anything but our list, that email, or a picture of it. It stays, and the two are archived and unread;
// - Gmail goes there with nothing asked of it: our list, or the email beside it, stands still in every frame;
// - a click of the user's on Gmail's own menu, and the browser's Back, lead where they lead;
// - Gmail insists on its list: it is on show, and Escape leads to ours. So does a while with nothing touched.
// - j every half second, onto mail that takes 0.7s, with each email Gmail was sent on from up late all the same: what
//   stands beside our list is the one the cursor is on or the picture of the last one there. The one they come to rest on
//   stays theirs, with no picture over it, and what they passed by is unread, in Gmail once they have closed it.
import { begun, check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, resting, stageIs, switchTab, toInbox, until } from './lib/v2.mjs';
import { eyes } from './lib/eyes.mjs';

const b = await launch(process.argv[2]);
const MAILS = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(n));
const late = await b.ctx.newPage();
await late.addInitScript(eyes);

// ---- e, e, Enter, and Gmail goes to a list by itself ----
for (const [seed, gap, enter] of [[4, 246, 340], [5, 332, 130]]) {
  b.serve('<!doctype html><title>Gmail</title>');
  await late.goto(ELSEWHERE);
  await switchTab(late, '1');
  b.serve(await fakeGmail({ mails: MAILS, split: true, page: 4, seed, quirks: { bySelf: 0, comesLate: 1 } }));
  await late.goto(GMAIL + '#inbox');
  await toInbox(late);
  await begun(late);
  for (let n = 0; n < 4; n++) {
    await late.keyboard.press('j');
    await late.waitForTimeout(200);
  }
  await resting(late);
  await late.evaluate(() => {
    window.__shown = [];
    window.__lists = [];
    window.addEventListener('hashchange', (e) => /#(all|sent)$/.test(e.newURL) && window.__lists.push(new URL(e.newURL).hash));
    const add = (what) => window.__shown.at(-1) !== what && window.__shown.push(what);
    const look = () => {
      const stage = document.documentElement.getAttribute('data-tidings-stage');
      const up = document.querySelector('div.nH.bkK div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id');
      add(stage === 'read-split' ? (document.getElementById('tidings-email-still') ? 'picture' : up ? String(Number(up.slice(9)) - 1000) : 'nothing') : stage);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await late.keyboard.press('e');
  await late.waitForTimeout(gap);
  await late.keyboard.press('e');
  await late.waitForTimeout(enter);
  await late.keyboard.press('Enter');
  // (In the middle of what it is told behind the email, and once more a while later: up to some 3s is what was seen live.)
  for (const after of [900, 1700]) {
    await late.waitForTimeout(after);
    await late.evaluate(() => window.gmail.tab.go('all', true, false));
  }
  const out = (ids) => ids.every((id) => !window.gmail.box.get(id).inbox && window.gmail.box.get(id).unread) && location.hash.startsWith('#inbox/') && !document.getElementById('tidings-email-still');
  await until(late, out, [idOf(4), idOf(3)], 20_000).catch(() => {});
  await late.waitForTimeout(1000);
  const is = await late.evaluate(() => ({ shown: [...new Set(window.__shown)], lists: window.__lists.length, faults: window.__eyes.log.faults.map((f) => f.what), now: window.__eyes.now() }));
  const said = `e, e, Enter on the second page, the keys ${gap} and ${enter}ms apart`;
  check(`${said}: our list, and then that email or its picture, in every painted frame`, [is.shown.filter((x) => !['list', 'picture', '2'].includes(x)), is.faults], [[], []]);
  check(`${said}: Gmail went to a list by itself (${is.lists} times), and is at that email`, [is.lists > 0, is.now.stage, is.now.email], [true, 'read-split', idOf(2)]);
  const ended = await late.evaluate((ids) => [ids.map((id) => [window.gmail.box.get(id).inbox, window.gmail.box.get(id).unread]), location.hash.replace(/\/.*/, ''), !!document.getElementById('tidings-email-still')], [idOf(4), idOf(3)]);
  check(`${said}: the two are archived, and unread`, ended, [[[false, true], [false, true]], '#inbox', false]);
}

// ---- with nothing asked of it ----
b.serve('<!doctype html><title>Gmail</title>');
await late.goto(ELSEWHERE);
await switchTab(late, '1');
b.serve(await fakeGmail({ mails: MAILS, split: true, quirks: { bySelf: 0 } }));
await late.goto(GMAIL + '#inbox');
await toInbox(late);
await begun(late);
await late.keyboard.press('j');
/** Gmail goes there with nobody asking, some 6s after the click that this began with. What is on show in every frame from then on. */
const wanders = async (times = 1) => {
  await late.evaluate(() => {
    window.__shown = [];
    const look = () => {
      const what = `${document.documentElement.getAttribute('data-tidings-stage')} ${document.querySelector('div.nH.bkK div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') ?? 'no email'}`;
      if (window.__shown.at(-1) !== what) window.__shown.push(what);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  for (let n = 0; n < times; n++) {
    await late.evaluate(() => window.gmail.tab.go('all', true, false));
    await late.waitForTimeout(70);
  }
  await late.waitForTimeout(times > 1 ? 400 : 1200);
  return late.evaluate(() => [window.__shown.splice(0), location.hash.slice(1, 6)]);
};
const stage = () => late.evaluate(() => [document.documentElement.getAttribute('data-tidings-stage'), location.hash]);
await late.waitForTimeout(6000);
check('Gmail goes to its list of all mail by itself, with our list on show: that stands in every frame', await wanders(), [['list no email'], 'inbox']);
await late.keyboard.press('Enter');
await stageIs(late, 'read-split');
await late.waitForTimeout(1500);
check('and with an email up beside it: so does that', await wanders(), [[`read-split ${idOf(7)}`], 'inbox']);
await late.click('.aeN a[href$="#sent"]');
await stageIs(late, 'native').catch(() => {});
check("a click on Gmail's own menu leads there", await stage(), ['native', '#sent']);
await late.goBack();
await stageIs(late, 'read-split').catch(() => {});
// (Gmail had added a step for its list, which is the email's again now: there are two.)
for (let n = 0; n < 2; n++) await late.goBack();
await stageIs(late, 'list').catch(() => {});
check("the browser's Back leads to the email, and from there to our list", await stage(), ['list', '#inbox']);
await late.waitForTimeout(5500);
await wanders(5);
check('Gmail insists on its list: it stays there for now', await stage(), ['native', '#all']);
await late.keyboard.press('Escape');
await stageIs(late, 'list').catch(() => {});
check('Escape leads to our list', await stage(), ['list', '#inbox']);
await late.waitForTimeout(500);
await wanders(5);
const stood = await stage();
await late.waitForTimeout(5500);
check('and so does a while with nothing touched', [stood, await stage()], [['native', '#all'], ['list', '#inbox']]);

// ---- j, j, j onto mail that takes longer than they wait ----
b.serve('<!doctype html><title>Gmail</title>');
await late.goto(ELSEWHERE);
await switchTab(late, '1');
b.serve(await fakeGmail({ mails: MAILS, split: true, quirks: { bySelf: 0, comesLate: 1 } }));
await late.goto(GMAIL + '#inbox');
await toInbox(late);
await begun(late);
await late.evaluate(() => {
  window.gmail.newAfter = [700, 700];
  window.__late = [];
  window.__over = [];
  let last = null;
  const look = () => {
    const cursor = document.querySelector('#tidings-list [data-tidings-row].btb')?.getAttribute('data-tidings-row');
    const picture = document.getElementById('tidings-email-still');
    const up = document.querySelector('div.nH.bkK div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') ?? null;
    if (/^read/.test(document.documentElement.getAttribute('data-tidings-stage'))) {
      if (!picture && up !== cursor) window.__late.push(`${up} beside the cursor on ${cursor}`);
      if (picture && last && picture.querySelector('h2.hP')?.textContent !== last) window.__late.push(`a picture of ${picture.querySelector('h2.hP')?.textContent}, and the last one there was ${last}`);
      if (!picture && up) last = document.querySelector('div.nH.bkK div[role="main"] h2.hP').textContent;
    }
    window.__over.push(!!picture);
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});
await late.keyboard.press('Enter');
await until(late, (id) => document.querySelector('div.nH.bkK div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === id, idOf(8));
await late.waitForTimeout(600);
for (let n = 0; n < 5; n++) {
  await late.keyboard.press('j');
  await late.waitForTimeout(500);
}
await until(late, (id) => document.querySelector('div.nH.bkK div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === id && !document.getElementById('tidings-email-still'), idOf(3));
await late.evaluate(() => window.__over.splice(0));
await late.waitForTimeout(5000);
const passed = [7, 6, 5, 4];
const unread = () => late.evaluate((ids) => [ids.every((id) => window.gmail.box.get(id).unread), ids.every((id) => document.querySelector(`#tidings-list [data-tidings-row="${id}"]`).classList.contains('zE'))], passed.map(idOf));
const rested = await unread();
check('j every half second, onto mail that takes longer: beside our list is the email the cursor is on, or a picture of the last one there', await late.evaluate(() => [...new Set(window.__late)]), []);
check('the email they come to rest on is not taken from them: no picture over it for five seconds', await late.evaluate(() => [window.__over.some(Boolean), window.__eyes.now().stage, window.__eyes.now().email]), [false, 'read-split', idOf(3)]);
await late.keyboard.press('Escape');
await until(late, (ids) => ids.every((id) => window.gmail.box.get(id).unread), passed.map(idOf), 10_000).catch(() => {});
check(`what they passed by shows as unread all along (Gmail had some of it up, and as read: ${!rested[0]}), and is unread in Gmail once the email is closed`, [rested, await unread()], [[false, true], [true, true]]);

report(b.errs);
await b.close();

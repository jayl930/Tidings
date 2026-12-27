// The first seconds of a tab in the new structure that does not start on Home, frame by frame, held against the structure
// in use on the same stand-in (e2e/lib/v2.mjs, e2e/lib/first.mjs; Home is in e2e/v2-first-frame.mjs).
// - A tab opened on an email: the panel from the first frame that has Gmail's row, Gmail's card with nothing in it, then
//   the email. In the split layout everything stands from that frame on as it does beside an email: the rail, our list's
//   card, the empty pane; then a still picture of the email, from the moment Gmail has it up, in the very place the email
//   has; then our rows and the email itself, in the same frame. Gmail's list, which is fetched meanwhile
//   (lib/engine/arrival.ts), is in no frame.
// - Bundles off: Gmail as it is without us, in every frame.
import { b, known, load, PLAIN, print, short, sideBySide, since, there, times, uniq } from './lib/first.mjs';
import { check, ELSEWHERE, report, switchTab, until } from './lib/v2.mjs';

await b.keep('prefs', PLAIN);

// ---- a tab opened on an email ----
// (Its text comes a moment after its head, what stands above that a moment later still, and its label chips long after that, as on real Gmail.)
const LATE = { textAfter: 100, headAfter: 90, chipsAfter: 900 };
for (const [name, o] of [['An email', LATE], ['An email in the split layout', { ...LATE, split: true }], ['An email in the split layout, there at once', { split: true }]]) {
  for (const mode of ['0', '1']) {
    const page = await known(mode, o);
    // (Gmail has the email up before it is in sight: its list is fetched first.)
    const up = (p) => until(p, () => !!document.querySelector('div[role="main"] h2.hP')?.checkVisibility({ visibilityProperty: true }) && document.documentElement.getAttribute('data-tidings-stage') !== 'boot', null, 30_000).then(() => until(p, () => !!document.querySelector('div[role="main"] .hN'), null, 30_000)).then(() => p.waitForTimeout(500));
    const frames = await load(page, o, up, { hash: '#inbox/' + short(20) });
    times[`${name} ${mode}`] = { panel: since(frames, (f) => f.panel), title: since(frames, (f) => f.title), names: since(frames, (f) => (/ /.test(f.names) ? 1 : null)), email: since(frames, (f) => (f.theirs === 'email' ? 1 : null)) };
    print(`${name} ${mode}`, frames);
    if (mode === '1') {
      const [first] = frames;
      check(`${name}: the panel is there in the first frame that has Gmail's row, ${o.split ? 'with our header' : 'and no header of ours'}, and no card of Home`, [!!first.panel, first.header?.split(' ')[0] ?? null, first.cards.length], [true, o.split ? 'Inbox' : null, 0]);
      check(`${name}: the email comes up`, frames.at(-1).theirs, 'email');
      check(`${name}: no frame shows Gmail's own list`, frames.filter((f) => f.theirs === 'list').length, 0);
      check(`${name}: the panel has one width from the first frame to the last`, uniq(frames, (f) => f.panel?.[2] ?? null), [o.split ? 64 : 264]);
      const withEmail = frames.filter((f) => f.theirs === 'email');
      check(`${name}: the email stands where it stays from its first frame on`, uniq(withEmail, (f) => f.subject).length, 1);
      // (In Gmail's own tab it goes down by 88px, and beside a list by 62px more.)
      check(`${name}: and so does its text`, uniq(withEmail, (f) => f.text).length, 1);
      check(`${name}: and its card`, uniq(withEmail, (f) => f.card).length, 1);
      // (Its picture first, while Gmail is at its list: lib/engine/firstEmail.ts.)
      check(`${name}: it is there from the moment Gmail has it up, and does not go again`, [withEmail[0].picture, frames.slice(frames.indexOf(withEmail[0])).filter((f) => f.theirs !== 'email').length, frames.at(-1).picture], [true, 0, false]);
      const rows = frames.filter((f) => f.row);
      check(`${name}: ${o.split ? 'our rows stand where they stay' : 'no row of ours is seen'}`, [rows.length > 0, uniq(rows, (f) => f.row).length], o.split ? [true, 1] : [false, 0]);
      // (Our rows wait 300 ms for the email at most: EMAIL_MS in lib/screen/stage.ts. The stand-in has it back in 130 to 200.)
      // (Where its text is late the picture stands over it until that is in its place too: lib/engine/giveWay.ts.)
      if (o.split) {
        const early = withEmail.find((f) => !f.picture).t - rows[0].t;
        check(`${name}: our rows come in the same frame as the email itself${o.headAfter ? ', or its picture gives way to it as soon as its text is in its place' : ''}`, [early >= 0 && early <= (o.headAfter ? o.textAfter + o.headAfter + 50 : 0) ? 0 : early, frames.filter((f) => f.stage === 'list-split').length], [0, 0]);
      }
      const state = await page.evaluate(() => [document.documentElement.getAttribute('data-tidings-stage'), document.querySelectorAll('#tidings-list tr.btb').length, location.hash.startsWith('#inbox/')]);
      check(`${name}: it is the one being read`, state, [o.split ? 'read-split' : 'read', o.split ? 1 : state[1], true]);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(600);
      check(`${name}: Escape closes it, and our list is there`, await page.evaluate(() => [document.documentElement.getAttribute('data-tidings-stage'), !!document.querySelector('#tidings-list tr.btb')?.getBoundingClientRect().height]), ['list', true]);
    }
    await page.close();
  }
}

// ---- bundles off: Gmail as it is without us ----
{
  const page = await known('1');
  await page.click('#tidings-onoff');
  await page.waitForTimeout(500);
  const ours = (f) => [f.stage, f.panel, f.header, f.cards.length, f.column, f.hint];
  const frames = await load(page, {}, (p) => p.waitForTimeout(3_000));
  const plain = await (async () => {
    await page.goto(ELSEWHERE);
    await switchTab(page, 'none');
    return load(page, {}, (p) => p.waitForTimeout(3_000));
  })();
  check("bundles off: every frame is as in a tab without us", uniq(frames, ours), uniq(plain, ours));
  check('bundles off: and nothing of ours is in any', uniq(frames, (f) => [f.stage, f.panel, f.header, f.cards.length]), [[null, null, null, 0]]);
  await switchTab(page, '1');
  await load(page, {}, (p) => p.waitForTimeout(1_000));
  await page.click('#tidings-onoff');
  await there(page, '1');
  await page.close();
}

report(b.errs);
sideBySide();
await b.close();

// A user in a hurry, in a real browser (the new structure, on Gmail's page as it was seen live: e2e/lib/v2.mjs). Random
// use of the whole stack (lib/fakepage/random.test.ts) runs in a page without layout: it cannot see a blank frame, two
// lists, a cursor out of sight, a list that moves by itself. Here a dice picks what the user does, the way people do it:
// runs of j and k, some held down, an email opened and closed, or gone through with the keys, e and z right behind it,
// ticks, stars, labels, Gmail's own menus, the panel and a bundle cleared there, a click, mail that comes in. By the
// clock of someone quick: 40 to 400 ms from key to key.
// - Every frame is looked at by e2e/lib/eyes.mjs: what is on show, and whether it is whole.
// - Every so many keys the user waits. Then our list is Gmail's mailbox, and nothing has changed in it that no key asked for.
// - In the end z until nothing is left: every conversation is as it was, but for what was read.
// The same dice gives the same keys, but not the same moments: what a run shows depends on the machine too.
// node e2e/v2-hammer.mjs <extension dir>, a short run of one seed. More of it:
//   HAMMER="<seed>,<keys>[,split][,paged][,nomenus][,slow][,late][,away][,widths][,resplit]" node e2e/v2-hammer.mjs ...
//   (one run by itself; several, with a space between)
//   nomenus: Gmail's own menus are left out, v and b. The other keys come as they do with them.
//   slow: Gmail takes three times as long for everything. late: an email it was sent on from comes up all the same, half
//   the time (lib/engine/strays.ts). away: another tab is in front for a while, now and then.
//   widths: the window is made narrower and wider. resplit: the split layout is turned on and off, as in Gmail's own menu.
//   trips: most of it is mail archived and brought back with an email up, and the next key right behind it or in the
//   middle of what Gmail is sent to do then (e2e/lib/trips.mjs), with the times real Gmail takes. The mailbox has to be
//   exactly what the keys said. reload: F5 is among those keys.
//   HAMMER_SAY=1 also says every step.
import { barLook } from './lib/bar.mjs';
import { eyes } from './lib/eyes.mjs';
import { asReal } from './lib/pane.mjs';
import { BEAR, round, Said, tripEyes } from './lib/trips.mjs';
import { check, ELSEWHERE, fakeGmail, GMAIL, launch, mail, report, switchTab, toInbox, until } from './lib/v2.mjs';

const RUNS = (process.env.HAMMER ?? '3,140,split,paged').split(' ').map((one) => {
  const [seed, keys, ...how] = one.split(',');
  return { seed: Number(seed), keys: Number(keys), split: how.includes('split'), paged: how.includes('paged'), menus: !how.includes('nomenus'), also: ['slow', 'late', 'away', 'widths', 'resplit', 'trips', 'reload'].filter((w) => how.includes(w)) };
});
const SAY = !!process.env.HAMMER_SAY;
/** So many keys from one look at the whole to the next. */
const ROUND = 100;

/** The same numbers from the same seed (mulberry32). */
function dice(seed) {
  let a = seed * 2654435761;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LABELS = ['Work', 'Alpha', 'News', 'Receipts'];
/** An inbox as people have it: labels, stars, some of it unread, some of it important. */
const mailsOf = (count) =>
  Array.from({ length: count }, (_, i) => {
    const n = count - i;
    return mail(n, { unread: n % 3 === 0, starred: n % 11 === 0, important: n % 7 === 0, labels: n % 5 < 4 ? [LABELS[n % 5]] : [], subject: n % 4 ? `Subject ${n}` : `Subject ${n}, with enough words behind it that it takes more room than there is in a narrow list` });
  });

/** Each for a frame or some: what is broken on purpose, and what the eyes are to call it. `L` is our list, `T` what scrolls in it, `later(fn)`: two frames on, `soon(fn)`: 100 ms on. */
const BROKEN = [
  ['no list and no email', "L.style.visibility = 'hidden'; later(() => (L.style.visibility = ''))"],
  ["Gmail's own list", "const d = document.documentElement; const w = d.getAttribute('data-tidings-stage'); d.removeAttribute('data-tidings-stage'); L.style.display = 'none'; later(() => (d.setAttribute('data-tidings-stage', w), (L.style.display = '')))"],
  ['our list with a hole in it', "const g = document.createElement('div'); g.style.cssText = 'height: 500px; flex: none'; L.querySelectorAll('[data-tidings-row]')[2].after(g); soon(() => g.remove())"],
  ['a row in sight that is not drawn', "const r = L.querySelectorAll('[data-tidings-row]')[4]; r.style.visibility = 'collapse'; soon(() => (r.style.visibility = ''))"],
  ['no cursor in our list', "const c = L.querySelector('.btb'); c.classList.remove('btb'); soon(() => c.classList.add('btb'))"],
  ['the cursor out of sight', "T.scrollTop = 900; soon(() => (T.scrollTop = 0))"],
  ['our list scrolls by itself', "T.scrollTop = 60; soon(() => (T.scrollTop = 0))"],
  ['our rows jump by themselves', "T.style.marginTop = '36px'; soon(() => (T.style.marginTop = ''))"],
  ['the panel jumps in width', "const p = document.getElementById('tidings-panel'); p.style.cssText = 'flex: 0 0 120px !important; width: 120px !important; min-width: 0 !important; overflow: hidden !important; transition: none !important'; soon(() => (p.style.cssText = ''))"],
  ['a menu at a place that is not its own', "const m = document.createElement('div'); m.className = 'J-M'; m.style.cssText = 'position: fixed; left: 4px; top: 4px; width: 200px; height: 60px'; document.body.append(m); soon(() => m.remove())"],
];

/** The same for what e2e/lib/trips.mjs looks at, with an email up. `T` is its text. */
const BROKEN_READING = [
  ['our list in another order', "const r = L.querySelectorAll('[data-tidings-row]'); r[2].after(r[1]); soon(() => r[0].after(r[1]))"],
  // (Told so for one frame. Put on the page itself, our code takes it off again before a frame shows it.)
  ['an email nobody asked for', "const E = window.__eyes; const each = E.each; E.each = (t, f) => { E.each = each; each(t, { ...f, email: 'thread-f:9' }); }"],
  ['an empty place where the email was', "T.style.opacity = '0'; setTimeout(() => (T.style.opacity = ''), 700)"],
];

const b = await launch(process.argv[2]);

async function run({ seed, keys, split, paged, menus, also }) {
  const name = `seed ${seed}${split ? ', split' : ''}${paged ? ', four pages' : ''}${also.map((w) => ', ' + w).join('')}`;
  const roll = dice(seed);
  const some = (xs) => xs[Math.floor(roll() * xs.length)];
  const between = (from, to) => from + Math.floor(roll() * (to - from + 1));
  const page = await b.ctx.newPage();
  const loud = [];
  page.on('console', (m) => void (m.type() === 'error' && !/ERR_|Failed to load resource/.test(m.text()) && loud.push(m.text())));
  await page.addInitScript(eyes);
  const trips = also.includes('trips');
  const times = also.includes('slow') ? 3 : 1;
  if (trips) await page.addInitScript(tripEyes, Object.fromEntries(Object.entries(BEAR).map(([k, ms]) => [k, ms * times])));
  const MAILS = mailsOf(paged ? 95 : 42);
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  const gmail = (mails) => fakeGmail({ mails, quirks: { bySelf: 0, comesLate: also.includes('late') ? 0.5 : 0, wanders: also.includes('late') ? 0.3 : 0 }, split, page: paged ? 25 : 0, seed, labels: LABELS, replies: trips }, barLook());
  /** The list is there, and Gmail takes its times from here on. */
  const comes = async () => {
    await until(page, () => document.querySelectorAll('#tidings-list [data-tidings-row]').length > 0, null, 30_000);
    await page.evaluate(() => void Object.assign(window.gmail, { noticeMs: [60, 400], moves: true }));
    if (trips) await asReal(page, { noticeMs: [60, 400] });
    if (times > 1) await page.evaluate((n) => window.gmail.slower(n), times);
  };
  b.serve(await gmail(MAILS));
  await page.goto(GMAIL + '#inbox');
  await comes();
  const other = also.includes('away') ? await b.ctx.newPage() : null;
  if (other) await page.bringToFront();
  await page.waitForTimeout(1500);

  const say = (what) => SAY && console.log(`     ${sent}: ${what}`);
  let sent = 0;
  let coming = 1000;
  const wait = (ms) => page.waitForTimeout(ms);
  const gap = () => between(40, roll() < 0.6 ? 120 : 400);
  const press = async (key, ms = gap()) => {
    sent++;
    await page.keyboard.press(key);
    if (ms) await wait(ms);
  };
  /** Held down: once down, and then as often as a keyboard does it. */
  const hold = async (key, times) => {
    for (let i = 0; i < times; i++) {
      sent++;
      await page.keyboard.down(key);
      await wait(i ? 33 : 250);
    }
    await page.keyboard.up(key);
  };
  const now = () => page.evaluate(() => window.__eyes.now());
  /** What the eyes saw in the pages before this one, and which emails were on show: with F5 they begin anew. */
  const past = [];
  const seenSoFar = () => page.evaluate(() => ({ ...window.__eyes.log, opened: window.__eyes.opened ?? [], shown: window.__eyes.shown ?? {} }));
  /** F5: Gmail comes again, with the mail as it is by now, and the user goes on as soon as there is something to see. */
  const reload = async () => {
    await listen();
    past.push(await seenSoFar());
    const mails = await page.evaluate(() => window.gmail.order.map((id) => { const f = window.gmail.box.get(id); return { ...f, labels: [...f.labels] }; }));
    b.serve(await gmail(mails), { same: true });
    await page.reload();
    read = 0;
    said.anew();
    await comes();
  };
  const clicks = async (selector) => {
    const all = await page.locator(selector).all();
    const boxes = [];
    for (const one of all.slice(0, 60)) {
      const r = await one.boundingBox();
      if (r && r.y > 170 && r.y + r.height < 780) boxes.push(r);
    }
    if (!boxes.length) return false;
    const r = some(boxes);
    await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
    await page.mouse.move(0, 0);
    return true;
  };

  /** One of Gmail's menus is opened, and left again. */
  const opened = async (key) => {
    const ms = between(100, 900);
    if (menus) await press(key, ms);
    await press('Escape');
  };

  /** What the user does, each with how often. Where the page is not as it takes, the user does something else. */
  const USER = {
    some, between, press, wait, now, say, roll, clicks, did: [], reload: also.includes('reload') ? reload : null,
    inbox: () => toInbox(page),
    text: () => clicks('div.nH.bkK div[role="main"] h2.hP, #tidings-email-still h2.hP'),
    label: async () => {
      await press('l', between(60, 400));
      if (!(await now()).picker) return;
      for (const c of some(['work', 'al', 'ne', 'rec'])) await press(c, between(40, 160));
      await press('Enter');
    },
  };
  const DOES = trips ? [
    [10, 'mail brought back', () => round(USER)],
    [3, 'steps', async () => { const k = some(['j', 'k']); for (let i = between(1, 5); i > 0; i--) await press(k); }],
    [1, 'e and z', async () => { await press('e', between(40, 900)); await press('z'); }],
    [1, 'a pause', () => wait(between(400, 2500))],
  ] : [
    [10, 'steps', async () => { const k = some(['j', 'j', 'j', 'k', 'ArrowDown', 'ArrowUp']); for (let i = between(2, 12); i > 0; i--) await press(k); }],
    [2, 'a key held down', () => hold(some(['j', 'k', 'ArrowDown']), between(6, 28))],
    [1, 'a burst', async () => { const k = some(['j', 'k']); for (let i = 0; i < 30; i++) await press(k, 40); }],
    [8, 'an email', async () => {
      await press(some(['Enter', 'o', 'ArrowRight']), some([0, 60, 200, 700, 1500]));
      for (let i = between(0, 4); i > 0; i--) await press(some(['j', 'j', 'k', ' ', ' ', 'ArrowDown', 's']), between(60, 900));
      if (roll() < 0.35) await press(some(['e', 'e', '[', ']']), between(40, 500));
      if (roll() < 0.8) await press(some(['Escape', 'u', 'ArrowLeft']));
    }],
    [6, 'e', async () => { for (let i = some([1, 1, 1, 2, 3, 5]); i > 0; i--) await press('e'); }],
    [4, 'e and z', async () => { await press('e', between(40, 900)); await press('z'); }],
    [4, 'z', async () => { for (let i = some([1, 1, 2, 3]); i > 0; i--) await press('z'); }],
    [4, 'ticks', async () => {
      for (let i = between(1, 4); i > 0; i--) { await press('x', between(40, 160)); await press('j', between(40, 160)); }
      const next = roll();
      if (next < 0.35) await press('e');
      else if (next < 0.5) await press('s');
      else if (next < 0.65) await opened('v');
      else if (next < 0.8) await opened('b');
      else { await press('*', 80); await press('n'); }
    }],
    [3, 's', async () => { for (let i = some([1, 1, 2]); i > 0; i--) await press('s'); }],
    [4, 'a label', async () => {
      await press('l', between(60, 400));
      if (!(await now()).picker) return;
      for (const c of some(['work', 'al', 'ne', 'rec'])) await press(c, between(40, 160));
      await press('Enter');
      await press('Escape');
    }],
    [1, 'b', () => opened('b')],
    [2, 'g i', async () => { await press('g', between(40, 300)); await press('i'); }],
    [7, 'the panel', async () => {
      if ((await now()).email) await press('Escape');
      await press('ArrowLeft');
      for (let i = between(1, 5); i > 0; i--) await press(some(['j', 'ArrowDown', 'ArrowDown', 'k', 'ArrowUp']));
      const next = roll();
      if (next < 0.3 && (await now()).panel) { await press('e', between(40, 900)); if (roll() < 0.7) await press('z'); }
      else if (next < 0.4) await press('r');
      else if (next < 0.45) { await press('p'); await press('v', between(200, 1200)); await press('v'); }
      if (roll() < 0.8) await press(some(['ArrowRight', 'Enter', 'Escape']));
    }],
    [1, 'the panel folds', async () => { await press('\\', between(60, 500)); await press('\\'); }],
    [2, 'a click on a row', async () => { if (await clicks('#tidings-list [data-tidings-row] td.a4W')) { await wait(between(200, 1200)); if (roll() < 0.7) await press('Escape'); } }],
    [2, 'a click on a bundle', async () => { await clicks('#tidings-panel [data-key]'); await wait(gap()); }],
    [2, 'mail comes in', async () => { const n = ++coming; await page.evaluate((m) => (window.gmail.arrive(m), window.gmail.catchUp()), mail(n, { labels: n % 2 ? ['Work'] : [] })); }],
    [4, 'a pause', () => wait(between(400, 2500))],
    ...(other ? [[3, 'another tab in front', async () => { await other.bringToFront(); await wait(between(200, 6000)); await page.bringToFront(); await wait(gap()); }]] : []),
    ...(also.includes('widths') ? [[3, 'the window has another width', async () => { await page.setViewportSize({ width: some([900, 1040, 1280, 1280, 1600]), height: 800 }); await wait(gap()); }]] : []),
    ...(also.includes('resplit') ? [[2, 'the split layout, on or off', async () => { if ((await now()).email) await press('Escape', 700); await page.evaluate(() => window.gmail.turnSplit()); await wait(gap()); }]] : []),
  ];
  const all = DOES.reduce((sum, [n]) => sum + n, 0);

  // ---- what the keys asked for ----
  const said = new Said(Object.fromEntries(MAILS.map((f) => [f.id, f])));
  /** The emails Enter or a click asked for: Gmail may have had one up and marked it before anybody saw it. */
  const wanted = new Set();
  let read = 0;
  const asked = new Map();
  const ask = (ids, kind) => ids.forEach((id) => id && asked.set(id, (asked.get(id) ?? new Set()).add(kind)));
  /** Goes through the keys pressed since the last time: which mail each was about. */
  const listen = async () => {
    const log = await page.evaluate((from) => window.__eyes.log.keys.slice(from), read);
    read += log.length;
    // (Pressed on a bundle in the panel, e is about all of it, also about what our list had not read yet: lib/core/clearing.ts.)
    const box = await mailbox();
    const all = (lit) => Object.keys(box).filter((id) => (lit === 'nolabel' ? !box[id].labels.length : box[id].labels.includes(lit?.replace(/^label:/, ''))));
    for (const k of log) {
      const { key, was } = k;
      said.key(k);
      if (key === 'Enter' && !was.picker) wanted.add(was.cursor);
      const about = was.picked.length ? was.picked : [was.email, was.cursor];
      if (/^[ed#y[\]]$/.test(key)) ask(was.panel ? [...was.rows, ...all(was.lit)] : about, 'inbox');
      if (key === 's') ask(about, 'star');
      // (Pressed in the panel, l is about the row that is marked while its picker is open.)
      if (key === 'l' || was.picker) ask(about, 'label');
      if (/^(Enter|o|ArrowRight|[jkeu[\]]|ArrowDown|ArrowUp)$/.test(key)) ask([was.email, was.cursor], 'open');
    }
  };
  const mailbox = () => page.evaluate(() => Object.fromEntries([...window.gmail.box].map(([id, f]) => [id, { inbox: f.inbox, trash: !!f.trash, unread: f.unread, starred: f.starred, labels: [...f.labels].sort() }])));
  const first = Object.fromEntries(MAILS.map((f) => [f.id, { inbox: true, trash: false, unread: f.unread, starred: f.starred, labels: [...f.labels].sort() }]));

  /** Nothing is under way any more: no email, no menu, and Gmail has done all it was asked for. */
  const rest = async () => {
    for (let i = 0; i < 6; i++) {
      const is = await now();
      if (/^list/.test(is.stage) && !is.panel && !is.picker && !is.menus && is.focus === 'BODY') break;
      await page.keyboard.press('Escape');
      await wait(400);
    }
    const from = Date.now();
    let did = -1;
    for (let still = 0; still < 6 && Date.now() - from < 90_000; await wait(500)) {
      // (With Gmail slow a Refresh alone takes as long as this waits: nothing is at rest before it is over.)
      const [n, home] = await page.evaluate(() => [window.gmail.did.length, window.gmail.onShow === 'home' && location.hash === '#inbox' && !window.gmail.refreshing]);
      still = n === did && home ? still + 1 : 0;
      did = n;
      // (An email that was asked for may be up only now.)
      if ((await now()).email && Date.now() - from > 2000) await page.keyboard.press('Escape');
    }
    if (Date.now() - from >= 90_000) return `never: ${await page.evaluate(() => JSON.stringify({ onShow: window.gmail.onShow, address: location.hash, up: window.gmail.opened, did: window.gmail.did.length, last: window.gmail.did.slice(-2) }))} ${JSON.stringify({ ...(await now()), rows: 0 })}`;
    return Math.round((Date.now() - from - 3000) / 100) / 10;
  };
  /** Our list against Gmail's mailbox, and the mailbox against what was asked for. */
  const compare = async (again = false) => {
    await listen();
    const is = await now();
    const box = await mailbox();
    const wrong = [];
    /** All that our list lacks is mail that came in during the run. */
    let news = false;
    const label = is.lit?.startsWith('label:') ? is.lit.slice(6) : null;
    const due = is.title === 'Inbox' ? () => true : label ? (f) => f.labels.includes(label) : is.lit === 'nolabel' ? (f) => !f.labels.length : null;
    if (due) {
      const want = await page.evaluate(() => window.gmail.order.filter((id) => window.gmail.box.get(id).inbox));
      const ids = want.filter((id) => due(box[id]));
      const lacks = ids.filter((id) => !is.rows.includes(id));
      news = lacks.length > 0 && lacks.every((id) => !(id in first)) && ids.filter((id) => is.rows.includes(id)).join() === is.rows.join();
      if (ids.join() !== is.rows.join()) wrong.push(`our list (${is.title}) is not Gmail's: ${ids.filter((id) => !is.rows.includes(id)).length} missing, ${is.rows.filter((id) => !ids.includes(id)).length} too many (${ids.length} due)`);
    }
    const says = await page.evaluate(() => [...document.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => [r.getAttribute('data-tidings-row'), r.classList.contains('zE'), r.querySelector('.T-KT').classList.contains('aXw'), [...new Set([...r.querySelectorAll('.at')].map((c) => c.getAttribute('title')))].filter((l) => l !== 'Inbox').sort()]));
    for (const [id, unread, plain, labels] of says) {
      const f = box[id];
      if (unread !== f.unread) wrong.push(`${id} shows as ${unread ? 'unread' : 'read'}, and is not`);
      if (plain === f.starred) wrong.push(`${id} shows ${plain ? 'no star' : 'a star'}, and has it otherwise`);
      if (labels.join() !== f.labels.join()) wrong.push(`${id} shows [${labels}], and has [${f.labels}]`);
    }
    // (Gmail marks an email as read some time after it is up, or not when it was left before that: our list takes it for
    // read and hears otherwise when the inbox is read again. So it is with mail that came in while Gmail was elsewhere
    // behind our list: that may be 10s later, for the inbox is not read more often by itself. The next one that e brings
    // up is one no key was pressed on.)
    const later = (w) => (/shows as read, and is not$/.test(w) && (trips || asked.get(w.split(' ')[0])?.has('open'))) || (news && /^our list /.test(w));
    if (!again && wrong.length && wrong.every(later)) {
      await page.keyboard.press('u');
      await rest();
      return compare(true);
    }
    for (const [id, was] of Object.entries(first)) {
      const f = box[id];
      const by = asked.get(id) ?? new Set();
      if ((f.inbox !== was.inbox || f.trash !== was.trash) && !by.has('inbox')) wrong.push(`${id} left the inbox, and no key said so`);
      if (f.starred !== was.starred && !by.has('star')) wrong.push(`${id} has another star, and no key said so`);
      if (f.labels.join() !== was.labels.join() && !by.has('label')) wrong.push(`${id} has other labels, and no key said so`);
    }
    if (trips) {
      wrong.push(...said.wrong(box));
      const all = await seenSoFar();
      const opened = new Set([...wanted, ...past.flatMap((p) => p.opened), ...all.opened]);
      const marks = await page.evaluate(() => window.__eyes.marks);
      const how = (id) => marks.filter((m) => m.id === id).map((m) => `${m.unread ? 'unread' : 'read'} ${m.after} ms after key ${m.key - 1} with ${m.up} up ${m.is}`).join('; ');
      for (const f of MAILS) if (f.unread && !box[f.id].unread && !opened.has(f.id)) wrong.push(`${f.id} is read, and nobody saw it: ${how(f.id)}`);
      // An email counts as read once it was on show for 0.3s (lib/screen/unseen.ts), or where the user has done something in
      // it. (Of what is near to that nothing is asked: frames are late on a busy machine.)
      const longest = (id) => Math.max(0, ...[...past, all].map((p) => p.shown?.[id] ?? 0));
      const keysOn = (id) => [...past, all].some((p) => (p.keys ?? []).some((k) => k.was?.email === id && /^([rsl]| )$/.test(k.key)));
      for (const f of MAILS) if (f.unread && box[f.id].unread && longest(f.id) > 1000) wrong.push(`${f.id} was on show for ${Math.round(longest(f.id))} ms, and is unread: ${how(f.id)}`);
      for (const f of MAILS) if (f.unread && !box[f.id].unread && opened.has(f.id) && longest(f.id) > 0 && longest(f.id) < 150 && !keysOn(f.id)) wrong.push(`${f.id} is read, and was on show for only ${Math.round(longest(f.id))} ms: ${how(f.id)}`);
    }
    return wrong.slice(0, 8);
  };

  /** The last keys before now, each with how the page stood as it came: for whoever has to find out how it got there. */
  const trace = async (n) => {
    const all = await page.evaluate((k) => window.__eyes.log.keys.slice(-k), n);
    for (const [i, k] of all.entries()) console.log(`     key ${k.n} ${k.key === ' ' ? 'Space' : k.key}${k.again ? '+' : ''} ${i ? `${Math.round(k.at - all[i - 1].at)} ms on` : ''}: ${k.was.stage}${k.was.panel ? '/panel' : ''}${k.was.picker ? '/picker' : ''}${k.was.menus ? '/menu' : ''} ${k.was.title}, cursor ${k.was.cursor} (${k.was.rows.indexOf(k.was.cursor) + 1} of ${k.was.rows.length}), email ${k.was.email}, ${k.was.picked.length} ticked, focus ${k.was.focus}, ${k.was.gmail}`);
  };

  // ---- the run ----
  const whole = [];
  let steps = [];
  for (let round = 1; sent < keys; round++) {
    while (sent < Math.min(keys, round * ROUND)) {
      let at = roll() * all;
      const [, what, does] = DOES.find(([n]) => (at -= n) < 0);
      say(what);
      steps.push(`${sent} ${what}`);
      try {
        await does();
      } catch (e) {
        // (It came to a halt: how it got there.)
        await trace(12);
        console.log(`     on show last: ${await page.evaluate(() => window.__eyes.lately?.(performance.now(), 16) ?? '')}`);
        throw e;
      }
    }
    const took = await rest();
    const wrong = await compare();
    if (wrong.length) whole.push(`after ${sent} keys: ${wrong.join('; ')} (the last steps: ${steps.slice(-6).join(', ')})`);
    if (typeof took === 'string') whole.push(`after ${sent} keys it does not come to rest, ${took} (the last steps: ${steps.slice(-6).join(', ')})`);
    if (wrong.length || typeof took === 'string') await trace(30);
    say(`at rest after ${took} s: ${wrong.join('; ') || 'as it should be'}`);
  }
  check(`${name}: at rest our list is Gmail's mailbox, and nothing changed that no key asked for`, whole, []);

  // ---- all of it back ----
  // (Gmail may be reading its pages for a while, and does nothing of it meanwhile: only when it is at rest and a further
  // z changes nothing there is nothing left.)
  const did = () => page.evaluate(() => window.gmail.did.length);
  for (let n = -1, round = 0; n !== (await did()) && round < 12; round++) {
    n = await did();
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('z');
      await wait(i % 6 === 5 ? 600 : 120);
    }
    await rest();
  }
  const box = await mailbox();
  // (What was done before F5 stays done.)
  if (trips) (await listen(), said.undone());
  if (trips) check(`${name}: after z until nothing is left every conversation is as the keys left it`, said.wrong(box), []);
  else check(`${name}: after z until nothing is left every conversation is as it was`, Object.entries(first).filter(([id, was]) => ['inbox', 'trash', 'starred'].some((k) => box[id][k] !== was[k]) || box[id].labels.join() !== was.labels.join()).map(([id, was]) => `${id}: ${JSON.stringify(box[id])}, was ${JSON.stringify(was)}`).slice(0, 6), []);

  // ---- what was seen ----
  const last = await seenSoFar();
  const log = { ...last, faults: [...past, last].flatMap((p) => p.faults), keys: [...past, last].flatMap((p) => p.keys), panes: [...past, last].flatMap((p) => p.panes), gaps: [...past, last].flatMap((p) => p.gaps), frames: [...past, last].reduce((n, p) => n + p.frames, 0), cost: [...past, last].reduce((n, p) => n + p.cost, 0) };
  const line = (f) => `${f.what}${f.detail ? ` (${f.detail})` : ''}, for ${f.frames} frame${f.frames > 1 ? 's' : ''} (${Math.round(f.to - f.from)} ms), ${f.since} ms after key ${f.after} (${f.keys})`;
  check(`${name}: in every frame there is what should be there`, log.faults.map(line), []);
  check(`${name}: no error in the console`, loud, []);
  // (A key with nothing to do, as j on the last row or at the last bundle, shows nothing: what came after it is another key's.)
  const idle = ({ key, was }) => (was.panel && ((/^(j|ArrowDown)$/.test(key) && was.end.includes('last')) || (/^(k|ArrowUp)$/.test(key) && was.end.includes('first')))) || !was.email && !was.panel && !was.picker && !was.menus && ((/^(j|ArrowDown)$/.test(key) && was.cursor === was.rows.at(-1)) || (/^(k|ArrowUp)$/.test(key) && was.cursor === was.rows[0]) || /^(Escape| )$/.test(key));
  const kinds = new Map();
  for (const k of log.keys) if (k.took !== null && !idle(k)) kinds.set(k.key, [...(kinds.get(k.key) ?? []), k.took]);
  const mid = (xs) => xs.slice().sort((p, q) => p - q)[Math.floor(xs.length / 2)];
  console.log(`     ${name}: ${log.keys.length} keys, ${log.frames} frames, ${(log.cost / log.frames).toFixed(2)} ms to look at one, ${log.gaps.length} gaps of more than 40 ms between two frames (the longest ${Math.max(0, ...log.gaps)})`);
  console.log(`     from the key to the first frame with something of it, ms, the middle one and the longest: ${[...kinds].map(([k, xs]) => `${k === ' ' ? 'Space' : k} ${mid(xs)}/${Math.max(...xs)}`).join(', ')}`);
  // (Of two or three presses, one of them on the first row of the panel, the middle one says nothing.)
  check(`${name}: a step shows within 50 ms, the middle one of each key`, ['j', 'k', 'ArrowDown', 'ArrowUp'].filter((k) => kinds.get(k)?.length >= 8 && mid(kinds.get(k)) > 50).map((k) => `${k} ${mid(kinds.get(k))}`), []);
  if (SAY) {
    console.log(`     an empty place for an email, ms: ${log.panes.map((p) => p.ms).join(' ')}`);
    console.log(`     keys with nothing to be seen of them: ${log.keys.filter((k) => k.took === null).map((k) => `${k.n} ${k.key}${k.again ? '+' : ''} ${k.was.stage}${k.was.panel ? '/panel' : ''} ${k.was.rows.indexOf(k.was.cursor) + 1}/${k.was.rows.length}`).join('; ')}`);
    const of = (k) => `${k.key === ' ' ? 'Space' : k.key}${k.again ? '+' : ''}`;
    for (const k of log.keys) {
      if (k.took === null || k.took <= 50 || k.key === 'z' || idle(k)) continue;
      const e = log.events.find((x) => Math.abs(x.at - k.at) < 1);
      const before = log.keys.slice(Math.max(0, k.n - 4), k.n).map((x) => `${of(x)} (${Math.round(k.at - x.at)})`).join(' ');
      console.log(`     slow: ${k.n} ${of(k)} ${k.took} ms, handlers ${e?.work ?? '?'}, painted ${e?.ms ?? '?'}; ${k.was.stage}${k.was.panel ? '/panel' : ''}${k.was.picker ? '/picker' : ''}${k.was.menus ? '/menu' : ''} ${k.was.title}, cursor ${k.was.rows.indexOf(k.was.cursor) + 1} of ${k.was.rows.length}, ${k.was.picked.length} ticked, email ${k.was.email}, focus ${k.was.focus}; before: ${before}`);
    }
  }
  await other?.close();
  await page.setViewportSize({ width: 1280, height: 800 });
  return page;
}

for (const one of RUNS) {
  const page = await run(one);
  if (one === RUNS.at(-1)) {
    // What nobody has seen may be what nobody can see: each of these, broken on purpose, is noticed.
    await toInbox(page);
    await page.waitForTimeout(1200);
    const noticed = [];
    for (const [what, js] of BROKEN) {
      const from = await page.evaluate(() => window.__eyes.log.faults.length);
      await page.evaluate(`{ const L = document.getElementById('tidings-list'); const T = L.querySelector('.tf'); const later = (fn) => requestAnimationFrame(() => requestAnimationFrame(fn)); const soon = (fn) => setTimeout(fn, 100); ${js} }`);
      await page.waitForTimeout(450);
      if (await page.evaluate(([n, w]) => window.__eyes.log.faults.slice(n).some((f) => f.what === w), [from, what])) noticed.push(what);
    }
    check('the eyes see what is broken on purpose for a moment', noticed, BROKEN.map(([what]) => what));
    if (one.also.includes('trips') && one.split) {
      await page.keyboard.press('Enter');
      await page.waitForTimeout(2500);
      const seen = [];
      for (const [what, js] of BROKEN_READING) {
        const from = await page.evaluate(() => window.__eyes.log.faults.length);
        await page.evaluate(`{ const L = document.getElementById('tidings-list'); const T = document.querySelector('div.nH.bkK div.Tm > div.aeF'); const soon = (fn) => setTimeout(fn, 100); ${js} }`);
        await page.waitForTimeout(600);
        if (await page.evaluate(([n, w]) => window.__eyes.log.faults.slice(n).some((f) => f.what === w), [from, what])) seen.push(what);
      }
      check('and what is broken so with an email up', seen, BROKEN_READING.map(([what]) => what));
    }
  }
  await page.close();
}
report(b.errs);
await b.close();

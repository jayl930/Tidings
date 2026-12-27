// A hurried user who archives, brings back with an email up, and goes on: what e2e/v2-hammer.mjs does with the word
// `trips`. Gmail can be told of some of that only from its list, so it leaves the email for a moment and comes back (a
// trip: lib/core/runner.ts, lib/screen/stay.ts), and most of what users saw go wrong was the next key coming in the
// middle of one (live rounds 22 to 24). Here every kind of next key comes at every moment of it.
//
// Three things are in this file:
// - what the user does (`round`),
// - what the mailbox has to be for it (`Said`): exactly that, and not only nothing nobody asked for,
// - what more there is to see in a frame while Gmail comes and goes behind it (`tripEyes`).

/**
 * How long the place beside our list may have nothing in it, ms.
 * - `flicker`: while the user stays with the email that is up. Six frames: what goes by faster is seen as a flicker, if
 *   at all, and what takes longer as an email that is gone.
 * - `asked`: when they asked for another one. Gmail loads one that is new to it in 0.5 to 0.6 s, and in up to 1.3 s
 *   where it was busy with another (live round 23). In the structure in use the place had no text for 1.5 s after e (live
 *   round 23, B1), and after j as long as Gmail loads.
 * - `before`: so long the email they were on may stand there after they went on, or a picture over the one they want.
 */
export const BEAR = { flicker: 100, asked: 1400, before: 1400, picture: 2500 };

/** Put into the page behind the eyes (e2e/lib/eyes.mjs). `bear`: the times above, for how slow Gmail is. */
export function tripEyes(bear) {
  if (window.top !== window || !window.__eyes) return;
  const E = window.__eyes;
  E.opened = [];
  E.marks = [];
  /** Each email that was on show, by itself and with no picture over it: for how long at most without a break, ms, and since when it is. */
  E.shown = {};
  let on = null;
  /** Which mail Gmail had as unread a frame ago. */
  let fresh = null;
  /** The emails the cursor was on, and until when. */
  const been = new Map();
  let up = null;
  /** The email that was up last is still the one the cursor is on, and the cursor has been nowhere else since. */
  let stays = false;
  let empty = null;
  let still = null;
  let other = null;
  let home = false;
  /** What was on show last, each with how long: for whoever has to find out where it came from. */
  const trail = [];
  const lately = (E.lately = (t, n = 6) => trail.slice(-n).map((x) => `${x.is} ${Math.round((x.to ?? t) - x.from)}`).join(', '));
  E.each = (t, { stage, email, picture, shows }) => {
    const rows = [...document.querySelectorAll('#tidings-list [data-tidings-row]')];
    const ids = rows.map((r) => r.getAttribute('data-tidings-row'));
    const cursor = rows.find((r) => r.classList.contains('btb'))?.getAttribute('data-tidings-row') ?? null;
    // (While the next email is loaded and Gmail has its list on show, the word for the page is that of our list with an empty place beside it.)
    const reads = /^read/.test(stage ?? '') || (stage === 'list-split' && /^#inbox\/(?!p\d)/.test(location.hash));
    const is = `[${stage} ${picture ? 'picture' : shows ? '' : 'unseen'} ${email?.slice(9) ?? '-'}, cursor ${cursor?.slice(9) ?? '-'}, ${window.gmail?.onShow} at ${location.hash}]`;
    if (trail.at(-1)?.is !== is) {
      if (trail.length) trail.at(-1).to = t;
      trail.push({ is, from: t });
    }
    // (Read and unread by turns: for whoever has to find out why mail nobody saw is read.)
    const unread = new Set([...(window.gmail?.box ?? [])].filter(([, f]) => f.unread).map(([id]) => id));
    for (const id of fresh ? new Set([...unread, ...fresh]) : []) if (unread.has(id) !== fresh.has(id)) E.marks.push({ id, unread: unread.has(id), key: E.log.keys.length, after: Math.round(t - (E.log.keys.at(-1)?.heard ?? t)), up: window.gmail.opened, is });
    fresh = unread;
    home ||= /^list/.test(stage ?? '');
    if (stage === 'native' && home) E.wrong('Gmail on its own', location.hash, t);

    // The order of the inbox is Gmail's, and nothing is in it twice. (On Home the starred mail stands first.)
    const inbox = document.querySelector('#tidings-list > .tidings-head')?.shadowRoot?.querySelector('h1')?.textContent === 'Inbox';
    const places = ids.map((id) => window.gmail?.order.indexOf(id) ?? 0);
    const bad = places.findIndex((p, i) => i > 0 && p <= places[i - 1] && p >= 0);
    if (window.gmail && inbox && bad > 0) E.wrong('our list in another order', `${ids[bad - 1]} and then ${ids[bad]}`, t);

    // (The email a tab is opened on was asked for before there is a cursor.)
    if (!home && window.gmail?.opened && location.hash === `#inbox/${window.inAddress?.(window.gmail.opened)}`) been.set(window.gmail.opened, t);
    if (cursor) been.set(cursor, t);
    if (!reads) return void ((up = empty = still = other = on = null), (stays = false));
    // Another email than one the user asked for. (The one they went on from may stand there until the next one has come.)
    const seen = shows && !picture ? email : null;
    if (on?.id !== seen) on = seen && { id: seen, from: t };
    if (on) E.shown[seen] = Math.max(E.shown[seen] ?? 0, t - on.from);
    if (seen && seen !== cursor && seen !== up && !(t - (been.get(seen) ?? -Infinity) < bear.asked)) E.wrong('an email nobody asked for', `${seen}, the cursor on ${cursor}: ${lately(t)}`, t);
    if (seen) up = seen;
    stays = seen === cursor ? true : stays && up === cursor;
    if (seen && !E.opened.includes(seen)) E.opened.push(seen);
    if (seen && cursor && seen !== cursor) {
      if (other?.cursor !== cursor) other = { cursor, from: t };
      if (t - other.from > bear.before) E.wrong('the email of before, and the cursor on another', `${seen}, the cursor on ${cursor}`, t);
    } else other = null;
    // Nothing at all.
    if (!shows) {
      if (empty?.cursor !== cursor) empty = { cursor, from: t, asked: !stays };
      const most = empty.asked ? bear.asked : bear.flicker;
      if (t - empty.from > most) E.wrong(empty.asked ? 'an empty place for the email that was asked for' : 'an empty place where the email was', `${cursor}, for more than ${most} ms: ${lately(t)}`, t);
    } else empty = null;
    // The picture.
    if (picture) {
      if (still?.cursor !== cursor) still = { cursor, from: t };
      if (t - still.from > bear.picture) E.wrong('a picture of the email that stays', `the cursor on ${cursor}`, t);
    } else still = null;
  };
}

/** What the keys said of the mail, by what was under the cursor as each of them came. */
export class Said {
  constructor(first) {
    this.mail = new Map(Object.entries(first).map(([id, f]) => [id, { inbox: f.inbox, starred: f.starred }]));
    this.back = [];
  }
  /** One key of the log of the eyes. */
  key({ key, was }) {
    if (was.stage === 'native' || was.panel) return;
    if (was.picker) return void (key === 'Enter' && this.back.push(() => {}));
    const it = this.mail.get(was.cursor);
    if (key === 'z') return void this.back.pop()?.();
    if (!it || !/^[es]$/.test(key)) return;
    const what = key === 'e' ? 'inbox' : 'starred';
    if (key === 'e' && !it.inbox) return;
    const before = it[what];
    it[what] = !before;
    this.back.push(() => (it[what] = before));
  }
  /** The tab was loaded anew: what was done before that is not undone any more. */
  anew() {
    this.back = [];
  }
  /** z until nothing is left. */
  undone() {
    while (this.back.length) this.back.pop()();
  }
  /** What is otherwise in this mailbox. */
  wrong(box) {
    return [...this.mail].flatMap(([id, it]) => ['inbox', 'starred'].filter((k) => box[id][k] !== it[k]).map((k) => `${id}: ${k} is ${box[id][k]}, and by the keys it is ${it[k]}`));
  }
}

/** One round: two go, one is up, two come back, and then the next thing the user does. `u`: the hands of e2e/v2-hammer.mjs. */
export async function round(u) {
  const { some, between, press, wait, now, say } = u;
  let is = await now();
  if (is.panel || is.picker) await press('Escape', 300);
  if (is.rows.length < 6 || is.title !== 'Inbox') await u.inbox();
  is = await now();
  // (Not from the last rows: something has to be left below.)
  for (let n = is.rows.indexOf(is.cursor) - is.rows.length + 5; n > 0; n--) await press('k', 40);
  const quick = () => between(60, 350);
  const how = some(['from the list', 'from the list', 'email to email', 'the next one opened later']);
  if (is.email && how !== 'email to email') await press('Escape', quick());
  if (!is.email && how === 'email to email') await press('Enter', some([80, 300, 900, 3500]));
  await press('e', quick());
  await press('e', how === 'the next one opened later' ? between(600, 1500) : quick());
  if (how !== 'email to email') await press('Enter', 0);
  await wait(some([0, 100, 400, 1000, 3500]));
  if (u.roll() < 0.3) await press(' ', quick());
  await press('z', between(60, 700));
  const pause = u.roll() < 0.35 ? 0 : between(100, 4000);
  await press('z', pause);
  const then = some(['j', 'j', 'k', 'Escape', 'e', 'Enter', 'a row', 'the text', 'a bundle', 'r', 'l', 's', ...(u.reload ? ['F5', 'F5'] : [])]);
  say(`${how}, then ${then} after ${pause} ms`);
  u.did.push(`${how}, ${then} after ${pause}`);
  if (/^(j|k|Escape|e|Enter|s)$/.test(then)) await press(then);
  else if (then === 'a row') await u.clicks('#tidings-list [data-tidings-row] td.a4W');
  else if (then === 'the text') await u.text();
  else if (then === 'a bundle') await u.clicks('#tidings-panel [data-key]');
  else if (then === 'F5') await u.reload();
  else if (then === 'r') { await press('r', between(80, 900)); await press('Escape', between(80, 300)); await press('Escape'); }
  else if (then === 'l') await u.label();
  await wait(some([0, 0, 200, 900, 2500, 5000]));
}

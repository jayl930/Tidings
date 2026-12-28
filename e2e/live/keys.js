/* A user in a hurry, for the real Gmail: the brother of e2e/v2-hammer.mjs, with the same eyes (e2e/lib/eyes.mjs), for a
 tab that a person or a tool sends the keys to. It only says which keys to send, and judges what came of them.
 `sh e2e/live/make.sh live-keys.js` puts it together with the eyes into one file. HOW TO USE THAT FILE:
 1. Bundles are on in this tab, our list is on show and has the keys (press Escape once), nothing is ticked or open. The list has all of the inbox: with more than one page of it wait some 20 s after the page load, for rows that come in later count as mail that changed. (Where Gmail is behind our list is no matter: with nothing asked of it, it stands on the list the user looks at, and the tab's address is that of a search or of a further page then.)
 2. Paste this whole file with the JavaScript tool. It answers "ready". (Again in every new page load.)
 3. hammer.start(['thread-f:...', ...], { seed: 1, keys: 200, open: ['thread-f:...', ...] }): the conversations it may archive, star and open, and the ones it may only open on the way through with j and k. All else is walked over in the list and never opened: look first that those of `open` are read, and may be seen.
 4. hammer.next() answers one of: { send: 'j j j' }: send exactly these keys with the key tool, all in ONE call, at once (Space is "Space"); { wait: 300 }: ask again after so many ms; { stop } or { done }: send nothing more.
 5. After every send: hammer.next() again. Touch nothing else in the tab meanwhile: a key nobody asked for stops it.
 6. "e z" is an archive and its undo: both must go out within one second, so never send them one by one. If the z did not go out, press z by hand.
 7. The keys it uses: j k arrows Enter o Escape u, x x, s s, e z, and in the rounds below r and Space. Never d # ! m l v b. It stops by itself at the first surprise and says which.
 8. hammer.report(): what was done, ms from key to the first changed frame (middle/longest), what the eyes saw, whether the list is as at the start, and where Gmail was behind it at each look (`gmailAt`). "elsewhere" there is a look or a change of ours that was under way, or Gmail on a way of its own: a few are nothing, many are worth a look.
 9. hammer.halt() stops it. New mail that comes in stops it too ("mail in our list changed"): start again with another seed.
10. At the end look yourself: the list as before, nothing ticked, no star too many. It holds nothing back and tells nobody: all of it is in this page.
11. MAIL BROUGHT BACK WITH AN EMAIL OPEN: start(ids, { ..., trips: 0.5 }) makes about half of the keys rounds of that kind (0, none, where it is left out). One round:
    "e e" on two mails under each other, in the list or from email to email; then the third one is up, by Enter or by itself; now and then Space, to be further down in it; then "z z", and in the same call one of: nothing for 3 s, j, k, Escape, or r and Escape twice (a reply box opened and closed, nothing typed in it).
    To look at one kind of round again: only: { how: 'the list' | 'the list, at once' | 'email to email', then: 'nothing' | 'j' | 'k' | 'Escape' | 'r', space: true | false }, any of the three.
    So of the conversations given two have to stand together, with one below them that may be opened, and better two (for j). What stands under such a pair and is not in `open` is not opened.
    As with "e z": what is asked for goes out in ONE call, at once. After "e e Enter" the third email has to come up, whatever the hurry.
    What it judges then: the list as before the round; the email that is up is the one under the cursor; no other email in any frame, no place without one, no list of Gmail's; the picture of an email (#tidings-email-still) up for no longer than limits.picture ms, and never over an email that came up less than limits.fresh ms ago with Gmail away from that email for more than limits.blink ms behind it; the email the keys asked for up limits.comes ms after the last of them, or a picture until it is; what Gmail is owed (localStorage, tidings-owed:...) nothing any more limits.owed ms after the last key, though the email stays up; what the user reads in the email where it was in the window, by its first line in sight, and in no frame elsewhere for longer than limits.moves ms (how far the email is scrolled says nothing: with a picture above that line still to come it is scrolled by less, and the user sees nothing of that); one that was only just opened at its start. Where it was is where it comes to rest: an email that is still rising into its place as the z's go out is taken as it stands without that motion, and after a Space the scroll is waited for. (Two stops live, 1.0.476, were that by their numbers: 18 px, as long as that motion is, and 44 px with the email 733 px down as the z's went out and 777 px a moment later.) Each has its own clock: Gmail may well be away from the email when another one runs out.
    limits: { picture: 2000, fresh: 2000, blink: 300, comes: 3000, up: 3000, owed: 10000, empty: 100, opens: 800, moves: 100 } is what it goes by where nothing is said. They are what a user would bear, and not what the code does:
    - picture: it looks like the email and scrolls like it, but nobody can answer or label by what is in it. Two seconds are what a slow page is forgiven. (Two unread mails brought back take some 3 s in all: picture: 4000 for those.)
    - fresh: an email somebody has just got and is not through with the first lines of.
    - blink: a picture over such a fresh email is a trip only where Gmail's reader has another email or none behind it, for longer than so many ms. Gmail also builds the email anew right after its own Undo, and the picture stands there until its text, and the pictures in it, are there again (lib/engine/rebuilt.ts, giveWay.ts: some 100 ms, up to 2 s with pictures that come late). Behind that one the reader has the same email all along: nobody sees anything, and it is held to limits.picture like all others.
    - comes: after that people press the key again.
    - up: the same for an email that is opened, gone on to or left for the next one by e. (After "e e" Gmail may be on its way to the second one already. It is told of that there first, and an email it never loaded takes it up to 1.5 s, each of the two.)
    - owed: nothing is lost by it, not even with the tab closed; it is until the mail is back on the phone somebody turns to, and Gmail by itself takes up to 20 s for that. (The code lets an email be for 3 s after it came up, and for 3 s after a click in it, and then has its trip of 1 to 3 s.) (Not counted is mail that came up and that nobody has seen, which is to be unread again: that waits until the email is left.)
    - moves: the first line in sight elsewhere than it was for so many ms is a flicker. Longer than that somebody who reads loses their place.
    - empty: a place without an email for so many ms is no fault: six frames, a flicker at most. opens: the same where another email was asked for, and Gmail has to load it (0.5 to 0.6 s for one that is new to it).
    A stop in the middle of a round leaves mail archived: press z by hand until the list is as before, and look in All Mail.
    report().trips says of each round what came behind the z's, how far the first line in sight was from its place at the most, in px, and for how long (`moved`; null: not looked at, for a picture in the mail was not loaded yet, or something came behind the z's), and how long, in ms, pictures were up, places were empty, and until when Gmail was owed something. */
(() => {
  const E = window.__eyes;
  E.live = true;
  const LIMITS = { picture: 2000, fresh: 2000, blink: 300, comes: 3000, up: 3000, owed: 10_000, empty: 100, opens: 800, moves: 100 };
  const state = { on: false, may: new Set(), open: new Set(), given: [], wait: null, plan: [], left: 0, steps: [], stop: null, seen: 0, roll: null, opened: new Set(), pairs: new Set(), trips: 0, sent: 0, inTrips: 0, round: null, rounds: [], places: {}, limits: LIMITS, only: {}, scroll: null };
  const dice = (seed) => { let a = seed * 2654435761; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  /** Everything about the mail in our list that a key could change: which rows, in which order, unread, star, tick. */
  const rows = () => [...document.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => [r.getAttribute('data-tidings-row'), r.classList.contains('zE') ? 'u' : 'r', r.querySelector('.T-KT')?.classList.contains('aXw') ? '-' : '*', r.classList.contains('x7') ? 'x' : ''].join(' '));
  /** Where Gmail is: at its inbox, at an email, or on the list it stands on behind ours (lib/engine/ahead.ts, which notes the address of that in the tab). No fault is made of any of them: what the user sees is what counts. */
  const gmailAt = () => { const to = location.hash.slice(1).replace(/\?.*$/, ''); return to === '' || to === 'inbox' ? 'its inbox' : to === sessionStorage.getItem('tidings-errand') ? "the user's list" : /^(inbox|all|search\/[^/]+)\/(?!p\d+$)[^/]+$/.test(to) ? 'an email' : 'elsewhere'; };
  const is = () => ({ ...E.now(), all: rows(), address: location.hash, gmailAt: gmailAt() });
  const at = (s) => s.rows.indexOf(s.cursor);
  const idle = (s) => s.stage === 'list' || s.stage === 'list-split';
  const halt = (why, detail) => { state.on = false; state.stop = { why, detail, after: state.steps.length }; return { stop: why, detail }; };
  /** The rows, but for whether those are read that were opened in this run: Gmail says of them when it likes that they are. */
  const known = (s) => s.all.map((r) => (state.opened.has(r.split(' ')[0]) ? r.replace(/ [ur] /, ' ') : r));
  /** What was sent, and what must be so once it has settled: null when it is, or words. `soon`: not so yet, but it may come. */
  const JUDGE = {
    steps: (a, b, keys) => { const by = keys.reduce((n, k) => n + (/^(j|ArrowDown)$/.test(k) ? 1 : -1), 0); let to = at(a); for (const k of keys) to = Math.max(0, Math.min(a.rows.length - 1, to + (/^(j|ArrowDown)$/.test(k) ? 1 : -1))); return at(b) === to ? null : `the cursor is on row ${at(b) + 1} and should be on ${to + 1} (${by})`; },
    open: (a, b) => (b.email === a.cursor ? covered(b.email) ?? begins() : `the email up is ${b.email}, asked for was ${a.cursor}`),
    next: (a, b, keys) => { const to = a.rows[at(a) + (/^(j|ArrowDown)$/.test(keys[0]) ? 1 : -1)]; return b.email === to && b.cursor === to ? covered(to) ?? begins() : `the email up is ${b.email}, the cursor on ${b.cursor}, both should be ${to}`; },
    close: (a, b) => (idle(b) && b.email === null && b.cursor === a.cursor ? null : `${b.stage}, the cursor on ${b.cursor}, was on ${a.cursor}`),
    pair: (a, b) => (b.cursor === a.cursor && known(b).join() === known(a).join() ? null : `the list is not as before: ${b.all.filter((r) => !a.all.includes(r)).concat(a.all.filter((r) => !b.all.includes(r)).map((r) => 'gone ' + r)).slice(0, 4).join('; ') || 'another order or cursor'}`),
  };
  // ---- mail brought back with an email open ----
  /** How far down the email is, px. */
  const down = () => { for (let el = document.querySelector('div.nH.bkK div[role="main"] h2.hP'); el; el = el.parentElement) if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return Math.round(el.scrollTop); return 0; };
  /** What stands in the window of the email now: the picture over it, or Gmail's reader. */
  const seenIn = () => document.getElementById('tidings-email-still') ?? document.querySelector('div.nH.bkK div[role="main"] h2.hP')?.closest('div.nH.bkK > div.nH') ?? null;
  const saysOf = (n) => (n.nodeType === 3 ? n.data.trim() : n.tagName === 'IMG' ? `<${n.getAttribute('src')}>` : '');
  const boxOf = (n) => { if (n.nodeType !== 3) return n.getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(n); return range.getBoundingClientRect(); };
  /** The pieces of an email that can be read, in their order: text, and pictures. */
  function* pieces(of) { for (const text of of?.querySelectorAll('div.a3s') ?? []) { const all = document.createTreeWalker(text, 5); for (let n = all.nextNode(); n; n = all.nextNode()) if (saysOf(n) && !/^(STYLE|SCRIPT|TITLE)$/.test(n.parentElement.tagName)) yield n; } }
  /** The part of it that scrolls. */
  const scrollerIn = (of) => {
    let el = of?.querySelector('div.a3s');
    while (el && el !== of && !(el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
    return el ?? null;
  };
  /** So far from its place it is drawn at this moment, px, by a motion of ours that is running (lib/engine/emailMotion.ts). What stands off with no motion running is off. */
  const rising = () => {
    const part = seenIn()?.querySelector('div.Tm')?.firstElementChild;
    return part?.getAnimations().some((a) => a.playState === 'running') ? parseFloat(getComputedStyle(part).translate.split(' ')[1]) || 0 : 0;
  };
  /** The first line in sight and those behind it, down to the first text: what each says, the how manyth it is that says so, where it stands in the window and how high it is. */
  const linesNow = () => {
    const of = seenIn();
    const el = scrollerIn(of);
    const off = rising();
    const { top: edge, bottom: end } = (el ?? of)?.getBoundingClientRect() ?? { top: 0, bottom: 0 };
    const count = new Map();
    const lines = [];
    for (const n of pieces(of)) {
      const says = saysOf(n);
      const nth = count.get(says) ?? 0;
      count.set(says, nth + 1);
      const box = boxOf(n);
      if (!box.height || box.bottom <= edge + 1) continue;
      if (lines.length && box.top >= end) break;
      lines.push({ says, nth, top: box.top - off, high: box.height, at: n });
      if (n.nodeType === 3) break;
    }
    return lines;
  };
  /** A picture in what is in sight, or above it, is not loaded yet: in an email that has only just been opened the text goes down as each of them comes, as it does in any mail. */
  const comes = () => { const of = seenIn(); const end = of?.getBoundingClientRect().bottom ?? 0; return [...(of?.querySelectorAll('div.a3s img') ?? [])].some((img) => !img.complete && img.getClientRects().length && img.getBoundingClientRect().top < end); };
  /** So far from where it was the first of those lines stands that is there, px. (A picture that is not as high as it was is still to come, and says nothing.) Null: none of them is there. */
  const movedBy = (lines) => {
    const of = seenIn();
    if (!lines.length) return 0;
    for (const line of lines) {
      // (Looked for anew only where it is not on show any more: this is asked in every frame.)
      if (!line.at?.isConnected || !of?.contains(line.at)) { let left = line.nth; line.at = null; for (const n of pieces(of)) if (saysOf(n) === line.says && left-- === 0) { line.at = n; break; } }
      const box = line.at && boxOf(line.at);
      if (box?.height && (line.at.nodeType === 3 || box.height >= line.high - 1)) return Math.round(box.top - line.top);
    }
    return null;
  };
  /** An email that was only just opened stands at its start. (Gmail goes to the first unread message of a longer conversation by itself: of those nothing is said.) */
  const begins = () => (down() > 2 && document.querySelectorAll('div.nH.bkK div[role="main"] div[role="listitem"]').length < 2 ? `the email was only just opened, and stands ${down()} px down` : null);
  /** We have this email open, and Gmail has not, or what the user sees is still the picture of the one before, standing there or on its way out (lib/screen/reading.ts): a line read now would be one of that, and a step back would lead to that one as far down as it was read. */
  const covered = (id) => {
    const h2 = document.querySelector('div.nH.bkK div[role="main"] h2.hP');
    return !document.getElementById('tidings-email-still-last') && h2?.getAttribute('data-thread-perm-id') === id && seenIn()?.querySelector('h2.hP')?.textContent === h2.textContent ? null : { late: 'the picture of the email before still stands over the one that was asked for', by: state.limits.up };
  };
  /** How many changes stand written down that Gmail was not told of. */
  const owed = () => Object.keys(localStorage).filter((k) => /^tidings-owed(:|$)/.test(k)).reduce((n, k) => { try { return n + JSON.parse(localStorage.getItem(k)).filter((o) => !o.unseen).length; } catch { return n; } }, 0);
  /** Every frame from the z's on. What is wrong is said once. */
  E.each = (t, f) => {
    // (Since when the email on show is up. Under the picture it is not looked at.)
    if (!f.picture && f.email !== E.up?.id) E.up = { id: f.email, since: t };
    if (state.wait?.what === 'down') { const top = scrollerIn(seenIn())?.scrollTop; if (state.scroll?.top !== top) state.scroll = { top, since: t }; }
    const r = state.round;
    if (!r?.back) return;
    const wrong = (what) => { if (!r.wrong.includes(what)) r.wrong.push(what); };
    if (owed()) r.owed = Math.round(t - r.back);
    if (r.then === 'nothing' && (f.picture || f.email === r.up)) {
      // (The motion it was in as the z's went out goes on to its end. One that begins after that is one the user sees.)
      const still = r.rises ? rising() : 0;
      if (!still) r.rises = false;
      const at = movedBy(r.lines);
      const by = at === null ? null : Math.round(at - still);
      if (by === null || Math.abs(by) <= 2) r.off = null;
      else {
        r.off ??= t;
        const ms = Math.round(t - r.off);
        if (Math.abs(by) > Math.abs(r.moved[0])) r.moved[0] = by;
        r.moved[1] = Math.max(r.moved[1], ms);
        if (ms > state.limits.moves) wrong(`what is read in the email stood ${by} px from its place for more than ${state.limits.moves} ms`);
      }
    }
    if (f.picture) {
      if (!r.picture) {
        r.picture = { from: t, of: E.up?.id, away: null, over: E.up?.id && t - E.up.since < state.limits.fresh ? `the picture came over ${E.up.id}, which was up for ${Math.round(t - E.up.since)} ms` : null };
      }
      r.picture.to = t;
      // (The email the user has gone on from by j or k stays there as a picture, pale, until the next one is up: that is no trip away from one they have only just got. How long it stays is looked at all the same.)
      if (r.picture.over && E.now().cursor !== r.picture.of) r.picture.over = null;
      // (Gmail builds the same email anew behind it: it is away from nothing, and there is nothing to be seen of that.)
      r.picture.away = f.email === r.picture.of ? null : (r.picture.away ?? t);
      if (r.picture.over && r.picture.away !== null && t - r.picture.away > state.limits.blink) wrong(r.picture.over);
      if (t - r.picture.from > state.limits.picture) wrong(`the picture is up for more than ${state.limits.picture} ms`);
      return;
    }
    if (r.picture) { r.pictures.push(Math.round(t - r.picture.from)); r.picture = null; }
    if (!f.email || !/^read/.test(f.stage ?? '')) return;
    // (The one that was open, and from the first frame with the next one on that one alone.)
    const at = r.due.indexOf(f.email);
    if (at < r.at) wrong(`${f.email} is up in the place of ${r.due[r.at]}, ${Math.round(t - r.back)} ms after the last z was asked for`);
    else r.at = at;
  };
  /** Where such a round can begin: the numbers of rows with one that may go, another right under it, and one under that which may be opened. */
  const places = (s) => s.rows.flatMap((id, i) => (state.may.has(id) && state.may.has(s.rows[i + 1]) && state.open.has(s.rows[i + 2]) ? [i] : []));
  /** The steps of a round from the row the cursor is on. */
  const round = (s) => {
    const some = (xs) => xs[Math.floor(state.roll() * xs.length)];
    const [a, b, c, d] = s.rows.slice(at(s));
    const thens = some(['nothing', 'nothing', ...(state.open.has(d) ? ['j', 'j'] : []), 'k', 'Escape', 'r']);
    const hows = some(['the list', 'the list, at once', 'email to email']);
    // (The dice are thrown all the same: what comes after is the same either way.)
    const { then = thens, how = hows, space } = state.only;
    state.round = { was: s, out: [a, b], up: c, then, how, due: then === 'j' ? [c, d] : then === 'k' ? [c, b] : [c], at: 0, back: null, wrong: [], pictures: [], picture: null, owed: 0, down: 0, lines: [], moved: [0, 0], off: null, panes: E.log.panes.length };
    for (const id of [a, b, c, d]) state.opened.add(id);
    const keys = { nothing: [], j: ['j'], k: ['k'], Escape: ['Escape'], r: ['r', 'Escape', 'Escape'] }[then];
    return [
      ...(how === 'the list' ? [['out', ['e', 'e']], ['open', ['Enter']]] : how === 'the list, at once' ? [['outOpen', ['e', 'e', 'Enter']]] : [['open', ['Enter']], ['outOpen', ['e', 'e']]]),
      ...(((roll) => space ?? roll < 0.5)(state.roll()) ? [['down', ['Space']]] : []),
      ['back', ['z', 'z', ...keys]],
    ];
  };
  /** Those are gone from the list, and nothing else is another. */
  const lacks = (b) => { const { was, out, up } = state.round; const left = known(was).filter((r) => !out.includes(r.split(' ')[0])); return known(b).join() !== left.join() ? `the list is not what it was without ${out.join(' and ')}` : b.cursor !== up ? `the cursor is on ${b.cursor} and should be on ${up}` : null; };
  Object.assign(JUDGE, {
    out: (a, b) => lacks(b) ?? (idle(b) ? null : `${b.stage}, and nothing was opened`),
    outOpen: (a, b) => lacks(b) ?? (b.email === state.round.up ? covered(b.email) ?? begins() : `the email up is ${b.email}, asked for was ${state.round.up}`),
    // (The browser takes a third of a second and more for a Space: where the text is to stay is where that ends.)
    down: (a, b) => (b.email !== a.email || b.cursor !== a.cursor ? `the email up is ${b.email}, was ${a.email}` : performance.now() - (state.scroll?.since ?? 0) < 100 ? { late: 'the email is still scrolling, long after the Space', by: 3000 } : null),
    back: (a, b) => {
      const r = state.round;
      const to = r.due.at(-1);
      const list = JUDGE.pair({ ...r.was, cursor: to }, b);
      if (list) return list;
      // (Under the picture Gmail is at another email or at none: which one is up is asked when it has gone. How long that may take is looked at in every frame.)
      if (!r.picture && (r.then === 'Escape' ? !idle(b) || b.email !== null : b.email !== to && !(r.then === 'r' && idle(b)))) return `${b.stage}, the email up is ${b.email}, the cursor on ${b.cursor}, behind z z came ${r.then}`;
      if (owed()) return { late: `Gmail is still owed ${owed()}`, by: state.limits.owed };
      if (r.picture) return { late: 'the picture is still up', by: Infinity };
      // (Behind j or k the email they left goes out over the next one. A key in the middle of that is none for an email just opened: back at the one that is still seen, the user reads on where they were.)
      return /^[jk]$/.test(r.then) ? covered(to) : null;
    },
  });
  /** What is wrong once it has settled, and is not waited for. */
  const settled = () => {
    const r = state.round;
    const by = r.then === 'nothing' ? movedBy(r.lines) : 0;
    if (by === null) return `what was read in the email is not there any more: ${r.lines.map((x) => x.says.slice(0, 40)).join(', ')}`;
    if (Math.abs(by) > 2) return `what is read in the email stands ${by} px from its place (it was ${r.down} px down and is ${down()} px down)`;
    // (An email that comes in beside the list is there from the first frame, and out of sight for the first 60 ms of its motion: 81 to 108 ms in all, by the frames.)
    const comes = (p) => p.before === 'list' && p.holds.length === 1 && r.due.some((id) => p.holds[0][0].startsWith(id)) && p.ms <= 200;
    const panes = E.log.panes.slice(r.panes).filter((p) => !comes(p)).map((p) => p.ms).filter((ms) => ms > (r.due.length > 1 ? state.limits.opens : state.limits.empty));
    return panes.length ? `the place of the email was empty for ${panes.join(' and ')} ms: ${JSON.stringify(E.log.panes.slice(r.panes).map((p) => [p.ms, p.holds, p.before, p.since]))}` : null;
  };
  /** So long the page gets for what was asked for, from the last key on. (What takes longer by its nature says so itself: `late`, and `by` when.) */
  const within = (what) => (what === 'back' ? state.limits.comes : what === 'open' || what === 'next' || what === 'outOpen' ? state.limits.up : 1200);

  /** The mail as the user has it now, but for what reading an email changes by itself. */
  const same = (a, b) => { const plain = (s) => s.all.map((r) => r.replace(/ [ur] /, ' ')); return plain(a).join() === plain(b).join(); };

  const choose = (s) => {
    const some = (xs) => xs[Math.floor(state.roll() * xs.length)];
    const mine = state.may.has(s.cursor);
    if (state.plan.length) return state.plan.shift();
    if (s.email === null && state.inTrips < state.trips * state.sent) {
      const to = places(s).map((i) => i - at(s)).sort((p, q) => Math.abs(p) - Math.abs(q));
      if (to[0] === 0) return (state.plan = round(s)).shift();
      if (to.length) { const by = some(to.slice(0, 3)); return ['steps', Array(Math.min(Math.abs(by), 12)).fill(by > 0 ? 'j' : 'k')]; }
    }
    if (s.email !== null) {
      const to = [1, -1].map((by) => [by, s.rows[at(s) + by]]).filter(([, id]) => id && state.open.has(id));
      if (/split/.test(s.stage) && to.length && state.roll() < 0.6) return ['next', [some(to)[0] > 0 ? some(['j', 'ArrowDown']) : some(['k', 'ArrowUp'])]];
      return ['close', [some(['Escape', 'u', 'ArrowLeft'])]];
    }
    // Back to the rows it may touch, where it has strayed.
    const near = s.rows.map((id, i) => [i, id]).filter(([, id]) => state.may.has(id)).map(([i]) => i - at(s)).sort((p, q) => Math.abs(p) - Math.abs(q))[0];
    if (!mine && Math.abs(near) > 0 && state.roll() < 0.7) return ['steps', Array(Math.min(Math.abs(near), 12)).fill(near > 0 ? some(['j', 'ArrowDown']) : some(['k', 'ArrowUp']))];
    if (mine) {
      const roll = state.roll();
      if (roll < 0.25) return ['pair', ['e', 'z']];
      if (roll < 0.4) return ['pair', ['x', 'x']];
      if (roll < 0.55) return ['pair', ['s', 's']];
      if (roll < 0.85) return ['open', [some(['Enter', 'o', 'ArrowRight'])]];
    }
    const key = some(['j', 'j', 'k', 'ArrowDown', 'ArrowUp']);
    return ['steps', Array(1 + Math.floor(state.roll() * 6)).fill(key)];
  };

  window.hammer = {
    start(ids, { seed = 1, keys = 200, open = [], trips = 0, limits = {}, only = {} } = {}) {
      const s = is();
      if (!idle(s) || s.panel || s.picker || s.menus || s.picked.length || !s.rows.length) return halt('not at rest: our list has to be on show with the keys, nothing ticked, nothing open', s);
      const may = ids.filter((id) => s.rows.includes(id));
      if (!may.length) return halt('none of these conversations is in our list', ids);
      Object.assign(state, { on: true, may: new Set(may), open: new Set([...may, ...open]), roll: dice(seed), left: keys, stop: null, wait: null, steps: [], seen: E.log.faults.length, first: s, trips, sent: 0, inTrips: 0, plan: [], round: null, rounds: [], places: {}, limits: { ...LIMITS, ...limits }, only });
      if (trips && !places(s).length) return halt('no two of these conversations stand together with one below them that may be opened', ids);
      if (trips && owed()) return halt('Gmail is owed something from before: wait, or close other tabs', owed());
      return { ready: true, may: may.length, rows: s.rows.length, next: 'hammer.next()' };
    },
    /** What to do now: { send, tool } keys to send at once; { wait } ms and ask again; { stop } or { done }: nothing more. */
    next() {
      if (!state.on) return { stop: state.stop ?? 'not begun: hammer.start([ids])' };
      const s = is();
      state.places[s.gmailAt] = (state.places[s.gmailAt] ?? 0) + 1;
      const w = state.wait;
      if (w) {
        const heard = E.log.keys.length - w.from;
        const since = performance.now() - (E.log.keys.at(-1)?.heard ?? w.t);
        const late = performance.now() - w.t > 20_000;
        if (heard > w.keys.length) return halt(`${heard} keys came and ${w.keys.length} were asked for: somebody else is typing`, w.keys);
        if (heard < w.keys.length) return late ? halt(`only ${heard} of ${w.keys.length} keys came`, w.keys) : { wait: 200 };
        if (since < 400) return { wait: 450 };
        const faults = E.log.faults.slice(state.seen);
        if (faults.length) return halt('the eyes saw something', faults);
        const r = state.round;
        if (r?.wrong.length) return halt('a frame of a round was not as it should be', { wrong: r.wrong, round: { ...r, was: undefined, lines: undefined } });
        if (r?.back && r.then === 'nothing' && since < 3000) return { wait: 300 };
        const wrong = JUDGE[w.what](w.was, s, w.keys) ?? (r || same(w.was, s) ? null : 'mail in our list changed that no key was about (new mail coming in counts too)');
        if (wrong) {
          // (Gmail may take its time over an email, and over nothing else.)
          if (since < (wrong.by ?? within(w.what))) return { wait: 300 };
          return halt(wrong.late ?? wrong, { asked: w.keys, was: { ...w.was, all: undefined, rows: undefined }, is: { ...s, all: undefined, rows: undefined } });
        }
        if (w.what === 'back') {
          const bad = settled();
          if (bad) return halt(bad, { round: { ...r, was: undefined, lines: undefined } });
          state.rounds.push({ how: r.how, then: r.then, pictures: r.pictures, empty: E.log.panes.slice(r.panes).map((p) => p.ms), owed: r.owed, down: r.down, moved: r.then === 'nothing' && r.lines.length ? r.moved : null });
          state.round = null;
        }
        state.steps.push({ what: w.what, keys: w.keys.join(' '), on: w.was.cursor, ms: E.log.keys.slice(w.from).map((k) => k.took), settled: Math.round(since) });
        if (s.email !== null) state.opened.add(s.email);
        // (Two keys that cancel out, in one frame: nothing is seen of them, and the next change is not theirs.)
        if (w.what === 'pair') w.keys.forEach((_, i) => state.pairs.add(w.from + i));
        state.wait = null;
        state.left -= w.keys.length;
      }
      if (state.left <= 0 && s.email === null && !state.plan.length) {
        state.on = false;
        return { done: true, report: 'hammer.report()' };
      }
      if (s.menus || s.picker || s.panel || s.picked.length || !(idle(s) || s.email !== null)) return halt('something is open or ticked that nobody asked for', { ...s, all: undefined, rows: undefined });
      if (s.focus !== 'BODY' && /INPUT|TEXTAREA/.test(s.focus)) return halt('the focus is in a field', s.focus);
      // (Every other time the pictures in the mail are waited for, so that it can be said where the text is to stay.)
      const round = state.round;
      if (state.plan[0]?.[0] === 'back' && round.then === 'nothing' && state.rounds.filter((r) => r.then === 'nothing').length % 2 === 0 && comes() && performance.now() - (round.waits ??= performance.now()) < 3000) return { wait: 200 };
      const [what, keys] = choose(s);
      state.sent += keys.length;
      if (state.round) state.inTrips += keys.length;
      if (what === 'back') Object.assign(state.round, { back: performance.now(), down: down(), rises: rising() !== 0, lines: comes() ? [] : linesNow(), panes: E.log.panes.length });
      state.scroll = null;
      state.wait = { what, keys, was: s, t: performance.now(), from: E.log.keys.length };
      E.due.push(...keys);
      return { send: keys.join(' '), then: 'hammer.next()' };
    },
    /** All that was done, with the times: ms from each key to the first painted frame with something of it. */
    report() {
      const by = {};
      for (const k of E.log.keys) if (k.took !== null && !state.pairs.has(k.n)) (by[k.key] ??= []).push(k.took);
      const mid = (xs) => xs.slice().sort((p, q) => p - q)[Math.floor(xs.length / 2)];
      const s = is();
      return {
        keys: E.log.keys.length, steps: state.steps.length, stop: state.stop, frames: E.log.frames, gaps: E.log.gaps.length, longestGap: Math.max(0, ...E.log.gaps),
        middleAndLongest: Object.fromEntries(Object.entries(by).map(([k, xs]) => [k, `${mid(xs)}/${Math.max(...xs)} (${xs.length})`])),
        byTheBrowser: E.log.events.slice(-40).map((e) => `${Math.round(e.ms)} (${e.work})`).join(' '),
        emptyPanes: E.log.panes.map((p) => p.ms).join(' '), faults: E.log.faults,
        gmailAt: state.places,
        listAsAtTheStart: state.first ? same(state.first, s) : null, pairs: state.steps.filter((x) => x.what === 'pair').length, trips: state.rounds, last: state.steps.slice(-15),
      };
    },
    halt: () => halt('stopped by hand', null),
  };
  return 'ready: hammer.start([ids], { seed: 1, keys: 200 })';
})()

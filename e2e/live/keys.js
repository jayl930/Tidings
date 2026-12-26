/* A user in a hurry, for the real Gmail: the brother of e2e/v2-hammer.mjs, with the same eyes (e2e/lib/eyes.mjs), for a
 tab that a person or a tool sends the keys to. It only says which keys to send, and judges what came of them.
 `sh e2e/live/make.sh live-keys.js` puts it together with the eyes into one file. HOW TO USE THAT FILE:
 1. The new structure is on in this tab, Gmail is at its inbox, our list has the keys (press Escape once), nothing is ticked or open.
 2. Paste this whole file with the JavaScript tool. It answers "ready". (Again in every new page load.)
 3. hammer.start(['thread-f:...', ...], { seed: 1, keys: 200, open: ['thread-f:...', ...] }): the conversations it may archive, star and open, and the ones it may only open on the way through with j and k. All else is walked over in the list and never opened: look first that those of `open` are read, and may be seen.
 4. hammer.next() answers one of: { send: 'j j j' }: send exactly these keys with the key tool, all in ONE call, at once (Space is "Space"); { wait: 300 }: ask again after so many ms; { stop } or { done }: send nothing more.
 5. After every send: hammer.next() again. Touch nothing else in the tab meanwhile: a key nobody asked for stops it.
 6. "e z" is an archive and its undo: both must go out within one second, so never send them one by one. If the z did not go out, press z by hand.
 7. The keys it uses: j k arrows Enter o Escape u, x x, s s, e z. Never d # ! m l v b. It stops by itself at the first surprise and says which.
 8. hammer.report(): what was done, ms from key to the first changed frame (middle/longest), what the eyes saw, whether the list is as at the start.
 9. hammer.halt() stops it. New mail that comes in stops it too ("mail in our list changed"): start again with another seed.
10. At the end look yourself: the list as before, nothing ticked, no star too many. It holds nothing back and tells nobody: all of it is in this page. */
(() => {
  const E = window.__eyes;
  E.live = true;
  const TIGHT = 3000;
  const state = { on: false, may: new Set(), open: new Set(), given: [], wait: null, plan: [], left: 0, steps: [], stop: null, seen: 0, roll: null, opened: new Set(), pairs: new Set() };
  const dice = (seed) => { let a = seed * 2654435761; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  /** Everything about the mail in our list that a key could change: which rows, in which order, unread, star, tick. */
  const rows = () => [...document.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => [r.getAttribute('data-tidings-row'), r.classList.contains('zE') ? 'u' : 'r', r.querySelector('.T-KT')?.classList.contains('aXw') ? '-' : '*', r.classList.contains('x7') ? 'x' : ''].join(' '));
  const is = () => ({ ...E.now(), all: rows(), address: location.hash });
  const at = (s) => s.rows.indexOf(s.cursor);
  const idle = (s) => s.stage === 'list' || s.stage === 'list-split';
  const halt = (why, detail) => { state.on = false; state.stop = { why, detail, after: state.steps.length }; return { stop: why, detail }; };
  /** The rows, but for whether those are read that were opened in this run: Gmail says of them when it likes that they are. */
  const known = (s) => s.all.map((r) => (state.opened.has(r.split(' ')[0]) ? r.replace(/ [ur] /, ' ') : r));
  /** What was sent, and what must be so once it has settled: null when it is, or words. `soon`: not so yet, but it may come. */
  const JUDGE = {
    steps: (a, b, keys) => { const by = keys.reduce((n, k) => n + (/^(j|ArrowDown)$/.test(k) ? 1 : -1), 0); let to = at(a); for (const k of keys) to = Math.max(0, Math.min(a.rows.length - 1, to + (/^(j|ArrowDown)$/.test(k) ? 1 : -1))); return at(b) === to ? null : `the cursor is on row ${at(b) + 1} and should be on ${to + 1} (${by})`; },
    open: (a, b) => (b.email === a.cursor ? null : `the email up is ${b.email}, asked for was ${a.cursor}`),
    next: (a, b, keys) => { const to = a.rows[at(a) + (/^(j|ArrowDown)$/.test(keys[0]) ? 1 : -1)]; return b.email === to && b.cursor === to ? null : `the email up is ${b.email}, the cursor on ${b.cursor}, both should be ${to}`; },
    close: (a, b) => (idle(b) && b.email === null && b.cursor === a.cursor ? null : `${b.stage}, the cursor on ${b.cursor}, was on ${a.cursor}`),
    pair: (a, b) => (b.cursor === a.cursor && known(b).join() === known(a).join() ? null : `the list is not as before: ${b.all.filter((r) => !a.all.includes(r)).concat(a.all.filter((r) => !b.all.includes(r)).map((r) => 'gone ' + r)).slice(0, 4).join('; ') || 'another order or cursor'}`),
  };
  /** The mail as the user has it now, but for what reading an email changes by itself. */
  const same = (a, b) => { const plain = (s) => s.all.map((r) => r.replace(/ [ur] /, ' ')); return plain(a).join() === plain(b).join(); };

  const choose = (s) => {
    const some = (xs) => xs[Math.floor(state.roll() * xs.length)];
    const mine = state.may.has(s.cursor);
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
    start(ids, { seed = 1, keys = 200, open = [] } = {}) {
      const s = is();
      if (!idle(s) || s.panel || s.picker || s.menus || s.picked.length || !s.rows.length) return halt('not at rest: our list has to be on show with the keys, nothing ticked, nothing open', s);
      const may = ids.filter((id) => s.rows.includes(id));
      if (!may.length) return halt('none of these conversations is in our list', ids);
      Object.assign(state, { on: true, may: new Set(may), open: new Set([...may, ...open]), roll: dice(seed), left: keys, stop: null, wait: null, steps: [], seen: E.log.faults.length, first: s });
      return { ready: true, may: may.length, rows: s.rows.length, next: 'hammer.next()' };
    },
    /** What to do now: { send, tool } keys to send at once; { wait } ms and ask again; { stop } or { done }: nothing more. */
    next() {
      if (!state.on) return { stop: state.stop ?? 'not begun: hammer.start([ids])' };
      const s = is();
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
        const wrong = JUDGE[w.what](w.was, s, w.keys) ?? (same(w.was, s) ? null : 'mail in our list changed that no key was about (new mail coming in counts too)');
        if (wrong) {
          // (Gmail may take its time over an email, and over nothing else.)
          if (since < (w.what === 'open' || w.what === 'next' ? TIGHT : 1200)) return { wait: 300 };
          return halt(wrong, { asked: w.keys, was: { ...w.was, all: undefined, rows: undefined }, is: { ...s, all: undefined, rows: undefined } });
        }
        state.steps.push({ what: w.what, keys: w.keys.join(' '), on: w.was.cursor, ms: E.log.keys.slice(w.from).map((k) => k.took), settled: Math.round(since) });
        if (s.email !== null) state.opened.add(s.email);
        // (Two keys that cancel out, in one frame: nothing is seen of them, and the next change is not theirs.)
        if (w.what === 'pair') w.keys.forEach((_, i) => state.pairs.add(w.from + i));
        state.wait = null;
        state.left -= w.keys.length;
      }
      if (state.left <= 0 && s.email === null) {
        state.on = false;
        return { done: true, report: 'hammer.report()' };
      }
      if (s.menus || s.picker || s.panel || s.picked.length || !(idle(s) || s.email !== null)) return halt('something is open or ticked that nobody asked for', { ...s, all: undefined, rows: undefined });
      if (s.focus !== 'BODY' && /INPUT|TEXTAREA/.test(s.focus)) return halt('the focus is in a field', s.focus);
      const [what, keys] = choose(s);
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
        listAsAtTheStart: state.first ? same(state.first, s) : null, pairs: state.steps.filter((x) => x.what === 'pair').length, last: state.steps.slice(-15),
      };
    },
    halt: () => halt('stopped by hand', null),
  };
  return 'ready: hammer.start([ids], { seed: 1, keys: 200 })';
})()

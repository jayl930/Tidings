// Someone who looks at every frame a tab paints, for a long run of keys (e2e/v2-hammer.mjs): what is on show, whether it
// is whole, whether it moves without a reason, and how long each key took to show something.
//
// It runs in the page. A frame is read right before the browser paints it, when all that was to run for it has run: an
// element of ours, out of everybody's sight in a closed shadow root, changes its size in every frame, and a
// ResizeObserver hears of that after the page was laid out. What it reads is therefore what is painted, and reading it
// costs no layout of its own. (Its own time stands in the report: below 1 ms a frame.)
//
// What a frame says of itself is not all: a row the browser leaves undrawn looks the same to the page. Rows in sight are
// asked for that too (checkVisibility); the pictures themselves are read by e2e/v2-frames.mjs.
//
// Each thing that is wrong is written down once for as long as it lasts: what, from when, how long, after which key.

/** Put into the page before anything of it runs (page.addInitScript). */
export function eyes() {
  if (window.__eyes || window.top !== window) return;
  const ID = 'data-tidings-row';
  /** Longer than this after the last key the cursor is in sight. */
  const SETTLED = 300;
  /** Nobody touched anything for so long: nothing scrolls any more. */
  const QUIET = 700;
  // (Not there yet when this begins.)
  const word = (name) => document.documentElement?.getAttribute(name) ?? null;
  const log = { faults: [], keys: [], frames: 0, cost: 0, gaps: [], panes: [] };
  const seen = (el) => !!el && el.getClientRects().length > 0 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const idOf = (row) => row?.getAttribute(ID) ?? null;
  const panelRoot = () => document.getElementById('tidings-panel')?.shadowRoot;
  const lit = () => panelRoot()?.querySelector('.bun.on')?.getAttribute('data-key') ?? null;
  /** The bundle that is lit is the first or the last there is, or both: a key that goes further does nothing. */
  const end = () => {
    const all = [...(panelRoot()?.querySelectorAll('.bun[data-key]') ?? [])];
    const on = all.findIndex((b) => b.classList.contains('on'));
    return [on === 0 ? 'first' : '', on >= 0 && on === all.length - 1 ? 'last' : ''].join(' ').trim();
  };
  const inPanel = () => !!panelRoot()?.querySelector('aside.focused');
  const title = () => document.querySelector('#tidings-list > .tidings-head')?.shadowRoot?.querySelector('h1')?.textContent ?? null;
  const reader = () => document.querySelector('div.nH.bkK div[role="main"] h2.hP');
  const menus = () => [...document.querySelectorAll('div.J-M')].filter(seen);

  /** How things stand for a key: where the keys are, and which mail they are about. */
  const now = () => {
    const rows = [...document.querySelectorAll(`#tidings-list [${ID}]`)];
    const stage = word('data-tidings-stage');
    return {
      stage,
      rows: rows.map(idOf),
      cursor: idOf(rows.find((r) => r.classList.contains('btb'))),
      picked: rows.filter((r) => r.classList.contains('x7')).map(idOf),
      email: /^read/.test(stage ?? '') ? (reader()?.getAttribute('data-thread-perm-id') ?? null) : null,
      panel: inPanel(),
      lit: lit(),
      end: end(),
      title: title(),
      picker: !!document.getElementById('tidings-picker'),
      menus: menus().length,
      focus: document.activeElement?.tagName ?? null,
      gmail: `Gmail at ${location.hash}${window.gmail ? `, ${window.gmail.onShow} on show, ${window.gmail.opened}` : ''}`,
    };
  };

  /** How many motions have begun so far. */
  let motions = 0;
  const known = new WeakSet();
  /** What a key can change of what is in sight, as one string. */
  const sign = () => {
    const rows = [...document.querySelectorAll(`#tidings-list [${ID}]`)];
    const scroller = document.querySelector('#tidings-list .tf');
    const pane = document.querySelector('div.nH.bkK div.Tm');
    const at = rows.find((r) => r.classList.contains('btb'));
    const picker = document.getElementById('tidings-picker');
    return [
      word('data-tidings-stage'),
      word('data-tidings-panel'),
      title(),
      lit(),
      inPanel(),
      idOf(at),
      rows.length,
      idOf(rows[0]),
      rows.filter((r) => r.classList.contains('x7')).length,
      rows.filter((r) => r.classList.contains('zE')).length,
      document.querySelectorAll(`#tidings-list [${ID}] .T-KT.aXw`).length,
      document.querySelectorAll(`#tidings-list [${ID}] .at`).length,
      reader()?.getAttribute('data-thread-perm-id'),
      reader()?.parentElement?.parentElement?.textContent,
      Math.round(scroller?.scrollTop ?? 0),
      Math.round(pane?.scrollTop ?? 0),
      picker ? (picker.shadowRoot ?? picker).textContent + ((picker.shadowRoot ?? picker).querySelector('input')?.value ?? '') + ((picker.shadowRoot ?? picker).innerHTML?.length ?? 0) : null,
      menus().length,
      panelRoot()?.querySelectorAll('.bun').length,
      document.querySelector('div.b8.UC.bAp .bAq')?.textContent,
      document.querySelector('[data-tidings-notice]')?.textContent,
      // (At the first or the last email a key gives a small bounce, and that is all it does.)
      motions,
    ].join('|');
  };

  // ---- the keys ----
  let last = -1e9;
  /** The last thing the user did of any kind. */
  let touched = -1e9;
  /** The user has scrolled our list by themselves: Space pages down in it, as in any page. The cursor may be out of sight until it has been back, or until a key that goes from row to row. */
  let wandered = false;
  /** The keys whose first change is still to come. */
  let open = [];
  const key = (e) => {
    // (Not the keys the engine presses for Gmail.)
    if (!e.isTrusted) return;
    if (window.__eyes.live) due.shift();
    const k = { n: log.keys.length, key: e.key, again: e.repeat, at: e.timeStamp, heard: performance.now(), was: now(), took: null };
    last = touched = k.heard;
    if (e.key === ' ' && !k.was.email && !k.was.picker) wandered = true;
    if (/^(j|k|ArrowDown|ArrowUp)$/.test(e.key) && !k.was.panel) wandered = false;
    log.keys.push(k);
    open.push({ at: k.at, k, sign: sign() });
  };
  addEventListener('keydown', key, true);
  // Begun in a page that is there already (the live check), it hears no key our own code takes: that listens first. The
  // browser counts them all the same. Which key it was is said by whoever has it sent (`due`).
  const counted = () => performance.eventCounts?.get('keydown') ?? 0;
  const before = counted();
  const due = [];
  let signed = null;
  const unheard = (t) => {
    for (let n = counted() - before - log.keys.length; n > 0; n--) {
      const k = { n: log.keys.length, key: due.shift() ?? '?', again: false, at: was?.t ?? t, heard: t, was: null, took: null };
      last = touched = t;
      log.keys.push(k);
      open.push({ at: k.at, k, sign: signed });
    }
  };
  for (const type of ['mousedown', 'mouseup', 'wheel']) addEventListener(type, () => (touched = performance.now()), { capture: true, passive: true });

  // ---- what is wrong, for as long as it lasts ----
  const lasting = new Map();
  const wrong = (what, detail, t) => {
    const f = lasting.get(what);
    if (f) return void ((f.to = t), (f.frames += 1), (f.on = log.frames));
    const one = { what, detail, from: t, to: t, frames: 1, after: log.keys.at(-1)?.n ?? null, keys: log.keys.slice(-6).map((k) => k.key).join(' '), since: Math.round(t - last), on: log.frames };
    lasting.set(what, one);
    log.faults.push(one);
  };

  /** What stands in front at a point of the window. */
  const at = (x, y) => {
    const el = document.elementFromPoint(x, y);
    if (!el) return 'nothing';
    if (el.closest('#tidings-picker')) return 'picker';
    if (el.closest('div.J-M')) return 'menu';
    if (el.closest('#tidings-list')) return 'ours';
    if (el.closest('#tidings-panel')) return 'panel';
    if (el.closest('#tidings-pane, #tidings-divide')) return 'pane';
    if (el.closest('div.nH.bkK')) return el.closest('tr.zA') ? "Gmail's rows" : el.closest('div.aeF, div.fake-top, div.a3s') && reader() ? 'email' : 'card';
    return 'around';
  };
  /** How high the parts of our list are, for whoever looks for what pushed the rows. */
  const parts = (host) => [...host.children].map((c) => `${c.className.split(' ')[0]} ${Math.round(c.getBoundingClientRect().height)}`).join(', ');
  /** Every conversation our list had so far. */
  const met = new Set();
  let was = null;
  let noEmail = null;
  let begun = false;
  const look = () => {
    const t0 = performance.now();
    log.frames++;
    // (First of all: what this frame shows may be the work of a key that is not in the log yet.)
    if (window.__eyes.live) unheard(t0);
    const stage = word('data-tidings-stage');
    if (was && t0 - was.t > 40) log.gaps.push(Math.round(t0 - was.t));
    if (stage && stage !== 'boot' && document.querySelector(`#tidings-list [${ID}]`)) begun = true;
    if (!begun) return;
    const host = document.getElementById('tidings-list');
    const scroller = host?.querySelector('.tf');
    const panel = document.getElementById('tidings-panel');
    const rows = [...host.querySelectorAll(`[${ID}]`)];
    const box = scroller?.getBoundingClientRect();
    const ours = /^(list|list-split|read-split)$/.test(stage) && seen(host);
    // (Only motions a script began: those of the browser's own, on a style, go on their own.)
    const moves = document.getAnimations().filter((a) => a.constructor.name === 'Animation' && a.timeline === document.timeline && a.playState === 'running');
    for (const a of moves) if (!known.has(a)) known.add(a), motions++;
    const gmail = window.gmail;

    // What is in front, at points all over the part right of the panel.
    const left = panel?.getBoundingClientRect().right ?? 0;
    const found = new Set();
    for (const x of [0.1, 0.3, 0.55, 0.8].map((p) => left + (innerWidth - 56 - left) * p)) for (const y of [150, 260, 380, 500, 640]) found.add(at(x, y));
    const over = found.has('picker') || found.has('menu');
    const theirs = stage === 'native' && (gmail?.onShow === 'other' || !rows.length);
    if (found.has("Gmail's rows") && !theirs) wrong(found.has('ours') ? "Gmail's own list beside ours" : "Gmail's own list", `${stage}${document.getElementById('tidings-email-still') ? ' with a picture' : ''}, ${location.hash}: ${[...found].join()}`, t0);
    if (!found.has('ours') && !found.has('email') && !found.has("Gmail's rows") && !over && !theirs) wrong('no list and no email', `${stage}: ${[...found].join()}`, t0);

    // Our list is whole.
    const scrollable = scroller && scroller.scrollHeight - scroller.clientHeight;
    if (ours && rows.length && box.height > 0) {
      const inside = rows.map((r) => [r, r.getBoundingClientRect()]).filter(([, r]) => r.bottom > box.top + 1 && r.top < box.top + scroller.clientHeight - 1);
      const undrawn = inside.filter(([r]) => !r.firstElementChild?.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true }));
      if (undrawn.length) wrong('a row in sight that is not drawn', undrawn.map(([r]) => idOf(r)).slice(0, 3).join(), t0);
      const covered = inside.reduce((sum, [, r]) => sum + Math.min(r.bottom, box.top + scroller.clientHeight) - Math.max(r.top, box.top), 0);
      if (!inside.length) wrong('our list without a row in sight', `${rows.length} rows, scrolled to ${Math.round(scroller.scrollTop)}`, t0);
      else if (scrollable > 200 && covered < scroller.clientHeight * 0.5 && !moves.length) wrong('our list with a hole in it', `${Math.round(covered)} of ${scroller.clientHeight} px`, t0);
      // The cursor.
      const cur = rows.find((r) => r.classList.contains('btb'));
      if (!inPanel() && !cur && !over) wrong('no cursor in our list', `${rows.length} rows`, t0);
      if (cur && t0 - last > SETTLED && t0 - touched > SETTLED) {
        const c = cur.getBoundingClientRect();
        // (A row cut by a hair is in sight: rows stand at parts of a pixel, and the wheel stops anywhere. While the page
        // glides over because an email is up now, which can be some time after the key, the rows are on their way too.)
        const cut = moves.some((a) => a.effect?.target?.id === 'tidings-list') ? c.height / 2 : 4;
        const out = c.bottom > box.top + scroller.clientHeight + cut || c.top < box.top - cut;
        if (!out) wandered = false;
        else if (!wandered) wrong('the cursor out of sight', `${idOf(cur)} at ${Math.round(c.top - box.top)} of ${scroller.clientHeight}, scrolled to ${Math.round(scroller.scrollTop)}, ${parts(host)}`, t0);
      }
      // (Mail nobody has seen before came in between the first row in sight and that of the cursor: this one is what the
      // user is at, and stays where it is. What stands over the new mail makes room for it: lib/screen/still.ts, heldBy.)
      const its = cur && [idOf(cur), cur.getBoundingClientRect().top];
      const held = !!its && was?.its?.[0] === its[0] && Math.abs(was.its[1] - its[1]) <= 1 && its[1] >= box.top && rows.slice(0, rows.indexOf(cur)).some((r) => !met.has(idOf(r)));
      look.its = its;
      if (!held && was?.ours && was.title === title() && was.first === idOf(rows[0]) && was.stage === stage && Math.abs(scroller.scrollTop - was.scroll) > 1 && t0 - touched > QUIET) wrong('our list scrolls by itself', `from ${Math.round(was.scroll)} to ${Math.round(scroller.scrollTop)}`, t0);
      // A row that stands still for the user jumps: the first one in sight is somewhere else than a frame ago, nothing moves and nobody did anything.
      // (Not where mail came in over it, that nobody has seen before: as in Gmail its row is there all at once.)
      const top = inside[0];
      if (!held && was?.top && top && t0 - touched > QUIET && !moves.length && was.stage === stage) {
        const it = rows.find((r) => idOf(r) === was.top[0]);
        const y = it?.getBoundingClientRect().top;
        const news = rows.slice(0, Math.max(0, rows.indexOf(it))).filter((r) => !met.has(idOf(r))).reduce((sum, r) => sum + r.getBoundingClientRect().height, 0);
        if (it && Math.abs(y - news - was.top[1]) > 1) wrong('our rows jump by themselves', `${title()}: ${was.top[0]} from ${Math.round(was.top[1])} to ${Math.round(y)}, first row ${was.first} and then ${idOf(rows[0])}, ${was.rows} rows and then ${rows.length}, scrolled to ${Math.round(was.scroll)} and then ${Math.round(scroller.scrollTop)}, ${was.parts} and then ${parts(host)}`, t0);
      }
      for (const r of rows) met.add(idOf(r));
      look.top = top ? [idOf(top[0]), top[1].top] : null;
    } else look.top = look.its = null;

    // An email is asked for or is on show: how long the place for it has nothing in it.
    const up = reader();
    const email = document.querySelector('div.nH.bkK div.Tm > div.aeF');
    // (Or a still picture of it, while Gmail is at another one: lib/engine/emailStill.ts.)
    const shows = seen(document.getElementById('tidings-email-still')) || (up && seen(up) && (!email || +getComputedStyle(email).opacity > 0.02));
    // (Whoever wants to know more of each frame than what is wrong with it: e2e/live/keys.js, e2e/lib/trips.mjs.)
    window.__eyes.each?.(t0, { stage, email: up && seen(up) ? up.getAttribute('data-thread-perm-id') : null, picture: seen(document.getElementById('tidings-email-still')), shows });
    if (/^read/.test(stage) && !shows) {
      // (What stands there all the same, out of sight: an email that is about to fade in, or none.)
      const holds = `${up ? up.getAttribute('data-thread-perm-id') : 'no email'}${email && up ? `, seen ${(+getComputedStyle(email).opacity).toFixed(2)}` : ''}`;
      if (noEmail && noEmail.holds.at(-1)?.[0] !== holds) noEmail.holds.push([holds, Math.round(t0 - noEmail.from)]);
      noEmail ??= { from: t0, there: null, holds: [[holds, 0]], before: was?.stage, since: Math.round(t0 - last), after: log.keys.at(-1)?.n ?? null };
      // (How long Gmail takes for an email is its own affair: what counts is from when it has the one the cursor is on.)
      const wanted = idOf(rows.find((r) => r.classList.contains('btb')));
      if (up && up.getAttribute('data-thread-perm-id') === wanted) noEmail.there ??= t0;
      else noEmail.there = null;
      if (noEmail.there !== null && t0 - noEmail.there > 350) wrong('an email that Gmail has and nobody sees', `${stage}, ${wanted}`, t0);
      if (t0 - noEmail.from > 3000) wrong('an empty place for the email', stage, t0);
    } else if (noEmail) {
      log.panes.push({ ms: Math.round(t0 - noEmail.from), after: noEmail.after, holds: noEmail.holds, before: noEmail.before, since: noEmail.since });
      noEmail = null;
    }

    // The panel takes its width in one step, and what stands beside it glides there.
    const width = panel ? Math.round(panel.getBoundingClientRect().width) : 0;
    // (Folded by its key it changes its width by its own style sheet, a little in every frame.)
    const folds = panel && document.getAnimations().some((a) => a.effect?.target === panel && a.playState === 'running');
    // (By 1px: the last bit of such a motion. By more, where a busy machine painted nothing until it was over.)
    const ended = was?.folds && t0 - was.t > 40;
    if (was && was.width && Math.abs(width - was.width) > 2 && !folds && !ended && !moves.some((a) => a.effect?.target?.matches?.('#tidings-list, div.nH.bkK, [data-tidings-glides]'))) wrong('the panel jumps in width', `${was.width} to ${width}, ${was.stage} to ${stage}`, t0);
    if (!width && !theirs) wrong('no panel', stage, t0);

    // A menu of Gmail's stands at a place that is its own.
    for (const m of menus()) {
      const r = m.getBoundingClientRect();
      if (r.left < left - 40 || r.top < 60 || r.bottom > innerHeight + 1) wrong('a menu at a place that is not its own', [r.left, r.top, r.width, r.height].map(Math.round).join(), t0);
    }
    const words = document.querySelector('[data-tidings-notice]')?.textContent;
    if (words) wrong(`a notice of ours: ${words}`, `${title()}, ${rows.filter((r) => r.classList.contains('x7')).map(idOf).join(' ')}`, t0);

    // What the keys changed.
    if (window.__eyes.live) signed = sign();
    if (open.length) {
      const is = sign();
      for (const o of open) if (o.k.took === null && is !== o.sign) o.k.took = Math.round(t0 - o.at);
      open = open.filter((o) => o.k.took === null && t0 - o.at < 1000);
    }
    was = { t: t0, stage, ours, title: title(), first: idOf(rows[0]), rows: rows.length, parts: parts(host), scroll: scroller?.scrollTop ?? 0, width, folds, top: look.top, its: look.its };
    for (const [what, f] of lasting) if (f.on !== log.frames) lasting.delete(what);
    log.cost += performance.now() - t0;
  };

  // ---- the frames ----
  const beat = document.createElement('div');
  beat.style.cssText = 'position: fixed; top: 0; left: 0; width: 0; height: 0; overflow: hidden; pointer-events: none;';
  const inner = document.createElement('i');
  inner.style.cssText = 'display: block; width: 1px; height: 1px;';
  const deep = document.createElement('i');
  deep.style.cssText = 'display: block; width: 1px; height: 1px;';
  inner.append(document.createElement('b'));
  inner.firstChild.append(deep);
  beat.attachShadow({ mode: 'closed' }).append(inner);
  let n = 0;
  const flip = (el) => void (el.style.width = `${1 + n}px`);
  // (Our list hears of its own width in the same way, and is scrolled to its cursor then: that is to be done as well. An
  // element further down that changes in the first round is told of in a second one, in the same frame.)
  new ResizeObserver(() => flip(deep)).observe(inner);
  new ResizeObserver(() => look()).observe(deep);
  const tick = () => {
    if (!beat.isConnected) document.documentElement.append(beat);
    n = (n + 1) % 2;
    flip(inner);
    requestAnimationFrame(tick);
  };
  // What the keys cost the page, by the browser's own reckoning: from the key to the frame painted after it.
  log.events = [];
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (e.name === 'keydown') log.events.push({ at: e.startTime, ms: e.duration, work: Math.round(e.processingEnd - e.processingStart) });
    }).observe({ type: 'event', durationThreshold: 16, buffered: false });
  } catch {}
  window.__eyes = { log, now, due, live: false, wrong };
  const start = () => (document.body ? tick() : requestAnimationFrame(start));
  requestAnimationFrame(start);
}

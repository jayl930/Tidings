// What stands in the place of the email beside our list, in every frame the tab paints: an email, a still picture of one,
// or nothing, how much is seen of it, and which email the cursor and Gmail's address are at by then. For what is seen in
// the middle of something (e2e/v2-trip-key.mjs): each stretch in which nothing of that changes is one line.
// An email whose motion the browser has yet to begin ("about to come in") is not nothing: it stands there, its first frame
// is one in which nothing is seen of it, and the browser shows that one until it is ready. That is one frame on a machine
// that is quick, two with its CPU slowed down 6 times, and was three (50 ms) on GitHub's, 2026-12-27.

/** Gmail's own times, as they were measured live (rounds 13 to 23), for the page of the stand-in (lib/fakepage/page.ts). */
export const REAL = { againAfter: 125, newAfter: [500, 600], onAfter: [300, 500], allAfter: [220, 270], noticeMs: [60, 180], moves: true };
/** Gmail takes them from here on. */
export const asReal = (page, more = {}) => page.evaluate((how) => void Object.assign(window.gmail, how), { ...REAL, ...more });

/** From here on every frame is looked at. `ms` counts from the next key or press of the mouse (`from`), or else from now. */
export const film = (page) =>
  page.evaluate(() => {
    const me = (window.__pane = { from: performance.now(), said: [], on: true });
    // What the page itself was busy with for longer than 50 ms. A gap between two frames without one of these is the machine's.
    me.busy = [];
    new PerformanceObserver((l) => me.busy.push(...l.getEntries().map((e) => [e.startTime, e.startTime + e.duration]))).observe({ type: 'longtask' });
    const n = (id) => (id ? Number(id.slice(9)) - 1000 : null);
    const hand = (e) => void (e.isTrusted && !me.key && ((me.key = true), (me.from = performance.now())));
    for (const type of ['keydown', 'mousedown']) addEventListener(type, hand, { capture: true });
    const byName = (words) => n([...window.gmail.box.values()].find((f) => f.subject === words)?.id);
    // (By the turning part of it: that is what fades.)
    const seen = (card) => {
      const text = card?.querySelector('div.a3s');
      if (!text?.checkVisibility({ visibilityProperty: true })) return 0;
      let all = 1;
      for (let el = text; el && el !== document.body; el = el.parentElement) all *= Number(getComputedStyle(el).opacity);
      return all;
    };
    /** The motion it comes in with was asked for, and the browser has not begun it. */
    const begins = (card) => {
      for (let el = card?.querySelector('div.a3s'); el && el !== document.body; el = el.parentElement) if (el.getAnimations().some((a) => a.pending)) return true;
      return false;
    };
    const look = () => {
      if (!me.on) return;
      const t = performance.now();
      const still = document.getElementById('tidings-email-still');
      const own = document.querySelector('div.nH.bkK div[role="main"] h2.hP');
      const pic = seen(still);
      const its = own?.closest('div.nH.bkK > div.nH');
      const up = its ? seen(its) : 0;
      const as = (what, id, much) => (much < 0.03 ? 'nothing' : `${what} ${id}${much < 0.97 ? (Math.abs(much - 0.4) < 0.02 ? ', pale' : ', fading') : ''}`);
      const pane = still ? as('picture', byName(still.querySelector('h2.hP')?.textContent), pic) : up < 0.03 && begins(its) ? `email ${n(own.getAttribute('data-thread-perm-id'))}, about to come in` : as('email', n(own?.getAttribute('data-thread-perm-id')), up);
      const row = document.querySelector('#tidings-list [data-tidings-row].btb');
      const stage = document.documentElement.getAttribute('data-tidings-stage');
      // What is in front where the email has its text: a row of a list that has the whole width, the text, or nothing.
      const el = document.elementFromPoint(innerWidth * 0.75, innerHeight * 0.6);
      const front = el?.closest('tr.zA, [data-tidings-row]') ? 'list' : pane !== 'nothing' && (still ? still.contains(el) || !el?.closest('#tidings-list') : !!el?.closest('div.a3s')) ? 'text' : 'nothing';
      const now = { pane, front, cursor: n(row?.getAttribute('data-tidings-row')), stage, address: location.hash.slice(1).replace(/\/(.+)/, (x, at) => '/' + (n([...window.gmail.box.keys()].find((id) => window.inAddress(id) === at)) ?? at)) };
      const was = me.said.at(-1);
      if (was && JSON.stringify(was.now) === JSON.stringify(now)) (was.to = t), was.frames++;
      else me.said.push({ from: t, to: t, frames: 1, now });
      requestAnimationFrame(look);
    };
    look();
  });

/** What was seen since `film`: [from ms, ms, what is in the place, cursor, address, stage]. `busy`: ms of that in which the page was at work for more than 50 ms on end. */
export const seen = async (page) => {
  const all = await page.evaluate(() => ((window.__pane.on = false), { from: window.__pane.from, said: window.__pane.said, busy: window.__pane.busy }));
  return all.said.map(({ from, frames, now }, i) => {
    const to = all.said[i + 1]?.from ?? from + 16;
    const busy = all.busy.reduce((ms, [a, b]) => ms + Math.max(0, Math.min(b, to) - Math.max(a, from)), 0);
    return { at: Math.round(from - all.from), ms: Math.round(to - from), frames, busy: Math.round(busy), ...now };
  });
};

/**
 * How long one of these lines was on show as a user sees it, ms: a frame of it is 17 ms, and what the page itself held up
 * counts. By the clock alone the machine counts too, where it stood still with the page not at work: 27 frames took 606 ms
 * on GitHub's, 2026-12-31, and one or two of them 473 ms, 2026-12-27. (Never more than the clock says.)
 */
export const drawn = (l) => Math.min(l.ms, l.frames * 17 + l.busy);
/** The same from the key or the press to this line. (The line the key came in had begun before it.) */
export const drawnUntil = (all, line) => all.slice(0, all.indexOf(line)).reduce((ms, l) => ms + Math.max(0, Math.min(l.at + l.ms, drawn(l))), 0);

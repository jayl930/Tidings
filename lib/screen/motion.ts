/**
 * The motion of our list: a row that leaves fades aside while the rows
 * below it glide up over its place, and a row that comes back makes room
 * for itself the same way. It is the motion of the structure in use, copied
 * with its numbers (lib/keys/rowOut.ts, lib/gmail-dom/rowGlide.ts), the same
 * for the wide rows and for the narrow ones beside an email: only how high a
 * row is differs.
 *
 * Here is the reckoning alone: which rows move from where to where, since
 * when, and what a change in the middle of a motion makes of it. Nothing
 * here knows the page (lib/engine/slides.ts puts it there) and time comes
 * from the clock that is handed in, so all of it can be tried without a
 * browser.
 *
 * - Our list itself never waits for a motion: its rows stand at once where
 *   they end up, and a motion only shows them from somewhere else for a
 *   moment. So the keys, the cursor and the scrolling go by the list as it
 *   is, and once a motion is over nothing of it has to be put right.
 * - Where each thing stood before a change and where it stands after it is
 *   handed in (lib/engine/places.ts counts it). Only what is in sight before
 *   or after the change, and a few rows around that, takes part.
 * - What stands in our list are its rows and, where they stand in cards
 *   (Home), the cards: a card's heading, and its lower edge. Those glide,
 *   leave and come back as a row does. So the cards below close up with
 *   their rows, a card is as high at any moment as its rows show, and the
 *   last row of a card takes it along.
 * - A change in the middle of a motion: a row goes on from where it shows at
 *   that moment to its new place. A row the change does not touch goes on as
 *   it was, and so does one that is leaving. One that comes back while it is
 *   still leaving (z right after e) turns round where it shows, as much of
 *   it as shows: it does not go first and then come in.
 * - A motion counts from the first frame painted of it, not from the key:
 *   Gmail holds the page up for a moment after most keys, and a motion
 *   counted from the key would be half over when it first shows. On a slow
 *   machine the browser begins later still than the page hears of that frame:
 *   up to 67ms (2026-12-28, a processor slowed down eightfold). So before
 *   anything is let go of, whoever shows it writes down when it really began:
 *   counted from the page's word it was taken off the page at 133 to 167 of its
 *   200ms, and the rows jumped the last 2 to 11px. Where the browser has not
 *   begun it at all by then (the page was held up for longer than it takes),
 *   it counts from the next frame: it was gone at once, 94px from its end.
 */
import type { ThreadId } from '../core/types';
import type { Spot } from '../engine/places';

/** A row that leaves has faded by then, going aside a little longer. */
export const LEAVE_FADE = { ms: 160, delay: 0, curve: 'ease' };
export const LEAVE_ASIDE = { ms: 240, delay: 0, curve: 'cubic-bezier(.3,0,.8,.15)' };
/** How far aside it goes, to the right, px. */
export const ASIDE = 32;
/** The rows below set off while the row is still fading: one motion, not two. */
export const CLOSE = { ms: 200, delay: 50, curve: 'cubic-bezier(.2,0,0,1)' };
/** The rows below a row that comes back make room at once, and the row comes in a little after. */
export const ROOM = { ms: 200, delay: 0, curve: 'cubic-bezier(.2,0,0,1)' };
export const BACK = { ms: 240, delay: 60, curve: 'cubic-bezier(.2,0,0,1)' };

/** More rows than this leaving and coming back at once: the list just shows as it is. */
export const MOST = 6;
/** How many rows beyond the ones in sight take part, above and below. */
const AROUND = 3;
/** With no frame painted for this long (a tab nobody looks at), a motion counts from then. */
export const NO_FRAME_MS = 500;
/** What is set off now is painted this much later at the most: by then a row that is moving has come that much further. */
const FRAME_MS = 16;
/** The browser is given this much longer to be done than it takes. */
const SLACK_MS = 40;

/** One thing about a row that changes over time: how far down (px) or aside (px) from its place it shows, or how much of it. */
export interface Act {
  what: 'down' | 'aside' | 'seen';
  from: number;
  to: number;
  ms: number;
  delay: number;
  curve: string;
  /** When its first frame was painted, as far as is known. Null: none was yet. */
  at: number | null;
}

/** A row in motion. */
export interface Mover {
  acts: Act[];
}

/** Something that is leaving: it is not in our list any more, and shows where it stood, `top` px down the list. */
export interface Leaver extends Mover {
  top: number;
}

/** Time, as the motion needs it: the engine's door to it (lib/engine/env.ts). */
export interface Clock {
  now(): number;
  after(ms: number, fn: () => void): () => void;
  frame(fn: (at: number) => void): () => void;
}

/** What a change did to our list. */
export interface Change {
  /** What stood in our list before the change, and what stands in it after it: each row by its conversation, and the parts of the cards. */
  before: ReadonlyMap<string, Spot>;
  after: ReadonlyMap<string, Spot>;
  /** How high a row is, and the part of our list in sight, px. */
  high: number;
  sight: number;
  /** How far our list was scrolled before the change, and how far it is after it (a shorter list may not go as far). */
  was: number;
  scroll: number;
  /** How the rows glide, where they do not make room for one or close up over one. */
  how?: { ms: number; delay: number; curve: string };
}

/**
 * What a change from `before` to `after` is, when it is one that moves: a
 * few rows left, or came back, and the rest is as it was. Null: anything
 * else. `gone`: the rows that left our list some time before. A row that is
 * new in it and is none of those is new mail, which just stands there.
 */
export function leftOrBack(before: readonly ThreadId[], after: readonly ThreadId[], gone: ReadonlySet<ThreadId>): { out: ThreadId[]; back: ThreadId[] } | null {
  if (!before.length) return null;
  const had = new Set(before);
  const has = new Set(after);
  const out = before.filter((id) => !has.has(id));
  const back = after.filter((id) => !had.has(id));
  const n = out.length + back.length;
  if (!n || n > MOST || back.some((id) => !gone.has(id))) return null;
  const stayed = after.filter((id) => had.has(id));
  return before.filter((id) => has.has(id)).every((id, i) => id === stayed[i]) ? { out, back } : null;
}

/** The four numbers of a curve, as the browser reads its name. */
const POINTS: Record<string, readonly number[]> = { ease: [0.25, 0.1, 0.25, 1] };
const pointsOf = (curve: string): readonly number[] => (POINTS[curve] ??= curve.slice(curve.indexOf('(') + 1, -1).split(',').map(Number));

/** How far a curve has come after `x` of its time (both 0 to 1): everything that moves can be met halfway. */
function eased(curve: string, x: number): number {
  const [x1, y1, x2, y2] = pointsOf(curve) as [number, number, number, number];
  const at = (t: number, a: number, b: number): number => 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t;
  let low = 0;
  let high = 1;
  let t = x;
  for (let i = 0; i < 24; i++) {
    t = (low + high) / 2;
    if (at(t, x1, x2) < x) low = t;
    else high = t;
  }
  return at(t, y1, y2);
}

/** Where an act has come to. */
export function shown(a: Act, now: number): number {
  const x = a.at === null ? 0 : (now - a.at - a.delay) / a.ms;
  return x <= 0 ? a.from : x >= 1 ? a.to : a.from + (a.to - a.from) * eased(a.curve, x);
}

const over = (a: Act, now: number): boolean => a.at !== null && now >= a.at + a.delay + a.ms;
const act = (what: Act['what'], from: number, to: number, how: { ms: number; delay: number; curve: string }): Act => ({ what, from, to, ...how, at: null });

export class Motion {
  /** What stands in our list and is in motion: rows, and parts of its cards. */
  readonly rows = new Map<string, Mover>();
  /** What is leaving it. */
  readonly leaving = new Map<string, Leaver>();
  private waits: (() => void)[] = [];
  /** The last start was told by a frame, and not by the clock for want of one. */
  private painted = false;

  /**
   * `less`: something is over; with nothing left in `rows` and `leaving`,
   * all of it is. `began`: write down when each thing really began (Act.at),
   * as far as the browser says so. `painted`: the page is being painted, and what has not
   * begun yet is about to (null then, as before its first frame).
   */
  constructor(
    private clock: Clock,
    private less: () => void,
    private began: (painted: boolean) => void = () => {},
  ) {}

  /** Our list changed: what stands in it shows from where it was a moment ago. */
  change(c: Change): void {
    const { before, after, high } = c;
    const now = this.clock.now();
    this.clear(now);
    /** Where a row met halfway is when its new way begins. (Where it is now it has left by then: it would step back, as seen in the structure in use.) */
    const met = (a: Act): number => shown(a, now + FRAME_MS);
    /** Something that shows `y` px down the part in sight is in it, or not far from it. */
    const near = (y: number, s: Spot): boolean => y + s.high > -AROUND * high && y < c.sight + AROUND * high;
    const how = c.how ?? ([...after.keys()].some((id) => !before.has(id)) ? ROOM : CLOSE);
    /** What sets off now for the same way is one act: a card whose heading and lower edge go as far as each other moves as one. */
    const ways = new Map<string, Act>();
    const down = (from: number, delay: number): Act => {
      const key = `${from.toFixed(3)} ${delay}`;
      const way = ways.get(key) ?? act('down', from, 0, { ...how, delay });
      ways.set(key, way);
      return way;
    };
    // What stands in the list goes along when it is scrolled: a row that is leaving stays where it shows.
    for (const l of this.leaving.values()) l.top += c.scroll - c.was;
    /** What comes back while it is still leaving. */
    const turned = new Map<string, Leaver>();
    for (const id of after.keys()) {
      const l = this.leaving.get(id);
      if (l) turned.set(id, l);
      this.leaving.delete(id);
    }
    for (const [id, s] of before) {
      if (after.has(id)) continue;
      const y = s.at - c.was;
      const acts = this.rows.get(id)?.acts ?? [];
      this.rows.delete(id);
      if (!near(y, s)) continue;
      // It may be gliding still, or coming in: it leaves from where it is, as much of it as shows.
      const seen = acts.find((a) => a.what === 'seen');
      const aside = acts.find((a) => a.what === 'aside');
      this.leaving.set(id, {
        top: y + c.scroll,
        acts: [
          ...acts.filter((a) => a.what === 'down'),
          act('seen', seen ? met(seen) : 1, 0, LEAVE_FADE),
          act('aside', aside ? met(aside) : 0, ASIDE, LEAVE_ASIDE),
        ],
      });
    }
    for (const [id, s] of after) {
      const y = s.at - c.scroll;
      const l = turned.get(id);
      const stood = before.get(id);
      if (!l && !stood) {
        if (near(y, s)) this.rows.set(id, { acts: [act('seen', 0, 1, BACK), act('aside', ASIDE, 0, BACK)] });
        continue;
      }
      const from = l ? l.top - c.scroll : stood!.at - c.was;
      const by = from - y;
      if (!l && Math.abs(by) < 0.5) continue;
      const acts = (l ?? this.rows.get(id))?.acts ?? [];
      const old = acts.find((a) => a.what === 'down');
      // On its way already, a row that turns round does not stop to wait. (One that never showed as leaving has nothing to turn.)
      const rest = !l
        ? acts.filter((a) => a.what !== 'down')
        : acts.filter((a) => a.what !== 'down' && met(a) !== a.from).map((a) => act(a.what, met(a), a.what === 'seen' ? 1 : 0, { ...BACK, delay: 0 }));
      const start = by + (old ? met(old) : 0);
      if (Math.abs(start) >= 0.5 && (near(from, s) || near(y, s))) {
        // On its way already, it does not stop to wait. Set off in this very frame, it is one glide.
        rest.push(down(start, !old ? how.delay : old.at === null ? old.delay : 0));
      }
      if (rest.length) this.rows.set(id, { acts: rest });
      else this.rows.delete(id);
    }
    this.wait();
  }

  /** Nothing moves any more. */
  stop(): void {
    this.rows.clear();
    this.leaving.clear();
    this.wait();
  }

  get idle(): boolean {
    return !this.rows.size && !this.leaving.size;
  }

  /** What is over by now is let go of. */
  private clear(now: number): void {
    for (const all of [this.rows, this.leaving]) for (const [id, m] of all) if (m.acts.every((a) => over(a, now))) all.delete(id);
  }

  /** What there is to wait for: the first frame of what was set off just now, else the next end of something. */
  wait(): void {
    for (const off of this.waits.splice(0)) off();
    if (this.idle) return;
    const acts = [...this.rows.values(), ...this.leaving.values()].map((m) => m.acts);
    if (acts.flat().some((a) => a.at === null)) {
      const begin = (at: number, painted: boolean): void => {
        this.painted = painted;
        for (const a of acts.flat()) a.at ??= at;
        this.wait();
      };
      this.waits = [this.clock.frame((at) => begin(at, true)), this.clock.after(NO_FRAME_MS, () => begin(this.clock.now(), false))];
      return;
    }
    const next = Math.min(...acts.map((all) => Math.max(...all.map((a) => a.at! + a.delay + a.ms))));
    this.waits = [
      this.clock.after(Math.max(0, next + SLACK_MS - this.clock.now()), () => {
        const were = this.rows.size + this.leaving.size;
        this.began(this.painted);
        this.clear(this.clock.now());
        if (this.rows.size + this.leaving.size < were) this.less();
        this.wait();
      }),
    ];
  }
}

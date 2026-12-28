/**
 * Beside the list there is always an email, or a picture of one, for as long as
 * the user reads: every way from one email to the next, with mail that takes
 * Gmail 3 seconds (live one in ten takes 1 to 2.3, round 25). What stands there
 * is looked at every 5ms, and by what is painted: an email out of sight by its
 * opacity counts as none, whatever the screen calls itself.
 *
 * - Once one is up its place is never empty until the reading is over.
 * - It has the email the user is on, or the one that was there before: in full
 *   for a moment, and pale if the next one takes longer than that.
 *   Never one that is neither: one they only passed by, one they have archived
 *   by now, one Gmail was sent out for.
 * - Up alone, over the whole width, the one before stays as it is until the next
 *   one is there, as in Gmail itself; after e our list has its place.
 *
 * TIDINGS_SAY=1 prints what was seen on each way.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { HOST_ID, STAGE } from '../engine/column';
import { LAST_ID, mainView } from '../engine/dom';
import { DIM } from '../engine/emailMotion';
import { STILL_ID } from '../engine/emailStill';
import { CARD, turningIn, turningParts } from '../engine/reader';
import { ROW } from '../screen/list';
import { LONG_MS } from '../screen/reading';
import { mail } from '../sim/world';
import { type } from './userHand';
import { appWorld, type AppWorld } from './world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: ThreadId | null): string => id?.slice(9) ?? '-';
/** So long Gmail takes for an email it has not loaded yet, ms. */
const SLOW = 3000;
/** Less of an email than this is none. */
const SEEN = 0.1;
/** More than this of one the user has gone on from is one that looks as if they were on it. It may, for so long as it stays in full and then takes to go pale, ms. */
const FULL = 0.45;
const FADES = LONG_MS + DIM.ms;

let world: AppWorld | null = null;
let undo = (): void => {};
afterEach(() => {
  world?.dispose();
  world = null;
  undo();
});

/** The browser's motions, as far as what is seen of a thing goes: by the clock of the world. */
function motions(w: AppWorld): (el: HTMLElement) => number {
  interface Run { frames: Keyframe[]; ms: number; stays: boolean; from: number; on: boolean }
  const runs = new WeakMap<HTMLElement, Run[]>();
  const proto = (w.gmail.doc.defaultView as unknown as { HTMLElement: typeof HTMLElement }).HTMLElement.prototype;
  proto.animate = function (this: HTMLElement, frames: Keyframe[], how: KeyframeAnimationOptions) {
    const run: Run = { frames, ms: Number(how.duration), stays: how.fill === 'forwards' || how.fill === 'both', from: w.sched.now, on: true };
    runs.set(this, [...(runs.get(this) ?? []), run]);
    return { startTime: null, finished: new Promise(() => {}), onfinish: null, effect: { getComputedTiming: () => ({ progress: null }) }, cancel: () => void (run.on = false) } as unknown as Animation;
  } as typeof proto.animate;
  undo = () => void Reflect.deleteProperty(proto, 'animate');
  return (el) => {
    const own = el.style.opacity === '' ? 1 : Number(el.style.opacity);
    const run = (runs.get(el) ?? []).filter((r) => r.on && r.frames[0]!.opacity !== undefined && (r.stays || w.sched.now - r.from < r.ms)).at(-1);
    if (!run) return own;
    const [a, b] = [run.frames[0], run.frames.at(-1)!].map((f) => Number(f!.opacity)) as [number, number];
    return a + (b - a) * Math.min(1, (w.sched.now - run.from) / run.ms);
  };
}

/** A user who has an inbox of twelve, six to a page, in front of them. */
function user(o: { split?: boolean; view?: string } = {}) {
  const w = (world = appWorld([12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(t(n), n % 3 ? ['Work'] : [], { unread: n % 2 === 0 })), { split: o.split ?? true, page: 6, quirks: { bySelf: 0 } }));
  const { doc } = w.gmail;
  const seenOf = motions(w);
  w.gmail.newAfter = [SLOW, SLOW];
  w.sched.advance(12_000);
  if (o.view) w.app.core.show(o.view, 'list');
  w.sched.advance(400);
  const idOf = (el: Element | null): string => {
    const says = el?.querySelector('h2.hP')?.textContent;
    return says ? num([...w.gmail.box.values()].find((f) => f.subject === says)?.id ?? null) : '-';
  };
  /** What is painted in the email's place: which one, and how much of it is seen. */
  const painted = (): { id: string; seen: number } => {
    const stage = doc.documentElement.getAttribute(STAGE);
    if (stage !== 'read' && stage !== 'read-split') return { id: '-', seen: 0 };
    const much = (parts: HTMLElement[]): number => (parts[0] ? seenOf(parts[0]) : 0);
    const still = doc.getElementById(STILL_ID);
    const last = doc.getElementById(LAST_ID);
    // (A picture lies over the email, on a ground of its own. The one on its way out has none: of the two it is the one there is more of.)
    const top = still ?? last;
    const over = top ? much(turningIn(top)) : 0;
    const up = still ? null : (mainView(doc)?.closest(CARD) ?? null);
    const id = idOf(up);
    const under = id === '-' ? 0 : much(turningParts(doc));
    return top && over >= SEEN && over >= under ? { id: idOf(top), seen: over } : { id, seen: under };
  };
  let ms = 0;
  let before = '-';
  let empty = 0;
  let foreign = 0;
  const u = {
    w,
    doc,
    /** The longest time with nothing in the email's place, ms, and what was seen there that should not be. */
    empty: 0,
    wrong: [] as string[],
    seen: [] as string[],
    pass(n: number): void {
      for (let i = 0; i < n; i += 5) {
        w.sched.advance(5);
        ms += 5;
        const open = num(w.app.core.view.open);
        const { id, seen } = painted();
        const says = `${id === '-' ? doc.documentElement.getAttribute(STAGE) : id}${id !== '-' && id !== open ? ' before' : ''}${doc.getElementById(STILL_ID) ? ' (picture)' : ''}`;
        if (u.seen.at(-1)?.replace(/^\d+: /, '') !== says) u.seen.push(`${ms}: ${says}`);
        if (open === '-') before = '-';
        empty = open !== '-' && before !== '-' && seen < SEEN ? empty + 5 : 0;
        u.empty = Math.max(u.empty, empty);
        if (id === '-' || open === '-') continue;
        foreign = id !== open && seen > FULL && w.gmail.split ? foreign + 5 : 0;
        if (id !== open && id !== before) u.wrong.push(`${ms}: ${id}, and the user is on ${open}`);
        else if (foreign > FADES) u.wrong.push(`${ms}: ${id} as if the user were on it, and that is ${open}`);
        before = id;
      }
    },
    do(what: string): void {
      u.seen.push(what);
      if (/^\d+$/.test(what)) return u.pass(Number(what));
      if (what.startsWith('click ')) {
        const el = doc.getElementById(HOST_ID)!.querySelector(`[${ROW}="${t(Number(what.slice(6)))}"]`)!;
        for (const kind of ['mousedown', 'mouseup', 'click']) el.dispatchEvent(new (doc.defaultView!.MouseEvent)(kind, { bubbles: true, cancelable: true, button: 0, detail: 1, clientX: 100, clientY: 200 }) as unknown as Event);
      } else if (what.startsWith('label ')) {
        type(doc.body, 'l');
        u.pass(400);
        type(doc.body, ...what.slice(6), 'Enter', 'Escape');
      } else type(doc.body, what);
    },
  };
  return u;
}

/** Two are archived, and brought back once Gmail's own Undo for them is gone: Gmail has to leave the email that is up for that. */
const BACK = 'e 7000 e 60000 z 100 z';

/** From an email that is up for good: what the user does, with the pauses between, ms. */
const WAYS: Record<string, string> = {
  j: 'j',
  k: 'j 7000 k',
  'j, and k at once': 'j 200 k',
  'k where the one above is slow': 'Escape 500 j j j Enter 7000 k',
  'j j': 'j 700 j',
  'j j j, quick': 'j 90 j 90 j',
  'j j, and k': 'j 700 j 700 k',
  e: 'e',
  'e e': 'e 700 e',
  'e e, quick': 'e 100 e',
  'j, and e at once': 'j 150 e',
  'k, and e 0.1s later': 'Escape 500 j j Enter 7000 k 100 e',
  'k, and e 0.2s later': 'Escape 500 j j Enter 7000 k 200 e',
  'k k, and e': 'Escape 500 j j j Enter 7000 k 200 k 200 e',
  'j, and e e': 'j 150 e 150 e',
  '#': '#',
  '[': '[',
  ']': 'j 7000 ]',
  'a click on a row': 'click 9',
  'two clicks': 'click 9 400 click 10',
  'e, and z': 'e 300 z',
  'e, z once the next one is up': 'e 7000 z',
  'e e, z z, and j': 'e 700 e 700 z 200 z 200 j',
  'Escape and Enter': 'Escape 300 Enter',
  'Escape and Enter, and j': 'Escape 200 Enter 60 j',
  'Escape and Enter, and e': 'Escape 200 Enter 60 e',
  'on to page 2': 'Escape 500 j j j j j Enter 7000 j 7000 j',
  'a click on page 2': 'click 5 7000 click 3',
  'j in the middle of a trip': `${BACK} TRIP j`,
  'k in the middle of a trip': `j 7000 ${BACK} TRIP k`,
  'e in the middle of a trip': `${BACK} TRIP e`,
  'a click in the middle of a trip': `${BACK} TRIP click 8`,
  'z in the middle of a trip': `${BACK} TRIP z`,
  'j as a trip is over': `${BACK} TRIP 400 j`,
};

/** The time goes on until the email they are on is up, and Gmail has left it for what is owed. */
function toTrip(u: ReturnType<typeof user>): void {
  const { core, engine } = u.w.app;
  const pictured = (): boolean => u.doc.getElementById(STILL_ID) !== null;
  const until = (ms: number, is: () => boolean): void => {
    for (let i = 0; i < ms && !is(); i += 5) u.pass(5);
  };
  until(12_000, () => engine.showing() === core.view.open && !pictured());
  until(12_000, () => engine.showing() !== core.view.open && pictured());
  expect([pictured(), core.commands.open().length > 0], 'a trip').toEqual([true, true]);
  u.pass(50);
}

function walk(way: string, o: Parameters<typeof user>[0] = {}): ReturnType<typeof user> {
  const u = user(o);
  for (const what of `Enter 7000 ${way}`.match(/(click|label) \w+|\S+/g)!) what === 'TRIP' ? toTrip(u) : u.do(what);
  u.pass(9000);
  if (process.env.TIDINGS_SAY) console.log(`${o.view ?? 'inbox'}${o.split === false ? ', alone' : ''} | ${way} | empty ${u.empty} | wrong ${u.wrong.length ? u.wrong[0] : 'none'}\n      ${u.seen.join('  ')}`);
  return u;
}

describe('the place of the email, with mail that takes 3 seconds', () => {
  it.each(Object.entries(WAYS))('is never empty and never has the wrong one in it: %s', (_, way) => {
    const u = walk(way);
    expect([u.empty, u.wrong]).toEqual([0, []]);
    expect(num(u.w.gmail.opened)).toBe(num(u.w.app.core.view.open));
  });

  it('nor with a label that takes the email out of the bundle', () => {
    const u = walk('label Work', { view: 'label:Work' });
    expect([u.empty, u.wrong, num(u.w.app.core.view.open)]).toEqual([0, [], '10']);
  });

  // (Gmail is told of what was archived once the next one is up. What was deleted goes first: the email it is about comes up for that.)
  it.each([['archived', 'e'], ['deleted', 'd']])('opened, and %s before it was there, twice: our list stands until the one they are on is up', (_, key) => {
    for (const view of ['inbox', 'label:Work']) {
      const u = user({ view });
      for (const what of `Enter 700 ${key} 700 ${key} 9000`.split(' ')) u.do(what);
      const on = num(u.w.app.core.view.open);
      // (With it up for three seconds Gmail leaves it, to be told of what was archived, and its picture stands there.)
      const then = key === 'e' ? [`${on} (picture)`, on] : [];
      expect([u.empty, u.wrong, u.seen.flatMap((x) => (/^\d+: /.test(x) ? [x.replace(/^\d+: /, '')] : [])).filter((x, i, all) => x !== all[i - 1])]).toEqual([0, [], ['list', on, ...then]]);
      u.w.dispose();
      world = null;
    }
  });

  it.each(['j', 'j 7000 k', 'j 700 j', 'e'])('up alone: %s', (way) => {
    const u = walk(way, { split: false });
    expect([u.empty, u.wrong]).toEqual([0, []]);
  });
});

/**
 * A bundle read with j at a steady pace, onto mail Gmail has not loaded yet
 * (live round 26, C2: one j a second, and each email took 0.5 to 1.1 s. One was
 * never shown at all, for the next j came first). Gmail loads nothing ahead with
 * an email up (lib/engine/ahead.ts says why it is left at that), so this is how
 * such reading goes at every pace, and what must hold in it:
 *
 * - Ours adds nothing to what Gmail takes: it is sent to the next email right
 *   after the first frame of the step, whatever is still on its way there. So
 *   each email comes as soon after its key as in plain Gmail, and one that is
 *   passed by before it is there is passed by in plain Gmail as well. Also where
 *   Gmail is away from the email that is up, to be told of a change (stay.ts).
 * - From the key on the cursor of our list stands on the email they are on, with
 *   its subject. In the place of the email is that one or, pale, the last one
 *   that was there: never one they only passed by, and never nothing.
 * - Mail that was not on show for 0.3 s stays unread, in Gmail and in our list,
 *   and its row looks so all the while. Gmail is told so when that costs nobody
 *   anything: the email they came to rest on is not taken from them for it. Not
 *   either where Gmail had such a mail up late, after it was sent on (`comesLate`).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { labelView, type ThreadId } from '../core/types';
import { HOST_ID } from '../engine/column';
import { PALE } from '../engine/emailMotion';
import { STILL_ID, turningIn } from '../engine/reader';
import { ROW } from '../screen/list';
import { LONG_MS } from '../screen/reading';
import { SEEN_MS } from '../screen/unseen';
import { mail } from '../sim/world';
import { gmailLongId } from './page';
import { type } from './userHand';
import { appWorld, type AppWorld } from './world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: ThreadId | null): string => id?.slice(9) ?? '-';
/** One j every so many ms. (Quicker than 150 ms is a run: lib/screen/reading.ts.) */
const PACES = [300, 500, 800, 1000];
/** So many mails are read, one key each. */
const KEYS = 9;
/** What a step of ours takes until Gmail is sent on: the first frame of its motion, and the look after it. */
const FRAME = 20;
const STEP = 5;
/** So long after the last key what they passed by is told to Gmail: once they have touched nothing for 30 s. */
const LONG = 45_000;
/** Until then the email they read is theirs, ms after the last key had its time. */
const REST = 20_000;

let world: AppWorld | null = null;
afterEach(() => {
  world?.dispose();
  world = null;
});

/** An inbox of two pages, a bundle that is on the second alone, all of it unread, and nothing of that loaded. `loads`: how long Gmail takes for one of its mails, ms. */
function bundle(seed: number, loads: [number, number], comesLate = 0): AppWorld {
  const mails = Array.from({ length: 40 }, (_, i) => mail(t(40 - i), i < 20 ? ['Other'] : ['Far'], { unread: true }));
  const w = (world = appWorld(mails, { page: 20, split: true, seed, quirks: { bySelf: 0, comesLate } }));
  Object.assign(w.gmail, { loadsAhead: true, newAfter: loads, allAfter: [250, 250], onAfter: [400, 400], againAfter: 125, noticeMs: [130, 400] });
  w.sched.advance(20_000);
  return w;
}

/** How long after each key its email was up, ms. Null: never. `press`: the user goes to this one. */
function reads(w: AppWorld, pace: number, press: (id: ThreadId, first: boolean) => void, each: () => void = () => {}): (number | null)[] {
  return Array.from({ length: KEYS }, (_, i) => {
    const id = t(20 - i);
    let up: number | null = null;
    press(id, i === 0);
    // (The last one has the time it takes.)
    for (let ms = 0; ms < (i === KEYS - 1 ? 4000 : pace); ms += STEP) {
      w.sched.advance(STEP);
      if (w.gmail.opened === id) up ??= ms + STEP;
      each();
    }
    return up;
  });
}

/** With ours: a click on the bundle, and Enter before Gmail has loaded any of it. */
function goesTo(w: AppWorld): void {
  type(w.gmail.doc.body, 'Shift');
  w.app.core.show(labelView('Far'), 'list');
  w.sched.advance(300);
}
const byKey = (w: AppWorld) => (_: ThreadId, first: boolean): void => type(w.gmail.doc.body, first ? 'Enter' : 'j');

/** Gmail alone: from the same list, by the same addresses. */
function plain(pace: number): (number | null)[] {
  const w = bundle(1, [700, 700]);
  w.app.stop();
  w.gmail.tab.go('search/in%3Ainbox+label%3Afar', true, false);
  w.sched.advance(300);
  const all = reads(w, pace, (id, first) => w.gmail.tab.go('inbox/' + gmailLongId(id), first, false));
  w.dispose();
  return all;
}

describe('a bundle read with j, onto mail Gmail has still to load', () => {
  it.each(PACES)('one every %i ms: each email is there as soon after its key as in plain Gmail', (pace) => {
    const theirs = plain(pace);
    const w = bundle(1, [700, 700]);
    goesTo(w);
    const ours = reads(w, pace, byKey(w));
    const says = `ours ${ours.join()}, plain Gmail ${theirs.join()}`;
    if (process.env.TIDINGS_SAY) console.log(`${pace} ms: ${says}`);
    // (Those Gmail had not loaded are what this is about.)
    expect(theirs.at(-1), says).toBeGreaterThanOrEqual(700);
    ours.forEach((ms, i) => expect(ms ?? Infinity, says).toBeLessThanOrEqual((theirs[i] ?? Infinity) + FRAME));
  });

  it.each(PACES)('one every %i ms: the cursor is on the email they are on, its place has that or the last one there, pale after a while, and what they have not seen is unread', (pace) => {
    for (const seed of [1, 2, 3]) {
      const w = bundle(seed, [500, 1100], 0.5);
      const { core, engine } = w.app;
      const { doc } = w.gmail;
      goesTo(w);
      const row = (id: ThreadId): HTMLElement => doc.querySelector<HTMLElement>(`#${HOST_ID} [${ROW}="${id}"]`)!;
      const subject = (el: Element | null): string => el?.querySelector('h2.hP')?.textContent ?? '';
      /** For how long each was before the user, at the longest, ms, and the last one that was. */
      const shown = new Map<ThreadId, number>();
      let since = { id: null as ThreadId | null, at: 0 };
      let last = '';
      /** Since when they are off the one in the picture. */
      let left: number | null = null;
      const look = (): void => {
        const { open } = core.view;
        if (open === null) return;
        const is = `one every ${pace} ms, seed ${seed}, ${w.sched.now} ms, on ${num(open)}`;
        expect(num(core.view.cursor), is).toBe(num(open));
        expect(row(open).className, is).toContain('btb');
        expect(row(open).textContent, is).toContain(core.facts(open)!.subject);
        const picture = doc.getElementById(STILL_ID);
        const up = picture ? null : engine.showing();
        if (up !== since.id) since = { id: up, at: w.sched.now };
        if (up) shown.set(up, Math.max(shown.get(up) ?? 0, w.sched.now - since.at));
        if (picture) {
          expect(subject(picture), is).toBe(last);
          left ??= w.sched.now;
          const { opacity } = turningIn(picture)[0]!.style;
          // (Looked at every STEP.)
          if (w.sched.now - left > LONG_MS + STEP) expect(Number(opacity), is).toBe(PALE);
          else if (w.sched.now - left < LONG_MS - STEP) expect(opacity, is).toBe('');
        } else if (last) expect(num(up), is).toBe(num(open));
        if (!picture) left = null;
        if (up) last = w.gmail.box.get(up)!.subject;
        for (const id of core.rows()) if ((shown.get(id) ?? 0) < SEEN_MS) expect(row(id).className, `${is}: ${num(id)}, on show for ${shown.get(id) ?? 0} ms`).toContain('zE');
      };
      reads(w, pace, (id, first) => (byKey(w)(id, first), look()), look);
      // The email they are on now stands there, itself and all of it, for as long as they may be reading.
      const at = w.gmail.address;
      for (let ms = 0; ms < REST; ms += 50) {
        w.sched.advance(50);
        expect([w.gmail.address, !!doc.getElementById(STILL_ID)], `one every ${pace} ms, seed ${seed}, at rest for ${ms} ms`).toEqual([at, false]);
      }
      w.sched.advance(LONG);
      const read = [...shown].filter(([, ms]) => ms > SEEN_MS + FRAME).map(([id]) => id);
      const maybe = new Set([...shown].filter(([, ms]) => ms >= SEEN_MS && ms <= SEEN_MS + FRAME).map(([id]) => id));
      const is = (of: (id: ThreadId) => boolean) => core.rows().filter((id) => !maybe.has(id) && !of(id)).map(num);
      expect([is((id) => w.gmail.box.get(id)!.unread), is((id) => core.facts(id)!.unread)], `one every ${pace} ms, seed ${seed}`).toEqual([read.map(num), read.map(num)]);
      expect(core.commands.open()).toEqual([]);
      w.dispose();
    }
  });
});

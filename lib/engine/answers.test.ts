/**
 * Whose Undo it is that has come, where one was waited for no longer than
 * SLOW_MS and may come yet (`brief`, `maybe` in answers.ts). With Gmail's page
 * around it: quickHands.test.ts, hands.test.ts.
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import type { Op, ThreadId } from '../core/types';
import { Sched } from '../sim/sched';
import { Answers, SLOW_MS, type Pressed, type Told } from './answers';

const ARCHIVE: Op = { type: 'archive' };
const on = (label: string): Op => ({ type: 'label', label, on: true });
const t = (n: number): ThreadId => 'thread-f:' + n;

function scene() {
  const sched = new Sched();
  const doc = new Window().document as unknown as Document;
  const env = {
    doc,
    now: () => sched.now,
    after: (ms: number, fn: () => void) => {
      let still = true;
      sched.after(ms, () => still && fn());
      return () => void (still = false);
    },
  };
  const answers = new Answers({ env, say: () => {}, over: () => {}, settle: () => {} } as unknown as ConstructorParameters<typeof Answers>[0]);
  return {
    sched,
    answers,
    theirs: (op: Op, n: number): Told => answers.byHand({ op, ids: [t(n)] }),
    ours: (cmd: number, op: Op): Told => answers.tell(cmd, op, [t(cmd)], false),
    /** Gmail's notice comes with an Undo: the change that is known to be for, or null. */
    notice(words = 'Done.'): number | null {
      doc.body.innerHTML = `<div class="b8 UC bAp"><span class="aT"><span class="bAq">${words}</span><span class="bAo"><span id="link_undo">Undo</span></span></span></div>`;
      answers.hear();
      return answers.offered()?.cmd ?? null;
    },
  };
}
/** The user made two changes within a moment, one notice came, and the second change is waited for no more. */
function two(second: Op) {
  const s = scene();
  s.theirs(ARCHIVE, 1);
  s.theirs(second, 2);
  expect(s.notice()).toBeNull();
  expect(s.answers.unheard()).toBe(true);
  s.sched.advance(SLOW_MS);
  expect(s.answers.unheard()).toBe(false);
  return s;
}

describe('an Undo that comes after its change was waited for no more', () => {
  it('is nobody\'s where a change of ours that was told since waits for its own, and the next one is for that', () => {
    const s = two(ARCHIVE);
    s.ours(5, ARCHIVE);
    expect(s.notice()).toBeNull();
    expect(s.notice()).toBe(5);
  });

  it('come before the next change is told, it is over: the one after that is for the next change', () => {
    const s = two(ARCHIVE);
    expect(s.notice()).toBeNull();
    s.ours(5, ARCHIVE);
    expect(s.notice()).toBe(5);
  });

  it('does not come any more once a notice says that it is for a later label', () => {
    const s = two(on('B'));
    s.ours(5, on('C'));
    expect(s.notice('Conversation added to "C".')).toBe(5);
    s.ours(6, ARCHIVE);
    expect(s.notice()).toBe(6);
  });

  it('nor is the last of three taken for ours, where the user had pressed something before that and one may be missing', () => {
    const s = two(ARCHIVE);
    const pressed: Pressed = { at: s.sched.now, ids: [t(3)] };
    s.answers.untold = () => pressed;
    s.answers.whose = () => null;
    s.sched.advance(10);
    s.ours(5, ARCHIVE);
    expect(s.notice()).toBeNull();
    s.sched.advance(SLOW_MS);
    s.answers.whose = () => s.theirs(ARCHIVE, 3);
    expect(s.notice()).not.toBe(5);
  });

  it('and is waited for no longer than that also where it was told only after the one notice had come', () => {
    const s = scene();
    s.theirs(ARCHIVE, 1);
    const pressed: Pressed = { at: 0, ids: [t(2)] };
    s.answers.untold = () => pressed;
    expect(s.notice()).toBeNull();
    s.answers.untold = () => null;
    s.answers.turnedOut(pressed, s.theirs(ARCHIVE, 2).cmd);
    expect(s.answers.unheard()).toBe(true);
    s.sched.advance(SLOW_MS);
    expect(s.answers.unheard()).toBe(false);
  });
});

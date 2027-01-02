/**
 * One still picture of an email at a time, whoever asks for it, and when it goes (picture.ts). How it gives way to the
 * email: giveWay.test.ts. In a real browser, with z while one stands there: e2e/v2-late-pictures.mjs.
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { Sched } from '../sim/sched';
import { STILL_ID } from './emailStill';
import type { Env } from './env';
import { Picture, type By } from './picture';

const A: ThreadId = 'thread-f:1';
const B: ThreadId = 'thread-f:2';

/** The email A is up, and the user is on it. */
function page() {
  const sched = new Sched();
  const doc = new Window().document as unknown as Document;
  doc.body.innerHTML = `<div class="nH bkK"><div class="nH"><div class="Tm"><div role="main"><h2 class="hP" data-thread-perm-id="${A}">Subject</h2><div class="a3s">Whole</div></div></div></div></div>`;
  const env = { doc, now: () => sched.now, after: (ms: number, fn: () => void) => { let on = true; sched.after(ms, () => on && fn()); return () => void (on = false); } } as unknown as Env;
  const at = { open: A as ThreadId | null, up: A as ThreadId | null };
  const picture: Picture = new Picture(env, { open: () => at.open, up: () => at.up }, () => void picture.look());
  const stills = (): Element[] => [...doc.querySelectorAll(`[id="${STILL_ID}"]`)];
  const text = (is: string): void => void (doc.querySelector('div[role="main"] .a3s')!.textContent = is);
  return { sched, at, picture, stills, text, says: () => stills().map((el) => el.querySelector('.a3s')!.textContent) };
}

describe('the still picture of an email', () => {
  it('is the one that stands there already, whoever asks for one of that email next, and theirs from then on', () => {
    for (const by of ['trip', 'undo', 'again'] as By[]) {
      const p = page();
      const taken = p.picture.keep(A)!;
      p.picture.show({ by: 'step', of: A }, { asRead: true });
      const [was] = p.stills();
      p.text('Half');
      if (by === 'trip') p.picture.show({ by, of: A }, { asRead: true });
      else p.picture.put({ by, of: A }, taken);
      expect([p.stills().length, p.stills()[0] === was, p.says(), p.picture.is(by)], by).toEqual([1, true, ['Whole'], true]);
    }
  });

  it('is of one email: asked for of another one, that takes its place', () => {
    const p = page();
    p.picture.show({ by: 'step', of: A }, {});
    p.text('Next');
    p.picture.show({ by: 'trip', of: B }, {});
    expect([p.says(), p.picture.of]).toEqual([['Next'], B]);
  });

  it('goes once Gmail has the email up again, and not before', () => {
    const p = page();
    p.at.up = null;
    p.picture.show({ by: 'trip', of: A }, {});
    p.sched.advance(10_000);
    expect([p.picture.look(), p.stills().length]).toEqual([false, 1]);
    p.at.up = A;
    expect([p.picture.look(), p.stills().length, p.picture.on]).toEqual([true, 0, false]);
  });

  it('goes at once where the user is on another email, or on none: but after a step it stays until the next one is there', () => {
    for (const by of ['trip', 'step'] as By[])
      for (const open of [B, null]) {
        const p = page();
        p.picture.show({ by, of: A }, {});
        p.at.open = open;
        p.picture.look();
        expect(p.stills().length, `${by} ${open}`).toBe(by === 'step' && open === B ? 1 : 0);
      }
  });

  it('stands there no longer than was asked for, by the last who asked', () => {
    const p = page();
    p.at.up = null;
    p.picture.put({ by: 'again', of: A, most: 1000 }, p.picture.keep(A)!);
    p.sched.advance(990);
    expect(p.stills().length).toBe(1);
    p.sched.advance(20);
    expect([p.stills().length, p.picture.on]).toEqual([0, false]);
    p.picture.put({ by: 'again', of: A, most: 1000 }, p.picture.keep(A)!);
    p.picture.show({ by: 'trip', of: A }, {});
    p.sched.advance(5000);
    expect(p.stills().length).toBe(1);
  });

  it('stays until Gmail is said to be done, where the email was up all the while, and nobody is asked once it is gone', () => {
    const p = page();
    const done = { now: false, stopped: 0, is: () => done.now, stop: () => void done.stopped++ };
    p.picture.put({ by: 'undo', of: A, done }, p.picture.keep(A)!);
    p.picture.again();
    p.sched.advance(500);
    expect([p.stills().length, done.stopped]).toEqual([1, 0]);
    done.now = true;
    p.picture.again();
    expect([p.stills().length, done.stopped]).toEqual([0, 1]);
  });
});

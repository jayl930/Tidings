/**
 * The picture of the email that stays where it is while Gmail leaves it for a
 * moment (stay.ts), where one stands there already. The whole of a trip:
 * lib/app/trip.test.ts; in a real browser: e2e/v2-place-holds.mjs.
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import type { Env } from '../engine/env';
import { STILL_ID } from '../engine/emailStill';
import { Picture } from '../engine/picture';
import { Sched } from '../sim/sched';
import { Stay } from './stay';

const A: ThreadId = 'thread-f:1';

function page() {
  const sched = new Sched();
  const doc = new Window().document as unknown as Document;
  doc.body.innerHTML = `<div class="nH bkK"><div class="nH"><div class="Tm"><div role="main"><h2 class="hP" data-thread-perm-id="${A}">Subject</h2><div class="a3s">Whole</div></div></div></div></div>`;
  const env = { doc, now: () => sched.now, after: (ms: number, fn: () => void) => { let on = true; sched.after(ms, () => on && fn()); return () => void (on = false); } } as unknown as Env;
  const is = { away: false };
  const picture = new Picture(env, { open: () => A, up: () => (is.away ? null : A) }, () => void picture.look());
  const stay = new Stay(env, { open: () => A, showing: () => (is.away ? null : A), mayLose: () => false }, picture);
  const text = (): Element => doc.querySelector('div[role="main"] .a3s')!;
  return { sched, doc, env, is, picture, stay, text, still: () => doc.getElementById(STILL_ID) };
}

describe('the picture of an email Gmail leaves for a moment', () => {
  it('is the one that stands there already: what the email looks like behind that is not what the user sees', () => {
    const p = page();
    p.picture.show({ by: 'undo', of: A }, { asRead: true, live: true });
    const was = p.still();
    p.text().textContent = 'Half';
    p.stay.begin();
    expect([p.picture.on, p.still() === was, was!.querySelector('.a3s')!.textContent, p.doc.querySelectorAll('#' + STILL_ID).length]).toEqual([true, true, 'Whole', 1]);
    p.picture.drop();
    expect(p.still()).toBe(null);
  });

  it('also where that is its own: Gmail leaves again with the pictures in the mail still to come', () => {
    const p = page();
    p.stay.begin();
    const was = p.still();
    p.text().textContent = 'Half';
    p.stay.begin();
    expect([p.still() === was, was!.isConnected]).toEqual([true, true]);
    // Once it has gone the next one is of the email as it is by then.
    p.picture.drop();
    p.stay.begin();
    expect(p.still()!.querySelector('.a3s')!.textContent).toBe('Half');
    p.picture.drop();
  });
});

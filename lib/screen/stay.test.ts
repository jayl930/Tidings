/**
 * The picture of the email that stays where it is while Gmail leaves it for a
 * moment (stay.ts), where one stands there already. The whole of a trip:
 * lib/app/trip.test.ts; in a real browser: e2e/v2-place-holds.mjs.
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import type { Env } from '../engine/env';
import { EmailStill, STILL_ID } from '../engine/emailStill';
import { Sched } from '../sim/sched';
import { Stay } from './stay';

const A: ThreadId = 'thread-f:1';

function page() {
  const sched = new Sched();
  const doc = new Window().document as unknown as Document;
  doc.body.innerHTML = `<div class="nH bkK"><div class="nH"><div class="Tm"><div role="main"><h2 class="hP" data-thread-perm-id="${A}">Subject</h2><div class="a3s">Whole</div></div></div></div></div>`;
  const env = { doc, now: () => sched.now, after: (ms: number, fn: () => void) => { let on = true; sched.after(ms, () => on && fn()); return () => void (on = false); } } as unknown as Env;
  const is = { away: false };
  const stay = new Stay(env, { open: () => A, showing: () => (is.away ? null : A), away: () => is.away, mayLose: () => false });
  const text = (): Element => doc.querySelector('div[role="main"] .a3s')!;
  return { sched, doc, env, is, stay, text, still: () => doc.getElementById(STILL_ID) };
}

describe('the picture of an email Gmail leaves for a moment', () => {
  it('is the one that stands there already: what the email looks like behind that is not what the user sees', () => {
    const p = page();
    const rebuilt = new EmailStill(p.env, () => {});
    rebuilt.show({ asRead: true, live: true });
    const was = p.still();
    p.text().textContent = 'Half';
    p.stay.begin(rebuilt.hand());
    expect([p.stay.on, p.still() === was, was!.querySelector('.a3s')!.textContent, p.doc.querySelectorAll('#' + STILL_ID).length]).toEqual([true, true, 'Whole', 1]);
    p.stay.stop();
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
    p.stay.stop();
    p.stay.begin();
    expect(p.still()!.querySelector('.a3s')!.textContent).toBe('Half');
    p.stay.stop();
  });
});

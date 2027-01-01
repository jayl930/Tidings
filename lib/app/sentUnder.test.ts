/**
 * The user goes to a view of Gmail's own while Gmail is behind our list for a change, and presses Enter on our list,
 * which is in front until that view is in. The mail Gmail was sent to for the change comes up all the same
 * (lib/engine/strays.ts), and Gmail is sent on to the one they asked for. The browser's Back leads to the view they had
 * gone to, and then to our list (steps.ts). Random use, "1760,paged" and "9014,paged".
 */
import { afterEach, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const MAILS = Array.from({ length: 24 }, (_, i) => 24 - i).map((n) => mail(t(n), ['Work'], { unread: false }));
let world: AppWorld | null = null;
afterEach(() => (world?.dispose(), (world = null)));

const sees = (w: AppWorld): string => {
  const { key, open } = w.app.core.view;
  return w.app.engine.atHome() ? [key, open].filter(Boolean).join(' ') : w.gmail.address;
};

it.each([0, 60, 100])('Enter %d ms after Sent: the email comes up, and Back leads to Sent, to the list and to Home', (ms) => {
  const w = (world = appWorld(MAILS, { home: true, page: 10, seed: 1, ahead: false, quirks: { bySelf: 0, comesLate: 1 } }));
  w.sched.advance(20_000);
  w.app.core.show('label:Work', 'list');
  w.sched.advance(3000);
  w.app.core.actOn([t(3)], { type: 'star', on: true });
  for (let n = 0; !w.gmail.address.startsWith('all/') && n < 15_000; n++) w.sched.advance(1);
  w.sched.advance(20);
  w.gmail.visit('sent');
  w.sched.advance(ms);
  const { doc } = w.gmail;
  doc.body.dispatchEvent(new doc.defaultView!.KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }) as unknown as Event);
  w.sched.advance(4000);
  expect([sees(w), w.gmail.opened]).toEqual([`label:Work ${t(24)}`, t(24)]);
  const backs: string[] = [];
  while (w.gmail.step > 0 && backs.length < 9) (w.gmail.browserBack(), w.sched.advance(3000), backs.push(sees(w)));
  expect(backs).toEqual(['sent', 'label:Work', 'home']);
  expect(w.gmail.box.get(t(3))!.starred).toBe(true);
});

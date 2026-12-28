/**
 * A bundle is clicked while Gmail is on its way to an email that is not one the
 * user went to by themselves (`toEmail` in lib/engine/gmailPort.ts has Gmail turn
 * back from those):
 * - One Gmail was sent to for us, behind our list, for a change to it by its id.
 *   Nobody sees that one, and it does not come up over the bundle. Gmail goes on
 *   with it: turned back there, the change would have to be begun once more.
 * - One the user asked us for. The core knows of it and closes it, as ever.
 * But it turns back from one they went to themselves right after they had asked us
 * for another, or had closed one: Gmail is told to by us still, and is at the
 * address of theirs already.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { HOME, type ThreadId } from '../core/types';
import { PANEL_ID } from '../engine/column';
import { gmailLongId } from '../fakepage/page';
import { appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';
import { KEY } from '../widgets/panel';

const t = (n: number): ThreadId => 'thread-f:' + n;
const [WORK, NEWS] = ['label:Work', 'label:News'];
const MAILS = Array.from({ length: 24 }, (_, i) => 24 - i).map((n) => mail(t(n), [['Work', 'News', 'Bills'][n % 3]!]));

let world: AppWorld | null = null;
afterEach(() => (world?.dispose(), (world = null)));

function up(late = 0): AppWorld {
  const w = (world = appWorld(MAILS, { home: true, page: 10, ahead: false, split: true, quirks: { bySelf: 0, comesLate: late } }));
  w.sched.advance(20_000);
  pick(w, WORK!, 3000);
  return w;
}
function pick(w: AppWorld, key: string, ms = 0): void {
  const row = [...w.gmail.doc.getElementById(PANEL_ID)!.shadowRoot!.querySelectorAll(`[${KEY}]`)].find((r) => r.getAttribute(KEY) === key)!;
  row.dispatchEvent(new w.gmail.doc.defaultView!.MouseEvent('click', { bubbles: true, cancelable: true }) as unknown as Event);
  w.sched.advance(ms);
}
function press(w: AppWorld, key: string, ms: number): void {
  const { doc } = w.gmail;
  for (const type of ['keydown', 'keyup']) (doc.activeElement ?? doc.body).dispatchEvent(new doc.defaultView!.KeyboardEvent(type, { key, code: key, bubbles: true, cancelable: true }) as unknown as Event);
  w.sched.advance(ms);
}
function until(w: AppWorld, is: () => boolean): void {
  for (let ms = 0; !is(); ms++) {
    if (ms > 20_000) throw new Error('it never came to that');
    w.sched.advance(1);
  }
}
/** The bundle is on show from here on, with no email over it. */
function stands(w: AppWorld, key: string): void {
  for (let ms = 0; ms < 4000; ms += 5) {
    const { open, guest } = w.app.core.view;
    expect([w.app.core.view.key, open, guest, w.app.engine.showing()], `${ms} ms after it`).toEqual([key, null, null, null]);
    w.sched.advance(5);
  }
}
/** The screens the browser's Back leads through. (Never more than ten.) */
function backAll(w: AppWorld): string[] {
  const seen: string[] = [];
  while (w.gmail.step > 0 && seen.length < 10) {
    w.gmail.browserBack();
    w.sched.advance(3000);
    seen.push(w.app.core.view.key);
  }
  return seen;
}

describe('a bundle is clicked with Gmail on its way to an email', () => {
  it('for a change to mail of a further page: Gmail goes on, and the change is made on this very way', () => {
    for (const ms of [0, 40]) {
      const w = up();
      w.app.core.actOn([t(3)], { type: 'star', on: true });
      until(w, () => w.gmail.address.startsWith('all/'));
      w.sched.advance(ms);
      const { tab } = w.gmail;
      const sent: string[] = [];
      const go = tab.go.bind(tab);
      tab.go = (hash, ...how) => (sent.push(hash), go(hash, ...how));
      pick(w, NEWS!);
      until(w, () => w.gmail.box.get(t(3))!.starred);
      // (It comes back once the change is made. Turned back by the click, it was sent there a second time.)
      expect(sent, `after ${ms} ms`).toEqual(['inbox']);
      stands(w, NEWS!);
      expect(backAll(w)).toEqual([WORK, HOME]);
      w.dispose();
    }
  });

  it('that the user asked us for: it does not come up over the bundle, however late it comes, and leaves no step', () => {
    for (const late of [0, 1])
      for (const ms of [0, 5, 40, 90]) {
        const w = up(late);
        w.app.core.open(t(24));
        w.sched.advance(ms);
        expect([w.app.core.view.open, w.app.engine.showing()], `after ${ms} ms`).toEqual([t(24), null]);
        pick(w, NEWS!);
        stands(w, NEWS!);
        expect(backAll(w), `after ${ms} ms, late ${late}`).toEqual([WORK, HOME]);
        w.dispose();
      }
  });

  it.each([undefined, false] as const)('that they went to themselves right after a key of ours for another one: what they asked for last is the bundle (Gmail ahead: %s)', (ahead) => {
    for (const key of ['j', 'Escape', 'Enter'])
      for (const ms of [20, 80]) {
        const w = (world = appWorld(MAILS, { home: true, page: 10, split: true, quirks: { bySelf: 0 }, ...(ahead === undefined ? {} : { ahead }) }));
        w.sched.advance(20_000);
        pick(w, WORK!, 3000);
        if (key !== 'Enter') press(w, 'Enter', 3000);
        press(w, key, ms);
        w.gmail.visit('inbox/' + gmailLongId(t(7)));
        w.sched.advance(10);
        expect(w.app.engine.showing() === t(7), `${key}, ${ms} ms: on its way`).toBe(false);
        pick(w, NEWS!);
        for (let i = 0; i < 4000; i += 5) {
          expect([w.app.core.view.key, w.app.core.view.open, w.app.core.view.guest, w.gmail.opened === t(7)], `${key}, ${ms} ms: ${i} ms after it`).toEqual([NEWS, null, null, false]);
          w.sched.advance(5);
        }
        w.dispose();
      }
  });
});

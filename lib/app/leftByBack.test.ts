/**
 * The user picks something in Gmail's own Move to, Gmail does not take it, they press z, and then leave the email by the
 * browser's own Back. Gmail leaving an email within ITSELF_MS of such a change counts as its own doing (lib/engine/hands.ts,
 * `left`), unless it is known to be the user's: the press on Gmail's Back button is (`pressed`), and so has to be this one.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { menuItem, readersButton } from '../fakepage/hands';
import { appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));

function mouse(w: AppWorld, el: Element | null | undefined): void {
  if (!el) throw new Error('there is nothing to press');
  const view = w.gmail.doc.defaultView as unknown as { MouseEvent: typeof MouseEvent };
  w.gmail.byUser(() => {
    for (const type of ['mousedown', 'mouseup', 'click']) if (el.isConnected) el.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true }));
  });
}
const WAYS: Record<string, (w: AppWorld) => void> = {
  "the browser's Back": (w) => w.gmail.browserBack(),
  "Gmail's Back button": (w) => mouse(w, readersButton(w.gmail, '19')),
  "Gmail's own Inbox": (w) => mouse(w, w.gmail.doc.querySelector('.aeN a[href$="#inbox"]')),
};
/** What is up for the user over the 3 s after they left: the email they left, where it came again. */
function leaves(way: string, back: number): { up: boolean; again: number[] } {
  const w = appWorld([5, 4, 3, 2, 1].map((n) => mail(t(n), ['Work'], { unread: false })), { quirks: { bySelf: 0 }, ahead: false });
  worlds.push(w);
  w.gmail.keys = true;
  w.sched.advance(20_000);
  const { core } = w.app;
  core.open(t(3));
  w.sched.advance(4000);
  if (w.gmail.opened !== t(3)) throw new Error('it is not up');
  w.gmail.quirks = { ...w.gmail.quirks, dropped: 1 };
  mouse(w, readersButton(w.gmail, 'Move to'));
  w.sched.advance(60);
  mouse(w, menuItem(w.gmail, 'Trash'));
  w.sched.advance(160);
  core.undo();
  w.sched.advance(back);
  // (Not with Gmail on its way out already.)
  const up = w.gmail.opened === t(3) && core.view.open === t(3) && w.gmail.address.startsWith('inbox/');
  const again: number[] = [];
  if (up) {
    WAYS[way]!(w);
    for (let ms = 0; ms < 3000; ms += 10) {
      w.sched.advance(10);
      if (ms >= 450 && core.view.open === t(3)) again.push(ms);
    }
  }
  w.dispose();
  worlds.pop();
  return { up, again };
}

describe('the user leaves the email right after a change of their own that Gmail did not take, and z', () => {
  it.each(Object.keys(WAYS))('%s: it does not come up again', (way) => {
    for (const back of [100, 300, 800]) expect(leaves(way, back), `${back}ms after z`).toEqual({ up: true, again: [] });
  });
});

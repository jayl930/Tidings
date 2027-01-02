/**
 * The user leaves an email right after something they had Gmail do to it, which Gmail did not take, or asks something about
 * first. Gmail leaving an email within ITSELF_MS of such a press counts as its own doing (lib/engine/hands.ts, `left`), and as
 * its word that it is done, but not where the user is known to have gone there: lib/engine/strays.ts, `went`.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { HOME, type ThreadId } from '../core/types';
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
const DOES: Record<string, (w: AppWorld) => void> = {
  'a day to snooze to is asked for': (w) => {
    mouse(w, readersButton(w.gmail, '290'));
    w.sched.advance(200);
    mouse(w, menuItem(w.gmail, 'Pick date & time'));
    // (What the dialog looks like does not matter.)
    w.gmail.doc.body.insertAdjacentHTML('beforeend', '<div role="dialog"></div>');
  },
  'Report spam, which Gmail does not take': (w) => {
    w.gmail.quirks = { ...w.gmail.quirks, dropped: 1 };
    mouse(w, readersButton(w.gmail, '9'));
  },
};
/** The third of five is up, for a while. */
function reads(): AppWorld {
  const w = appWorld([5, 4, 3, 2, 1].map((n) => mail(t(n), ['Work'], { unread: false })), { quirks: { bySelf: 0 }, ahead: false });
  worlds.push(w);
  w.gmail.keys = true;
  w.sched.advance(20_000);
  w.app.core.open(t(3));
  w.sched.advance(4000);
  if (w.gmail.opened !== t(3)) throw new Error('it is not up');
  return w;
}
/** What is up for the user over the 3 s after they left: the email they left, where it came again. */
function leaves(way: string, back: number): { up: boolean; again: number[] } {
  const w = reads();
  const { core } = w.app;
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

describe.each(Object.keys(DOES))('%s', (does) => {
  it.each<[string, (w: AppWorld) => void]>([...Object.entries(WAYS), ["Gmail's own Sent", (w) => mouse(w, w.gmail.doc.querySelector('.aeN a[href$="#sent"]'))]])('%s: the mail is never gone from our list', (_way, goes) => {
    const w = reads();
    DOES[does]!(w);
    w.sched.advance(300);
    goes(w);
    w.gmail.doc.querySelector('body > [role="dialog"]')?.remove();
    for (let ms = 0; ms < 6000; ms += 20) {
      w.sched.advance(20);
      expect(w.app.core.rows('inbox'), `${ms} ms`).toContain(t(3));
    }
  });
});

// (Such an email is up under '#all', and from that list Gmail is sent home.)
it("Report spam, which Gmail does not take, on an email of Home that was archived, and Gmail's own All Mail: z is for the change before", () => {
  const w = appWorld([3, 2, 1].map((n) => mail(t(n), [], { unread: false, starred: true, inbox: n !== 1 })), { quirks: { bySelf: 0 }, ahead: false });
  worlds.push(w);
  const { core } = w.app;
  w.sched.advance(20_000);
  core.actOn([t(2)], { type: 'archive' });
  w.sched.advance(6000);
  core.show(HOME, 'list');
  core.open(t(1));
  w.sched.advance(6000);
  expect(w.gmail.address).toMatch(/^all\//);
  DOES['Report spam, which Gmail does not take']!(w);
  w.sched.advance(300);
  w.gmail.doc.querySelector('.aeN')!.insertAdjacentHTML('beforeend', '<a href="#all">All Mail</a>');
  mouse(w, w.gmail.doc.querySelector('.aeN a[href="#all"]'));
  w.sched.advance(6000);
  core.undo();
  expect(core.rows('inbox')).toEqual([t(3), t(2)]);
});

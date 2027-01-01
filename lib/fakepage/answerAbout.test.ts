/**
 * Gmail's answer is about the mail it was told of, and about no other.
 *
 * Two emails are archived with e. One of them the user deletes with Gmail's own
 * button before Gmail is told of it, and takes out of Trash again while it is
 * being told of the other. (Seed 197 of random.test.ts, by hand: on the second page
 * of the inbox, with the label's list gone to right behind e, and Enter pressed
 * while ours is still there.)
 */
import { expect, it } from 'vitest';
import { mail } from '../sim/world';
import { mainView, readRows, systemNames } from '../engine/dom';
import type { ThreadId } from '../core/types';
import { press } from './onScreen';
import { NO_QUIRKS } from './page';
import { pageStarted } from './world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const BOTH = [t(1003), t(1004)];

it('an archive that is called done has all its mail out of the inbox', () => {
  const w = pageStarted([1001, 1002, 1003, 1004].map((n) => mail(t(n), ['A'])), { screen: true, quirks: NO_QUIRKS, page: 2 });
  const { gmail, core, sched } = w;
  const mouse = (el: Element): void =>
    gmail.byUser(() => {
      const { MouseEvent } = gmail.doc.defaultView as unknown as { MouseEvent: typeof globalThis.MouseEvent };
      for (const type of ['mousedown', 'mouseup', 'click']) if (el.isConnected) el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }));
    });
  /** As it is first called done: whether each was out of the inbox, or had been by this very archive. */
  let made: boolean[] | null = null;
  core.watch(() => {
    if (core.commands.get(1)?.state === 'done') made ??= BOTH.map((id) => !gmail.box.get(id)!.inbox || gmail.did.some((d) => d.cmd === 1 && d.ids.includes(id)));
  });
  core.pickOnly(BOTH);
  press(w, 'e');
  sched.advance(50);
  gmail.visit('label/A');
  sched.advance(50);
  press(w, 'Enter');
  sched.advance(2000);
  mouse(readRows(mainView(gmail.doc)!, systemNames(gmail.doc)).find((r) => r.id === BOTH[0])!.el.querySelector('li.bru')!);
  sched.advance(2500);
  mouse(gmail.doc.querySelector('.b8.UC.bAp #link_undo')!);
  sched.advance(1000);
  gmail.visit('inbox');
  sched.advance(30_000);
  expect([core.commands.get(1)!.state, made, BOTH.map((id) => gmail.box.get(id)!.inbox)]).toEqual(['done', [true, true], [false, false]]);
  w.dispose();
});

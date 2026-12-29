/**
 * The pane of Gmail's split layout, as our list is about to stand in front of
 * the inbox: an email the user has open there is closed first, by Gmail's own
 * key u (the pane has no Back button). Left in it, Gmail opened it again and
 * marked it as read whenever it was back at that list from behind ours (live
 * 2026-12-21), and over that list there is no Refresh for as long.
 *
 * - What is written under it comes first (draft.ts): until Gmail has all of
 *   that, or the box is gone, the email stays, and our list waits. A new box
 *   with nothing in it is taken away.
 * - Where Gmail's keys are turned off u does nothing, and the email stays in
 *   the pane behind our list. No other way to close it is known.
 * - Closed, it is still "the last one" to Gmail, which opens it again once the
 *   last tick in its list goes. Nothing is known that makes Gmail forget it.
 */
import { emailIn, isList, mainView, pageOf } from './dom';
import { Draft } from './draft';
import { markIn } from './draftMark';
import type { Env } from './env';
import { pressKey } from './press';

export class TheirPane {
  /** What is written under the email that is to be closed. */
  private draft: Draft | null = null;

  constructor(private env: Env) {}

  /** Asked until it is true: the pane beside the inbox is empty, or Gmail was told to close what is in it. */
  leaves(): boolean {
    const { env } = this;
    const view = mainView(env.doc);
    const id = view && isList(view) && pageOf(env.hash()) !== null ? emailIn(view) : null;
    if (view && id !== null) {
      const row = view.querySelector(`tr.zA:has([data-thread-id="#${id}"])`);
      if (!this.draft) (this.draft = new Draft(env, () => {}, () => {})).start(view, !!row && !!markIn(row));
      if (this.draft.may(view) !== 'yes') return false;
      pressKey(env.doc, 'u');
    }
    this.stop();
    return true;
  }

  /** Our list is not to come any more. */
  stop(): void {
    this.draft?.stop();
    this.draft = null;
  }
}

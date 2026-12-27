/**
 * An email that is closed and opened again in the next moment (Escape, and
 * Enter on the same row) is there at once. Gmail goes to its list and comes
 * back, 0.2 to 0.3s live, and that long the user saw our list as if the key
 * had not been heard.
 *
 * - As the email is closed a still picture of it is taken
 *   (lib/engine/emailStill.ts), in the last moment in which it stands beside
 *   our list, and kept for KEPT_MS. Opened again by then, the picture stands in
 *   its place, and gives way to the email once Gmail has it up
 *   (lib/engine/giveWay.ts). It starts at its top, as Gmail opens it.
 * - Only of the email as it is: where anything about it has changed since (its
 *   star, a label, a reply that came) the user waits for Gmail. So they do
 *   where a reply was being written in it.
 * - Gmail may not bring it at all: after WAIT_MS our list is back, as it stands
 *   there while any email is on its way.
 * - The user goes on from it before it is there (j, e, a click): the picture is
 *   whoever's who sees to the next one (`hand`, lib/screen/reading.ts), or its place
 *   were empty for as long as that takes.
 */
import type { Core } from '../core/core';
import type { ThreadId } from '../core/types';
import { stageOf } from '../engine/column';
import { EmailStill, type Taken } from '../engine/emailStill';
import type { Env } from '../engine/env';

/** So long after it was closed there is a picture of an email, ms. */
export const KEPT_MS = 2_000;
/** So long that stands there at most without the email, ms. */
export const WAIT_MS = 2_500;

export class Reopen {
  private picture: EmailStill;
  /** The email that was closed last: its picture, and what it said of itself then. */
  private kept: { id: ThreadId; taken: Taken; says: string } | null = null;
  /** The email the picture on show is of. */
  private id: ThreadId | null = null;
  /** The email that was being read at the last look. */
  private was: ThreadId | null = null;
  private timer: (() => void) | null = null;

  /** `showing`: the email Gmail's reader has on show. `again`: what is on show is to be worked out again. */
  constructor(
    private env: Env,
    private core: Core,
    private showing: () => ThreadId | null,
    private again: () => void,
  ) {
    this.picture = new EmailStill(env, again);
  }

  /** The picture stands in the place of the email being read. */
  get on(): boolean {
    return this.picture.on && this.id === this.core.view.open;
  }

  /** The picture stands there, also in the moment in which the user goes on from it. */
  get stands(): boolean {
    return this.picture.on;
  }

  /** The user goes on from the email: the picture is whoever's asks for it, as it stands. Null: there is none. */
  hand(): HTMLElement | null {
    if (!this.picture.on) return null;
    const el = this.picture.hand();
    this.stop();
    return el;
  }

  /** The page is about to be laid out for how things stand now. */
  before(): void {
    const { open } = this.core.view;
    const { was } = this;
    if (open === was) return;
    this.was = open;
    if (this.picture.on && open !== null) return;
    const { kept } = this;
    this.stop();
    if (open === null) {
      const taken = stageOf(this.env.doc) === 'read-split' && was !== null ? this.picture.keep(was) : null;
      if (!taken) return;
      this.kept = { id: was!, taken, says: this.says(was!) };
      this.timer = this.env.after(KEPT_MS, () => this.stop());
    } else if (was === null && kept?.id === open && kept.says === this.says(open)) {
      this.picture.put(kept.taken);
      this.id = open;
      this.timer = this.env.after(WAIT_MS, () => {
        this.stop();
        this.again();
      });
    }
  }

  /** It was laid out. */
  look(): void {
    if (!this.picture.on) return;
    // (Nobody asked for it.)
    if (this.id !== this.core.view.open) return this.stop();
    if (this.showing() !== this.id) return this.picture.waits();
    if (this.picture.gives()) this.stop();
  }

  /** What of it is seen in it. Not whether it is read: it is, by having been up. (By name: the rows of one list say the same in another order than those of the next, or leave out what is not so.) */
  private says(id: ThreadId): string {
    const f = this.core.facts(id);
    return f ? JSON.stringify([f.inbox, !!f.trash, f.starred, f.star ?? null, [...f.labels].sort(), f.senders, f.subject]) : '';
  }

  stop(): void {
    this.timer?.();
    this.timer = this.kept = this.id = null;
    this.picture.drop();
  }
}

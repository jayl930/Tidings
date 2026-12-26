/**
 * A tab opened straight on an email of the inbox: from a link, a bookmark, a
 * notification, or loaded again while an email was up.
 *
 * Gmail has nothing but that email in its page then. It is up 1.9 to 2s after
 * the start, at the full width in the split layout too, and no list was
 * loaded beside it, in sight or out of it, for as long as it was watched (15s,
 * live 2026-12-25, rounds 12 and 15). Without a list there is nothing to make
 * ours after, and nobody can say whose email it is: no list beside it, no j
 * and k.
 *
 * So Gmail is taken to its inbox once, as soon as the email is up, and back
 * to the email as soon as the list is there:
 * - The email first. While Gmail starts it writes addresses of its own (it
 *   put '#inbox' back over the one it was sent to, seen in the structure in
 *   use), so nothing is asked of it before it shows what it was opened on.
 *   Nor before its text has come to its place (textStands.ts).
 * - The email comes back in 0.07 to 0.12s, for Gmail has it by then.
 * - The user sees none of this. Until the email is back the first moment of
 *   the tab goes on (lib/screen/stage.ts), with a still picture of the email in
 *   its place where it is known how the tab looks (firstEmail.ts): in the split layout our list and
 *   the email beside it come into their places in the same frame. Should the
 *   email take longer, our list is there without it, its row marked and the
 *   empty pane beside it.
 * - Both ways are written over the step the tab was opened on. The browser's
 *   Back leads where it led.
 *
 * The user's own word goes first: where Gmail goes anywhere else meanwhile,
 * or anything is asked of it, this is over. And it is over when Gmail takes
 * too long: without its list the email comes back all the same, and is shown
 * as Gmail has it, which is what the tab was before there was this.
 */
import type { ThreadId } from '../core/types';
import { cleanHash, pageOf, type Where } from './dom';
import type { Env } from './env';
import { TextStands } from './textStands';
import { longId } from './token';

/** Gmail's list gets this long to come, ms (0.1-0.4s from an email, where it has one; how long the first one of a tab takes was not measured). */
export const FETCH_MS = 4_000;
/** The email gets this long to be back, ms. */
export const AGAIN_MS = 5_000;

/** An address of an email of the inbox. */
const EMAIL = /^inbox\/./;

/** What it needs of the loop. */
export interface Host {
  readonly env: Env;
  settle(): void;
  /** There is a list to make ours after: its rows were read. */
  listed(): boolean;
  /** The email can be left: nothing is being written under it. */
  free(): boolean;
  /** The email is up, and is left for the list in this very step: whoever wants to keep it in sight does so now. */
  leaves?(): void;
  /** This is the email that is being read, though Gmail does not show it for a moment. */
  opens(id: ThreadId): void;
}

export class Arrival {
  /** `email`: Gmail has yet to show it. `list`: it is sent to its list. `back`: it is sent to the email again. */
  private phase: 'none' | 'email' | 'list' | 'back' = 'none';
  private id: ThreadId | null = null;
  /** Where Gmail was last sent. */
  private to = '';
  private late = false;
  private timer: (() => void) | null = null;

  private text: TextStands;

  constructor(private host: Host) {
    this.text = new TextStands(host.env, () => host.settle());
  }

  /** The tab was opened just now, on whatever its address says. */
  begin(): void {
    const at = cleanHash(this.host.env.hash());
    if (EMAIL.test(at) && pageOf(at) === null) this.phase = 'email';
  }

  /** The email the tab was opened on is still to come up in its place: 'due' while Gmail loads it, 'now' while its list is fetched. Null: there is no such thing. */
  get now(): 'due' | 'now' | null {
    return this.phase === 'none' ? null : this.phase === 'email' ? 'due' : 'now';
  }

  /** That email, once it was seen. */
  get on(): ThreadId | null {
    return this.id;
  }

  /** Nothing is waited for any more. */
  stop(): void {
    this.phase = 'none';
    this.id = null;
    this.text.stop();
    this.limit(null);
  }

  /** The user wants our list, and no email: Gmail stays on its inbox, or goes there. */
  drop(): void {
    if (this.phase === 'none') return;
    this.stop();
    this.host.env.go('inbox');
  }

  /** At each look, once Gmail's page was read. `asked`: an email is to be opened or closed. True: nothing else is to be asked of Gmail at this look. */
  step(w: Where, asked: boolean): boolean {
    const { env } = this.host;
    if (this.phase === 'none') return false;
    if (this.phase === 'email') {
      if (w.at === 'none' && EMAIL.test(cleanHash(env.hash()))) return false;
      if (w.at !== 'reader' || asked || this.host.listed() || !this.host.free() || longId(w.id) === null) {
        this.stop();
        return false;
      }
      if (!this.text.stands(w.view)) return true;
      this.id = w.id;
      this.host.leaves?.();
      this.send('list', 'inbox', FETCH_MS);
      return true;
    }
    const id = this.id!;
    const there = cleanHash(env.hash()) === this.to;
    if (asked) {
      this.stop();
      return false;
    }
    if (this.phase === 'list') {
      if (!there) {
        this.stop();
        return false;
      }
      const has = w.at === 'list' && this.host.listed();
      if (!has && !this.late) return true;
      this.send('back', 'inbox/' + longId(id)!, AGAIN_MS);
      if (has) this.host.opens(id);
      return true;
    }
    if (there && !this.late && w.at !== 'reader') return true;
    this.stop();
    if (w.at === 'reader') return false;
    // (Gmail was sent elsewhere, or does not show it any more. That it is not being read after all the loop sees by itself.)
    if (there) env.go('inbox');
    return false;
  }

  private send(phase: 'list' | 'back', to: string, ms: number): void {
    this.phase = phase;
    this.to = to;
    this.limit(ms);
    this.host.env.go(to);
  }

  private limit(ms: number | null): void {
    this.timer?.();
    this.late = false;
    this.timer =
      ms === null
        ? null
        : this.host.env.after(ms, () => {
            this.timer = null;
            this.late = true;
            this.host.settle();
          });
  }
}

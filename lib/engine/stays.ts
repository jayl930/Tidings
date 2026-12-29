/**
 * Gmail is sent elsewhere by its address while something in the reply under
 * its email is not saved: by its own menu, the browser's Back, a bookmark,
 * or a letter typed in the moment in which we send it. What it does then
 * (live round 14, 4 of 4, for the inbox's list and for another email): the
 * address is the new one, and nothing else is. The email and its box stay
 * on show, also once the reply is saved, 38 to 55ms later. No list, no
 * other window, no word of it.
 *
 * So a new address is no sign that an email with such a box was left. While
 * that is not known nobody is told anything, and Gmail is asked for nothing:
 * either the email goes after all (it was saved, and the line under the box
 * had yet to say so), or GOES_MS is over. Then the address is put back to
 * the email's own, so that the two agree again, and the user gets what they
 * asked for by the way of everybody else who leaves an email
 * (`leaveFor`, in gmailPort.ts): once the reply is saved, or not at all.
 *
 * Put back, the email may be built anew where it is saved by then (Gmail
 * does so with the email that is up already, live round 13). It is about to
 * be left anyway.
 */
import type { ThreadId } from '../core/types';
import { cleanHash, emailIn } from './dom';
import type { Door } from './env';

/** Gmail has left an email by then, for a list (110-390ms) or for an email it has loaded (66-200ms). */
export const GOES_MS = 500;
/** So long after one address the next one is sure to be heard (away.ts has the same number for the same reason). */
export const APART_MS = 50;

export class Stays {
  /** The email that is up, and its address. */
  private up: { id: ThreadId; hash: string } | null = null;
  /** Where Gmail was sent from there, and when. `back`: since when the address is the email's own again. */
  private sent: { to: string; since: number; back: number | null } | null = null;

  constructor(
    private env: Door,
    /** Something under the email is not saved. */
    private writing: () => boolean,
    /** The address names the email in this view (Gmail writes another id of it over the one it was opened by). */
    private names: (id: ThreadId, view: HTMLElement) => boolean,
    /** Gmail is to go there once it can. */
    private leave: (to: string) => void,
  ) {}

  stop(): void {
    this.up = this.sent = null;
  }

  /** It is not known yet whether Gmail goes. */
  get on(): boolean {
    return this.sent !== null;
  }

  /** The email in this view, which stays there for all anyone knows, though Gmail's address is another one. As it stands at this very moment. */
  held(view: HTMLElement | null): ThreadId | null {
    const id = view && emailIn(view);
    if (!id || this.up?.id !== id) return null;
    return this.on || (this.writing() && cleanHash(this.env.hash()) !== this.up.hash && !this.names(id, view)) ? id : null;
  }

  /** At every look, before anything else, with the view the user has in front of them. True: nothing else at this look. */
  tend(view: HTMLElement | null): boolean {
    const id = view && emailIn(view);
    const { env } = this;
    const now = env.now();
    const hash = cleanHash(env.hash());
    if (!view || !id || this.up?.id !== id) {
      this.up = id ? { id, hash } : null;
      this.sent = null;
      return false;
    }
    const { up } = this;
    if (hash === up.hash || this.names(id, view)) {
      up.hash = hash;
      // (The user came back by themselves.)
      if (!this.sent || this.sent.back === null) this.sent = null;
      else if (now - this.sent.back >= APART_MS) {
        const { to } = this.sent;
        this.sent = null;
        this.leave(to);
      }
      return this.on;
    }
    if (!this.sent && !this.writing()) {
      up.hash = hash;
      return false;
    }
    // (Sent somewhere else again: that is the later word.)
    if (!this.sent || this.sent.back !== null || cleanHash(this.sent.to) !== hash) this.sent = { to: env.hash(), since: now, back: null };
    if (now - this.sent.since >= GOES_MS) {
      this.sent.back = now;
      env.go('us', up.hash);
    }
    return true;
  }
}

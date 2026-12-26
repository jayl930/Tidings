/**
 * The keys that are pressed on the email a tab was opened on, in the moment in
 * which it is seen and nobody knows yet whose it is: Gmail is at its list for
 * it, and a picture of the email stands in its place (lib/engine/firstEmail.ts).
 *
 * The user presses e on the email in front of them. So the keys that are about
 * an email are written down, and done to that very email, in the order they
 * were pressed, as soon as it is known as the one being read. Never to
 * another: where something else has come up instead, nobody wants them any more.
 */
import type { ThreadId } from '../core/types';

export interface ShownKey {
  key: string;
  shift: boolean;
}

/** What is asked of the screen. */
export interface Shown {
  /** The email whose picture is on show. Null: there is none. */
  pictured(): ThreadId | null;
  /** The email that is up by now: the one being read, or a view of Gmail's own. */
  up(): ThreadId | null;
  /** The key does its work. */
  act(k: ShownKey): void;
}

export class ShownKeys {
  private keys: ShownKey[] = [];
  private on: ThreadId | null = null;
  /** The last email that was known. What is pressed after it was closed is not for it, though the picture may stand a moment longer. */
  private known: ThreadId | null = null;

  constructor(private screen: Shown) {}

  /** Keys wait for the email in the picture. */
  get some(): boolean {
    return this.keys.length > 0;
  }

  /** That key is kept for the email in the picture. False: there is none, or it is known already. */
  keep(k: ShownKey): boolean {
    const on = this.screen.pictured();
    if (on === null || on === this.known || this.screen.up() !== null) return false;
    if (this.on !== on) this.keys = [];
    this.on = on;
    this.keys.push(k);
    return true;
  }

  /** At each look: what was kept is done once the email is known. */
  look(): void {
    const up = this.screen.up();
    this.known = up ?? this.known;
    if (!this.keys.length) return;
    if (up === null && this.screen.pictured() === this.on) return;
    const due = this.keys;
    this.keys = [];
    if (up === this.on) for (const k of due) this.screen.act(k);
  }
}

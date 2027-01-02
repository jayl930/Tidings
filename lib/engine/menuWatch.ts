/**
 * The next look for whoever waits for a menu of Gmail's: to come, to say
 * something else, or to be gone.
 *
 * Gmail's menus and dialogs stand right under body, and are kept there once they
 * were made (live: dom.ts, came.ts). So one that comes is an element more there,
 * or something written on it or in it, and the browser tells of both in the step in
 * which Gmail does it. They were looked for every 10 to 15ms before, and whoever had
 * to be quick about it looked at less than all of Gmail's page for that: an x took
 * 370ms (live round 18).
 *
 * It is heard only while somebody waits, and once: whoever still waits after that look
 * asks again in it. What lies under body but for these is never gone through.
 */
import type { Env } from './env';

/** What opens over Gmail's page: its menus (that of the input tools has no role: barMenu.ts), and its dialogs. */
const POPUPS = '[role="menu"], ul.d-Na-JG-M, [role="dialog"], [role="alertdialog"]';

export class MenuWatch {
  private deaf: (() => void) | null = null;
  private timer: { at: number; stop: () => void } | null = null;

  /** `look`: look at Gmail now. `also`: what else tells of it, the buttons the menus belong to say. */
  constructor(
    private env: Pick<Env, 'doc' | 'now' | 'after' | 'popups'>,
    private look: () => void,
    private also: () => readonly Element[] = () => [],
  ) {}

  /**
   * Look again as soon as one of them changes, and `ms` from now at the latest. Asked for several times, the
   * soonest counts. (What a press of ours brings in its own step is heard only where this was asked for before it.)
   */
  soon(ms = Infinity): void {
    this.deaf ??= this.env.popups([...[...this.env.doc.body.children].filter((el) => el.matches(POPUPS)), ...this.also()], () => this.now());
    const at = this.env.now() + ms;
    if (ms === Infinity || (this.timer && this.timer.at <= at)) return;
    this.timer?.stop();
    this.timer = { at, stop: this.env.after(ms, () => this.now()) };
  }

  /** Nobody waits any more. */
  stop(): void {
    this.deaf?.();
    this.timer?.stop();
    this.deaf = this.timer = null;
  }

  private now(): void {
    this.stop();
    this.look();
  }
}

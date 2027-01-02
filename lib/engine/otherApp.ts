/**
 * Gmail's other apps in the same page: Meet and Chat. They show in the very
 * column Gmail's mail does, and nothing of ours has any business there: the
 * panel of bundles stood beside Meet's own column after a click on Meet at
 * the left edge of Gmail's page (live 2026-12-21).
 *
 * Which app it is Gmail's address says at once. What is on show changes a
 * moment later, as with any view of Gmail's: until then the mail is still
 * there, and with it our screen. Were that taken away with the address, the
 * plain inbox behind it would flash up. With Meet on show no view of Gmail's
 * mail is (no element with role main at all, live 2026-12-21). How Chat
 * leaves the page has not been looked at: so for want of any sign our
 * screen gives way after a while all the same.
 *
 * On the way back our list can stand there at once, in front of whatever
 * Gmail still has up. The panel beside a view of Gmail's own waits for that
 * view: beside what is left of the other app it would push that aside.
 */
import { cleanHash, mainView } from './dom';
import type { Env } from './env';

/** Gmail's address is that of another app than its mail. */
export const isOtherApp = (hash: string): boolean => /^(calls|chat|rooms|spaces)(\/|$)/.test(cleanHash(hash));

/** For this long at most our screen stays, once Gmail's address says another app, for want of a sign that it is on show, ms. */
export const GIVE_WAY_MS = 500;

/** Mail is on show; it still is, with Gmail's address at another app already; another app is; the mail is on its way back. */
export type AppNow = 'mail' | 'leaving' | 'other' | 'coming';

export class OtherApp {
  private now: AppNow = 'mail';
  /** What Gmail had on show when its mail was last looked at, and since when its address says another app. */
  private view: HTMLElement | null = null;
  private since = 0;
  private wait: (() => void) | null = null;

  /** `changed`: runs whenever `look` may have another answer than at the last look, with nothing else telling. */
  constructor(
    private env: Env,
    private changed: () => void,
  ) {}

  look(): AppNow {
    const { env } = this;
    const view = mainView(env.doc);
    this.stop();
    if (!isOtherApp(env.hash())) {
      this.now = this.now === 'mail' || this.now === 'leaving' || view ? 'mail' : 'coming';
      this.view = view;
      return this.now;
    }
    if (this.now !== 'leaving') this.since = env.now();
    // (A tab opened there never had any mail on show.)
    const still = this.now !== 'other' && this.now !== 'coming' && !!view && view === this.view && env.now() - this.since < GIVE_WAY_MS;
    this.now = still ? 'leaving' : 'other';
    if (still) {
      const stops = [env.watch(env.doc.body, () => mainView(env.doc) !== view && this.changed()), env.after(this.since + GIVE_WAY_MS - env.now(), this.changed)];
      this.wait = () => stops.forEach((stop) => stop());
    }
    return this.now;
  }

  stop(): void {
    this.wait?.();
    this.wait = null;
  }
}

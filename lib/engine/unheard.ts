/**
 * An address Gmail was sent to that nothing comes of: when it is to be said
 * again, and in which words.
 *
 * A bundle clicked 1.3 to 1.5s after a tab began had its rows after 0.9 to 4.2s,
 * and once not at all: the address of its search stood there for the 8s a
 * search gets, and Gmail's inbox stayed on show (live 2026-12-27, round 24, C1).
 * What Gmail did in that time was not seen. What fits is that its list is
 * there before it follows its address. Nobody asked a second time.
 *
 * How to tell that from a search that is only slow:
 * - Gmail's "Loading..." is up: it is at work, and is left alone.
 * - It has written into its search box since: it does so a moment after its
 *   address changed (searchBox.ts). Most likely it heard, and gets HEARD_MS.
 * - Neither: it gets a little longer than such a search takes. One for mail of
 *   the inbox is there after 0.6 to 0.8s, or 1s as the first one of a tab
 *   (SOON_MS), any other after 1.2 to 2.3s (LATER_MS). And twice as long each
 *   time after that, so that one that is slow without a sign comes through.
 *
 * The browser tells nobody of an address the tab is at already. So the same is
 * asked for in other words: with brackets around them, or without. That way
 * Gmail is not sent to its inbox in between, and what comes of the first address
 * after all is as good as what comes of the second.
 */
import { loadingNotice, showsLoading } from './dom';
import type { Env } from './env';

export const SOON_MS = 1_200;
export const LATER_MS = 3_000;
export const HEARD_MS = 4_000;

/** Gmail says that it is loading something. */
export const isLoading = (doc: Document): boolean => {
  const notice = loadingNotice(doc);
  return !!notice && showsLoading(notice.getAttribute('class'));
};

/** The same search in other words, every second time. */
export const inOtherWords = (words: string, times: number): string => (times % 2 ? `(${words})` : words);

export class Unheard {
  /** How often it was said again. */
  times = 0;
  /** When it was said for the first time, and since when nothing was heard of Gmail. */
  private began: number;
  private since = 0;
  /** What was in its search box as it was sent there. */
  private box = '';
  private timer: (() => void) | null = null;

  /** Gmail was sent there just now. `soon`: it is a search that does not take long. `look`: Gmail is looked at. */
  constructor(
    private env: Env,
    private soon: boolean,
    private look: () => void,
  ) {
    this.began = env.now();
    this.said();
  }

  /** How long ago it was said for the first time, ms. */
  get age(): number {
    return this.env.now() - this.began;
  }

  /** Nothing has come of it by this look. True: it is to be said again now, `times` says in which words. */
  due(): boolean {
    const { env } = this;
    if (isLoading(env.doc)) this.since = env.now();
    const left = this.since + this.wait() - env.now();
    if (left > 0) return this.wake(left), false;
    this.times++;
    this.said();
    return true;
  }

  /** Something came of it, or it is not waited for any more. */
  stop(): void {
    this.timer?.();
    this.timer = null;
  }

  private said(): void {
    this.since = this.env.now();
    this.box = this.words();
    this.wake(this.wait());
  }

  private wake(ms: number): void {
    this.timer ??= this.env.after(ms, () => {
      this.timer = null;
      this.look();
    });
  }

  private wait(): number {
    const ms = (this.soon ? SOON_MS : LATER_MS) * 2 ** this.times;
    const now = this.words();
    return now && now !== this.box ? Math.max(ms, HEARD_MS) : ms;
  }

  /** What Gmail has in its search box. */
  private words(): string {
    return this.env.doc.querySelector<HTMLInputElement>('input[name="q"]')?.value ?? '';
  }
}

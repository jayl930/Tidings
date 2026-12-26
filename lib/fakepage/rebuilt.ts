/**
 * Gmail builds the email it has up anew: the messages are new elements, and it
 * is scrolled to its top (live round 23, 2026-12-26):
 * - 160 to 340ms after its own Undo, pressed for another conversation (`undo`).
 *   What stands above the text (88px) goes too, and comes 50ms after that.
 * - 50 to 75ms after an email came up that was up before (`again`): the text
 *   alone.
 *
 * What else has it do so was not seen: a scene can have it after a label, a
 * star, or mail marked read or unread in the reader (`when`). Nor was it seen
 * whether the text is gone for a moment: in a scene it can be (`gone`). With a
 * reply being written it was not looked up, and is not done here.
 */

/** What Gmail does it after. */
export type Cause = 'undo' | 'again' | 'label' | 'star' | 'read';

/** What stands above the text and comes after it. */
export const LATE = 'fake-late';
const LATE_MS = 50;

export class Rebuilds {
  /** So long after each of them, ms, from and to. Those left out do not have Gmail do it. */
  when: Partial<Record<Cause, readonly [from: number, to: number]>> = { undo: [160, 340], again: [50, 75] };
  /** So long the messages are gone, ms. 0: for no moment anybody could look in. */
  gone = 0;
  /** So long after a reply came in it stands at the end of the email, ms. Null: that shows none. */
  grows: number | null = null;
  /** How often it did. */
  times = 0;
  private asked = 0;

  /** `up`: the email Gmail has on show, but not one that is being answered. `late`: what stands above its text comes so long from now, ms. */
  constructor(private page: { up(): HTMLElement | null; after(ms: number, fn: () => void): void; touch(el: Node): void; late(el: HTMLElement, ms: number): void }) {}

  after(cause: Cause): void {
    const when = this.when[cause];
    const el = this.page.up();
    if (!when || !el) return;
    // (By a count: what else is left to chance stays as it was.)
    const [from, to] = when;
    this.page.after(from + ((++this.asked * 37) % (to - from + 1)), () => el === this.page.up() && this.build(el, cause !== 'again'));
  }

  /** A reply came in to the email that is up. `id`: its number. */
  reply(id: string): void {
    const el = this.page.up();
    if (!el || this.grows === null) return;
    this.page.after(this.grows, () => {
      const next = el.querySelector('div.adn:last-child')?.cloneNode(true) as HTMLElement | undefined;
      if (!next || el !== this.page.up()) return;
      next.setAttribute('data-legacy-message-id', id);
      el.querySelector('div.h7')!.append(next);
      this.page.touch(el);
    });
  }

  private build(el: HTMLElement, whole: boolean): void {
    const { page } = this;
    const was = el.querySelector('div.h7');
    if (!was) return;
    this.times++;
    const late = whole ? el.querySelector('.' + LATE) : null;
    const next = was.cloneNode(true);
    const parent = was.parentElement!;
    const back = (): void => {
      parent.append(next);
      page.touch(el);
      if (late) page.late(el, LATE_MS);
    };
    late?.remove();
    was.remove();
    // (The browser lays it out with nothing in it, as Gmail has it do: it is at its top.)
    const scrolls = el.closest('div.Tm')!;
    void scrolls.scrollHeight;
    scrolls.scrollTop = 0;
    if (!this.gone) return back();
    page.touch(el);
    page.after(this.gone, back);
  }
}

/**
 * Gmail builds the email it has up anew: the messages are new elements, and it
 * is scrolled to its top (live round 23, 2026-12-26):
 * - 160 to 340ms after its own Undo, pressed for another conversation (`undo`).
 *   What stands above the text (88px) goes too, and comes 50ms after that.
 * - 50 to 75ms after an email came up that was up before (`again`): the text
 *   alone.
 *
 * After its own Undo that is no one step: one frame is painted with no text in
 * the email at all (5 of 5), and where it was read 200px down one more with the
 * text 200px off (3 of 5, live round 24), though it was put back in its place
 * each time. What that second one is was not seen. Here the text comes back
 * before it is as long as it will be, and no email that short can be scrolled so
 * far (`undone`).
 *
 * Gmail had been sent on from the email meanwhile, and the next one was not up
 * yet: it is back at the one it builds anew, with the address of that written
 * over the later one, and the next one never comes (`back`). So it was read from
 * what the user saw: j or k right behind z z, 4 of 4, had the cursor on the next
 * email for 0.1s and then back, with the same email up, drawn anew (live round
 * 25). That our screen goes back so far has no other way: Gmail has to be at the
 * address of that email (GmailPort.visited). The address itself was not
 * looked at. Whether it does the same on its way to its list was not seen
 * either: a scene can have it do so (`fromList`).
 *
 * The pictures in the text get their height later than the text is there, one by
 * one: the email read 1483px down, the text the user read stood 304px too high,
 * then 262px, until 700 to 770ms after the z (live round 26). That it was the
 * pictures is read from the numbers. A scene says when (`pictures`), and gives
 * the email a text with some (`FakePage.texts`).
 *
 * What else has it do so was not seen: a scene can have it after a label, a
 * star, or mail marked read or unread in the reader (`when`), with the text gone
 * for as long as it says (`gone`). With a reply being written it was not looked
 * up, and is not done here.
 */

/** What Gmail does it after. */
export type Cause = 'undo' | 'again' | 'label' | 'star' | 'read';

/** What stands above the text and comes after it. */
export const LATE = 'fake-late';
const LATE_MS = 50;
/** A picture in the text of an email. How high it is is written on it. */
export const PICTURE = 'fake-picture';

export class Rebuilds {
  /** So long after each of them, ms, from and to. Those left out do not have Gmail do it. */
  when: Partial<Record<Cause, readonly [from: number, to: number]>> = { undo: [160, 340], again: [50, 75] };
  /** So long the messages are gone, ms. 0: for no moment anybody could look in. */
  gone = 0;
  /** After its own Undo they are gone so long at the least, and then the text is short for so long, ms. */
  undone = { gone: 20, short: 17 };
  /** It is back at the email also where it had been sent to its list. */
  fromList = false;
  /** So long after a reply came in it stands at the end of the email, ms. Null: that shows none. */
  grows: number | null = null;
  /** So long after the text each picture in it gets its height, ms, first to last (those beyond get theirs with the last). Empty: with it. */
  pictures: readonly number[] = [];
  /** How often it did. */
  times = 0;
  private asked = 0;

  /** `up`: the email Gmail has on show, but not one that is being answered. `late`: what stands above its text comes so long from now, ms. `back`: Gmail is at that email again, wherever it had been sent since. */
  constructor(private page: { up(): HTMLElement | null; after(ms: number, fn: () => void): void; touch(el: Node): void; late(el: HTMLElement, ms: number): void; back(fromList: boolean, step: boolean): void }) {}

  after(cause: Cause): void {
    const when = this.when[cause];
    const el = this.page.up();
    if (!when || !el) return;
    // (By a count: what else is left to chance stays as it was.)
    const [from, to] = when;
    this.page.after(from + ((++this.asked * 37) % (to - from + 1)), () => el === this.page.up() && this.build(el, cause));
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

  private build(el: HTMLElement, cause: Cause): void {
    const { page } = this;
    const gone = Math.max(this.gone, cause === 'undo' ? this.undone.gone : 0);
    const was = el.querySelector('div.h7');
    if (!was) return;
    this.times++;
    // (Over the step it is on, or by one of its own: as for one that comes up late.)
    if (cause === 'undo') page.back(this.fromList, this.asked % 2 === 0);
    const late = cause !== 'again' ? el.querySelector('.' + LATE) : null;
    const next = was.cloneNode(true) as HTMLElement;
    const parent = was.parentElement!;
    const back = (): void => {
      parent.append(next);
      this.picturesLate(next);
      if (cause === 'undo' && this.undone.short) this.shorten(next.querySelector<HTMLElement>('div.a3s'));
      page.touch(el);
      if (late) page.late(el, LATE_MS);
    };
    late?.remove();
    was.remove();
    // (The browser lays it out with nothing in it, as Gmail has it do: it is at its top.)
    const scrolls = el.closest('div.Tm')!;
    void scrolls.scrollHeight;
    scrolls.scrollTop = 0;
    if (!gone) return back();
    page.touch(el);
    page.after(gone, back);
  }

  /** The pictures in this text are not there yet: they have no height. */
  picturesLate(within: Element): void {
    const { pictures, page } = this;
    if (!pictures.length) return;
    [...within.querySelectorAll<HTMLElement>('.' + PICTURE)].forEach((el, i) => {
      const { height } = el.dataset;
      el.style.height = '0px';
      // (As an <img> says it of itself.)
      const loaded = (is: boolean): void => void Object.defineProperty(el, 'complete', { value: is, configurable: true });
      loaded(false);
      page.after(pictures[Math.min(i, pictures.length - 1)]!, () => (loaded(true), (el.style.height = `${height}px`)));
    });
  }

  private shorten(text: HTMLElement | null): void {
    if (!text) return;
    const { height, minHeight, overflow } = text.style;
    Object.assign(text.style, { height: '60px', minHeight: '0', overflow: 'hidden' });
    this.page.after(this.undone.short, () => Object.assign(text.style, { height, minHeight, overflow }));
  }
}

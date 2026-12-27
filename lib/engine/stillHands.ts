/**
 * What the user can do with the still picture of the very email they are
 * reading (emailStill.ts), while Gmail is away from it (lib/screen/stay.ts).
 * That takes 0.5 to 0.9s for one email Gmail is told of, and several seconds
 * for some of them (live round 23), and an email that long that takes no
 * press is one that hangs. So in its text:
 * - A link opens as in the email, in a tab of its own. Only a link to a page:
 *   any other (to write a mail, to a place in the text) is one Gmail or the
 *   email itself does something with.
 * - Text can be selected, and copied. The picture stays as long as the button
 *   of the mouse is down on it or some of its text is selected (`busy`): the
 *   email behind it has nothing selected. (Not seen to work in a browser yet:
 *   in a trial with the button held for 0.7s before the mouse moved, nothing
 *   was selected, and why was not found.)
 * - The browser's own menu comes up.
 * No press goes further than the picture: what lies behind it, and Gmail's
 * code, hears of none. A click on anything else (Reply, the star, a button) is
 * kept, and goes to the email itself once that is there (`held`, heldPress.ts).
 *
 * (Whatever is pressed, Gmail is on its way back to the email at once: the
 * trip is over with the first move of the mouse, lib/core/runner.ts.)
 */
import { asksToWrite } from './draft';
import { noted, type Pressed } from './heldPress';

const PRESSES = ['pointerdown', 'mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu'] as const;
/** The text of a message, as Gmail marks it. */
const TEXT = 'div.a3s';

/** What a press on this would open, or do, that the picture cannot answer for. */
const isOther = (at: Element): boolean => {
  const link = at.closest('a, button, input, area, label, summary');
  return !!link && !(link.matches('a[target="_blank"]') && /^https?:/i.test(link.getAttribute('href') ?? ''));
};

/** Those on the picture the user reads in. (There is one at most.) */
const onShow = new WeakMap<Document, StillHands>();
/** Something is kept that asks for the box of a reply, and is still to be pressed: what is typed by now is for that (lib/screen/replyKeys.ts). */
export const asksInPicture = (doc: Document): boolean => !!onShow.get(doc)?.writes;

export class StillHands {
  private el: HTMLElement | null = null;
  private down = false;
  private kept: Pressed[] = [];
  /** One of those asks for the box of a reply. */
  writes = false;

  /** `freed`: the button of the mouse is up again, or what is selected has changed. */
  constructor(
    private doc: Document,
    private freed: () => void,
  ) {}

  /** This picture is on the page. `live`: it is of the email the user reads. Without that a press on it does nothing at all. */
  on(el: HTMLElement, live: boolean): void {
    this.off();
    for (const type of PRESSES) el.addEventListener(type, this.press);
    if (!live) return;
    this.el = el;
    onShow.set(this.doc, this);
    this.doc.addEventListener('mouseup', this.up, true);
    this.doc.addEventListener('selectionchange', this.freed);
  }

  /** The picture is gone, or is of an email on its way out from now on. */
  off(): void {
    this.el = null;
    this.down = this.writes = false;
    this.kept = [];
    if (onShow.get(this.doc) === this) onShow.delete(this.doc);
    this.doc.removeEventListener('mouseup', this.up, true);
    this.doc.removeEventListener('selectionchange', this.freed);
  }

  /** The user is in the middle of something in it. */
  get busy(): boolean {
    const text = this.doc.getSelection();
    return !!this.el && (this.down || (!!text && !text.isCollapsed && this.el.contains(text.anchorNode)));
  }

  /** What was pressed there and the picture has no answer for, first to last: whoever asks sees to it. */
  held(): Pressed[] {
    return this.kept.splice(0);
  }

  private press = (e: Event): void => {
    e.stopPropagation();
    const at = e.target as Element;
    if (!this.el || !at.closest(TEXT) || (/click$/.test(e.type) && isOther(at))) {
      const was = this.el && e.type === 'click' ? noted(at, this.el) : null;
      if (was) this.kept.push(was);
      if (was && asksToWrite(at)) this.writes = true;
      return e.preventDefault();
    }
    if (e.type === 'mousedown') this.down = true;
  };

  private up = (): void => {
    if (!this.down) return;
    this.down = false;
    this.freed();
  };
}

/**
 * What the user has unfolded or folded in the email that is up, that is
 * where it stands otherwise than Gmail opened it. Were Gmail to leave the
 * email for a moment (quiet.ts), it would open it its own way again, and
 * that would be lost to them.
 *
 * It is looked at, and not guessed from what was pressed: a click on a link,
 * on the text or on an empty place changes nothing of it, nor does a reply
 * that was begun and given up, and what was folded again is as it was. So
 * how the email stands is noted down right before each press, and from
 * then on that is how Gmail had it. What was not there yet at the press is
 * noted at the next one.
 *
 * What counts, for each message by its id:
 * - whether it is out of sight (in a pile of older ones), folded or open;
 * - whatever in it opens and shuts and says so of itself (aria-expanded), and
 *   the button for the quoted text, which says in words what it would do. A
 *   button with a menu does not count: a menu that is open is seen by itself;
 * - how many pictures its text has. More of them than before: the user had
 *   them shown.
 *
 * Not a message that has come in since: Gmail put it there. One that came to
 * be there before another was unfolded from a pile. And not that the last
 * message is open by now: Gmail opens that one itself.
 *
 * Gmail builds an email anew now and then, and opens it its own way by that.
 * The email has another head then, and all of this begins anew: a
 * conversation with several unread messages has them all open the first
 * time, and only the last one the second time.
 *
 * Not known: how a message is unfolded by a press from script, and whether
 * that is all it does. So nothing is unfolded again after a trip: Gmail
 * waits instead, until the email is left or is folded as it was.
 */
import type { ThreadId } from '../core/types';
import { firstOutside } from './dom';

const HEAD = 'div[role="main"] h2.hP';
const MESSAGE = '[data-legacy-message-id]';
const TEXT = 'div.a3s';
const FOLDS = '[aria-expanded]:not([aria-haspopup]), .ajR';
/** The box of a reply has such buttons of its own. */
const REPLY = '.M9';

/** How the email stands: the messages as they follow each other, and what there is to say of each. */
interface Stands<T> {
  messages: string[];
  is: Map<string, T>;
}
type Is = string | number;
/** As it stands now: each thing is looked at when it is asked for. (That takes the style of all it stands in, and mostly nothing is to be known of it: this is asked at every key.) */
type Now = Stands<() => Is>;

export class Unfolded {
  private head: Element | null = null;
  /** As it stood before the user's hand was on it. */
  private was: Stands<Is> = { messages: [], is: new Map() };

  /** `up`: the email that is up. */
  constructor(
    private doc: Document,
    private up: () => ThreadId | null,
  ) {}

  /** The user is about to press something. */
  note(): void {
    const head = this.current();
    if (!head) return;
    const now = this.stands(head);
    for (const [what, is] of now.is) if (!this.was.is.has(what)) this.was.is.set(what, is());
    this.was.messages = now.messages;
  }

  /** The user has the email otherwise than Gmail opened it. */
  get any(): boolean {
    const head = this.current();
    if (!head || !this.was.messages.length) return false;
    const { was } = this;
    const now = this.stands(head);
    const last = now.messages.at(-1);
    const known = now.messages.findLastIndex((id) => was.messages.includes(id));
    if (now.messages.some((id, i) => i < known && !was.messages.includes(id))) return true;
    return [...now.is].some(([what, look]) => {
      const before = was.is.get(what);
      if (before === undefined) return false;
      const is = look();
      if (before === is || (what === last && is === 'open')) return false;
      return typeof is === 'number' ? is > Number(before) : true;
    });
  }

  /** Gmail is about to open the email its own way. */
  forget(): void {
    this.head = null;
    this.was = { messages: [], is: new Map() };
  }

  /** The head of the email that is up. Another one than before: nothing is known of how it was opened. */
  private current(): Element | null {
    const head = firstOutside(this.doc, HEAD);
    if (!head || head.getAttribute('data-thread-perm-id') !== this.up()) return null;
    if (head !== this.head) {
      this.forget();
      this.head = head;
    }
    return head;
  }

  private stands(head: Element): Now {
    const view = head.closest('div[role="main"]')!;
    const is: Now['is'] = new Map();
    const messages: string[] = [];
    for (const el of view.querySelectorAll<HTMLElement>(MESSAGE)) {
      const id = el.getAttribute('data-legacy-message-id')!;
      const text = el.querySelector<HTMLElement>(TEXT);
      messages.push(id);
      is.set(id, () => (!this.drawn(el, view) ? 'away' : text && this.drawn(text, el) ? 'open' : 'folded'));
      if (text) is.set(`${id} pictures`, () => text.querySelectorAll('img[src]').length);
      [...el.querySelectorAll(FOLDS)].filter((x) => !x.closest(REPLY)).forEach((x, n) => is.set(`${id} ${n}`, () => x.getAttribute('aria-expanded') ?? x.getAttribute('aria-label') ?? x.getAttribute('data-tooltip') ?? ''));
    }
    return { messages, is };
  }

  /** Nothing hides it, up to `top`. */
  private drawn(el: HTMLElement, top: Element): boolean {
    const view = this.doc.defaultView!;
    for (let at: Element | null = el; at && at !== top; at = at.parentElement) if (view.getComputedStyle(at).display === 'none') return false;
    return true;
  }
}

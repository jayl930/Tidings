/**
 * What is being written under the email that is up, and the answer to one
 * question: may that email be left now (`may`)? Whatever of ours takes
 * Gmail from an email asks it here first: a request in one place
 * (`held`, in gmailPort.ts), and the little that is no request there too
 * (`leaveFor`).
 *
 * What it goes by, seen on real Gmail (2026-12-19, 2026-12-20):
 * - A reply is saved some 2s after the last key. The line under its box
 *   says so (span.oG): words that end in dots while it is being saved, other
 *   words once it is. It is drawn with the first save, and can be empty.
 * - Left before that, the reply is in the way: Gmail's own u opened an empty
 *   New Message window and the email stayed, and another address brought an
 *   old search back. What becomes of the text is not known. So the email
 *   stays up until Gmail says that all of it is saved.
 * - A new box with nothing typed in it is never saved, and is in the way just
 *   the same. Nothing of the user's is in it: it is taken away with its own
 *   Discard button. That is all that is ever discarded here: not a box Gmail
 *   opened with the email (a saved draft), nor one with a word in it, whoever
 *   wrote that, nor one whose first word may already be with Gmail, nor one
 *   something else was done in.
 * - Gmail tells of input by itself as a box opens, and writes the forwarded
 *   email into it. So what counts as typed is input right after a key, a
 *   paste or the like in the box. And Gmail draws a box anew now and then.
 * - Escape in a box takes the caret out of it, and no more: the box stays.
 *   Of a new one with nothing of the user's in it nothing is seen to happen
 *   by that, and the email closes with a later Escape. So here it takes that
 *   box away, by the same button, and the next one closes the email. Any
 *   other box stays, and the caret is out of all of it by then: also where
 *   Gmail leaves the focus on some part of the box, which would have the
 *   next Escape as well.
 * - A file that is put to a reply counts as typed, but not for good: whether
 *   Gmail takes it is not known here, and nothing is saved for one it does
 *   not take.
 *
 * The wait has an end. Gmail may never say it (there is no network): then the
 * answer is no, the email stays with what was written in it, and whatever
 * was to come of the key does not come. The same as soon as the user types
 * on: they are not done with it.
 *
 * What the line says is not always about the last key: a save may have begun
 * before it. So it counts once a save began after that key, or once it is so
 * long ago that another save would have begun by now.
 */
import { emailIn } from './dom';
import type { Change, Env } from './env';
import { isNewNotice, noticeUp, type NoticeUp } from './notice';
import { popupUp } from './popups';
import { focused, isOurs, letterOf, pick } from './press';

/** Yes, not yet (ask again at the next look), or no: whoever asked gives up. */
export type May = 'yes' | 'soon' | 'no';
/** What it is asked for: the user leaves the email, or changes mail, which leaves it, or takes something back, which may. */
export type Why = 'leave' | 'change' | 'undo';

/** Gmail gets this long to save it, from the moment the email is to be left, and this long where it says that it is saving. */
export const SAVE_MS = 3_500;
export const SLOW_SAVE_MS = 10_000;
/** So long after the last key a next save has begun, if there is anything left to save. */
export const SURE_MS = 3_000;
/** How long a box that was discarded gets to go. */
export const GONE_MS = 1_000;
/**
 * Gmail says in a notice that it discarded a box with text in it, 52 to 72ms
 * after the press (live round 14): one that has only what Gmail wrote there,
 * say. This is the most that is waited for that. An empty box goes without a word, after 31ms.
 */
export const SAID_MS = 400;
/** For so long a file that was put to a reply counts as not saved. */
export const FILE_MS = 30_000;
/** Input so soon after the user's hand was in the box is theirs. */
const HAND_MS = 500;
/** A box that was asked for is there by then. */
const COMES_MS = 2_000;
/** An email that came up less than this long ago may still get the box of a saved draft: the next one to show is not known to be new. */
export const EARLY_MS = 1_000;
/** One key can lead to several requests, one after the other: whoever asks so soon after a no gets the same, unless the user has pressed something since. */
const SAME_MS = 250;

/** What a reply is written in. (Its box has a second field one can write in, of another make: live round 14.) */
export const EDITOR = '[contenteditable="true"]:not(.Pv5YRd)';
export const DISCARD = '[aria-label^="Discard"], [data-tooltip^="Discard"], .oh.J-Z-I';
/** Gmail's Reply and Forward: under the email, and the arrow in its head. */
const ASKS = /^(reply|forward|답장|전달)/i;
const BUTTON = '.ams, [role="button"][aria-label], [role="button"][data-tooltip]';
/** A click there asks Gmail for the box of a reply. (Also in a picture of the email, where the buttons have their names and are buttons still.) */
export function asksToWrite(at: EventTarget | null): boolean {
  const button = (at as Element | null)?.closest?.(BUTTON);
  return !!button && (button.matches('.ams') || ASKS.test(button.getAttribute('aria-label') || button.getAttribute('data-tooltip') || ''));
}
export const SAVING = /(\u2026|\.\.\.)$/;

/** The box of a reply something is in, outside a window of its own. */
export const boxOf = (at: EventTarget | null): HTMLElement | null => {
  const box = (at as Element | null)?.closest?.<HTMLElement>('.M9') ?? null;
  return box?.closest('[role="dialog"]') ? null : box;
};
/** The caret is in the box of a reply, in its text or at who it goes to, or in that of a message in a window of its own. */
export const isWriting = (at: Element | null): boolean => !!at?.matches('input, textarea, [contenteditable="true"]') && !!at.closest('.M9');
export const boxesIn = (view: HTMLElement): HTMLElement[] => [...(view.getElementsByClassName('M9') as HTMLCollectionOf<HTMLElement>)].filter((box) => box.querySelector(EDITOR) && !box.closest('[role="dialog"]'));

/** Files were chosen, or dropped here. */
const hasFiles = (e: Event): boolean => e.type !== 'mousedown' && !!((e as DragEvent).dataTransfer ?? (e.target as HTMLInputElement | null))?.files?.length;

/** The text of a box, to be known again. */
const textOf = (box: HTMLElement): string => box.querySelector(EDITOR)?.innerHTML ?? '';
/** Nothing is in it that anyone could miss (an empty line, say). */
const isBlank = (html: string): boolean => !html.replace(/<\/?(br|div|p|span)\b[^>]*>|&nbsp;|\s/gi, '');

/** The user throws away what is written, by the Discard button of its box or by the key for that, and there is something in it: Gmail has a notice for it then, with an Undo. (An empty one goes without a word.) */
export function throwsAway(e: Event): boolean {
  const at = isOurs(e) ? null : (e.target as Element | null);
  const box = at?.closest?.<HTMLElement>('.M9');
  if (!box) return false;
  const onButton = !!at!.closest(DISCARD);
  const { key, ctrlKey, metaKey, shiftKey } = e as KeyboardEvent;
  const asks = e.type === 'click' ? onButton : (onButton && (key === 'Enter' || key === ' ')) || ((ctrlKey || metaKey) && shiftKey && letterOf(e as KeyboardEvent) === 'd');
  // (The text last: this is asked at every key, and a forwarded email can be long.)
  return asks && !isBlank(textOf(box));
}

/** Gmail's button that sends what is written (live 2026-12-30: .aoO, in the .M9 of its box). Not "More send options" beside it. */
const SEND = '.aoO, [aria-label^="Send"], [data-tooltip^="Send"]';
/** The user sends what is written, by the button of its box or by the key for that. */
export function sends(e: Event): boolean {
  const at = isOurs(e) ? null : (e.target as Element | null);
  if (!at?.closest?.('.M9')) return false;
  const onButton = !!at.closest(SEND);
  if (e.type === 'click') return onButton;
  const { key, ctrlKey, metaKey } = e as KeyboardEvent;
  return key === 'Enter' ? onButton || ctrlKey || metaKey : key === ' ' && onButton;
}

/** What Gmail puts in a new box by itself: the user's signature, and the email that is forwarded. */
const GIVEN = '.gmail_signature, .gmail_signature_prefix, .gmail_quote, .gmail_quote_container';
/** There is anything else in it. */
function hasWords(at: Node): boolean {
  if (at.nodeType === 3) return !!at.textContent!.trim();
  if (at.nodeType !== 1 || (at as Element).matches(GIVEN)) return false;
  return at.nodeName === 'IMG' || [...at.childNodes].some(hasWords);
}

/** What the line under a box says, and the very words: the same can be said again. */
export function lineOf(box: HTMLElement): { words: Node | null; says: string } {
  const line = box.querySelector('.oG');
  return { words: line?.firstChild ?? null, says: line?.textContent?.trim() ?? '' };
}

/** An element like this, or something it is in. */
const holds = (nodes: Iterable<Node>, what: string): boolean => [...nodes].some((n) => n.nodeType === 1 && ((n as Element).matches(what) || !!(n as Element).querySelector(what)));

/**
 * Nothing changed but what is in the box of a reply: a letter was typed, say.
 * That is no reason to look at Gmail again, and a look at every letter made
 * them late (live 2026-12-30). It is one where the box itself comes, goes or
 * is drawn anew, or the line under it says something else.
 */
export function onlyWriting(changes: readonly Change[]): boolean {
  return changes.length > 0 && changes.every(inWriting);
}
function inWriting({ target, addedNodes, removedNodes, attributeName }: Change): boolean {
  const at = target.nodeType === 1 ? (target as Element) : target.parentElement;
  if (!at || attributeName === 'contenteditable') return false;
  if (at.closest(`.M9 ${EDITOR}`)) return true;
  // (Gmail writes the class of the line at every key, too. What it says are its words.)
  if (at.closest('.M9 .oG')) return attributeName !== null;
  return !at.matches('.M9') && !!at.closest('.M9') && ![addedNodes, removedNodes].some((nodes) => holds(nodes, `.oG, ${EDITOR}`));
}

/** What was typed in a box, for as long as it is not known to be saved. */
interface Unsaved {
  box: HTMLElement;
  /** When the last of it was. */
  at: number;
  /** The text before the first of it. Null: not known, or no longer what Gmail has. */
  was: string | null;
  /** From then on it is waited for no longer. */
  until: number;
  words: Node | null;
  says: string;
  /** Since the last key: a save began, and the line said that one is over. */
  began: boolean;
  over: boolean;
}

export class Draft {
  /** The email that is up, in which view, and since when. */
  private id: string | null = null;
  private view: HTMLElement | null = null;
  private since = -Infinity;
  /** There was no box under it at the last look. */
  private none = false;
  /** The email that was left last with none under it, after it had been up for long enough to get one: no saved draft comes with it as Gmail is back at it. (r right after a trip, lib/screen/replyKeys.ts: left with nothing in its box, which nobody took for a new one, Gmail opened an empty window.) */
  private bare: string | null = null;
  /** The boxes that were seen under it: any other is one that was drawn since. */
  private seen = new WeakSet<HTMLElement>();
  private unsaved: Unsaved[] = [];
  /** When the user's hand was last in a box, and the text in it before that. */
  private hand = -Infinity;
  private before: { box: HTMLElement; text: string } | null = null;
  /** The user asked for a box, and none is there yet: until when it is waited for. */
  private due = -Infinity;
  /** The box under the email is a new one, and nothing was done in it but typing. */
  private fresh = false;
  /** The email is to be left: since when, and the text at that moment. */
  private asked: { at: number; text: string } | null = null;
  private typedOn = false;
  private refused = -Infinity;
  /** An Escape was taken as it went down: its going up is too. */
  private took = false;
  /** Discard was pressed. `told`: Gmail gives a notice of it, another than `was`. */
  private dropped: { box: HTMLElement; at: number; told: boolean; was: NoticeUp | null } | null = null;
  private stops: (() => void)[] = [];

  /** `settle`: a look at Gmail, now. */
  /** `said`: a box was discarded, and Gmail may say so in a notice, with an Undo in it, within `ms`. */
  constructor(
    private env: Env,
    private settle: () => void,
    private said: (ms: number) => void,
  ) {}

  /**
   * `begun`: the view of an email that may have been written under before
   * anybody here listened. What stands in a box there counts as typed just now.
   * It is saved by the time a save would have begun, where Gmail has saved
   * anything of it before (`kept`: a draft of that email, or the line is there),
   * and else once it says so. A box with no words that was never saved is a new
   * one with nothing in it, unless a save begins by then: of a file, say, or of
   * somebody it goes to as well.
   */
  start(begun: HTMLElement | null = null, kept = false): void {
    this.tend(begun);
    const boxes = begun ? boxesIn(begun) : [];
    for (const box of boxes) {
      const saved = kept || !!box.querySelector('.oG');
      const empty = !saved && !hasWords(box.querySelector(EDITOR)!);
      this.wrote(box, empty ? this.env.now() + SURE_MS : Infinity).over = saved;
      this.fresh = empty && boxes.length === 1;
    }
    const win = this.env.doc.defaultView;
    if (!win) return;
    const heard: Record<string, (e: Event) => void> = {
      keydown: (e) => (this.anew(e), this.touched(e), this.key(e as KeyboardEvent)),
      // (Gmail hears all of a key or nothing of it.)
      keyup: (e) => {
        if (!this.took || isOurs(e) || (e as KeyboardEvent).key !== 'Escape') return;
        this.took = false;
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      mousedown: (e) => (this.anew(e), this.pressed(e)),
      click: (e) => this.clicked(e),
      change: (e) => this.pressed(e),
      drop: (e) => (this.touched(e), this.pressed(e)),
      input: (e) => this.input(e),
    };
    for (const type of ['beforeinput', 'paste', 'cut', 'compositionstart', 'compositionend']) heard[type] = (e) => this.touched(e);
    for (const [type, fn] of Object.entries(heard)) win.addEventListener(type, fn, true);
    this.stops.push(() => {
      for (const [type, fn] of Object.entries(heard)) win.removeEventListener(type, fn, true);
    });
  }

  stop(): void {
    for (const s of this.stops.splice(0)) s();
    this.forget();
    this.id = this.view = null;
  }

  /** Something is written under the email that is not saved: it is that the email waits for, and not a box that is on its way out. */
  get writing(): boolean {
    return this.unsaved.length > 0;
  }

  /** At every look: what there is under the email in this view, and what the lines say. */
  tend(view: HTMLElement | null): void {
    if (!view) return;
    const id = emailIn(view);
    // (The head of an email can be gone for a moment while Gmail draws it anew.)
    if (id !== this.id && (id !== null || view !== this.view)) {
      this.forget();
      const now = this.env.now();
      if (!this.none && this.bare === this.id) this.bare = null;
      else if (this.none && now - this.since >= EARLY_MS) this.bare = this.id;
      this.id = id;
      this.since = now;
    }
    this.view = view;
    const boxes = boxesIn(view);
    this.none = !boxes.length;
    const anew = boxes.filter((box) => !this.seen.has(box));
    for (const box of boxes) this.seen.add(box);
    this.unsaved = this.unsaved.filter((u) => {
      if (!boxes.includes(u.box)) {
        // Drawn anew, it is another element. Else it is gone: sent, or discarded, or in a window of its own.
        const box = anew.shift();
        if (!box) return false;
        Object.assign(u, { box, words: null, says: '' });
      }
      return !this.saved(u) && this.env.now() < u.until;
    });
    if (this.due >= this.env.now() && boxes.length) {
      this.fresh = boxes.length === 1;
      this.due = -Infinity;
    }
    if (boxes.length !== 1 || lineOf(boxes[0]!).says) this.fresh = false;
  }

  /**
   * Whether the email in this view may be left now. Asked again and again, it
   * gives its answer within a few seconds. For an Undo a new box with nothing
   * in it is left alone: the user stays, and Gmail most likely does.
   */
  may(view: HTMLElement | null, why: Why = 'leave'): May {
    this.tend(view);
    const now = this.env.now();
    this.unsaved = this.unsaved.filter((u) => !this.undone(u));
    if (this.unsaved.length) {
      if (now - this.refused < SAME_MS) return 'no';
      this.asked ??= { at: now, text: this.text() };
      const saving = this.unsaved.every((u) => SAVING.test(lineOf(u.box).says));
      if (!this.typedOn && now - this.asked.at < (saving ? SLOW_SAVE_MS : SAVE_MS)) return 'soon';
      this.asked = null;
      this.typedOn = false;
      this.refused = now;
      return 'no';
    }
    this.asked = null;
    this.typedOn = false;
    if (this.fresh && why !== 'undo') {
      this.fresh = false;
      this.drop(boxesIn(view!)[0]!);
    }
    // (A change gets a notice of Gmail's with an Undo in it. One that is about the box must not be taken for that: it
    // is up before Gmail is told of the change.)
    if (this.dropped && now - this.dropped.at < (this.dropped.box.isConnected ? GONE_MS : why === 'change' && this.dropped.told && !isNewNotice(this.dropped.was, noticeUp(this.env.doc)) ? SAID_MS : 0)) return 'soon';
    this.dropped = null;
    return 'yes';
  }

  /** This new box is taken away, by its own Discard button. False: there is something of the user's in it. */
  private drop(box: HTMLElement): boolean {
    const button = hasWords(box.querySelector(EDITOR)!) ? null : box.querySelector(DISCARD);
    if (!button) return false;
    const told = !isBlank(textOf(box));
    this.dropped = { box, at: this.env.now(), told, was: noticeUp(this.env.doc) };
    pick(button);
    if (told) this.said(SAID_MS);
    return true;
  }

  private forget(): void {
    this.unsaved = [];
    this.before = this.asked = this.dropped = null;
    this.typedOn = this.fresh = false;
    this.due = -Infinity;
  }

  private text(): string {
    return this.unsaved.map((u) => textOf(u.box)).join();
  }

  /** What the line says since the last key: all of it is saved. */
  private saved(u: Unsaved): boolean {
    const { words, says } = lineOf(u.box);
    if (words !== u.words || says !== u.says) {
      Object.assign(u, { words, says });
      if (says) u.was = null;
      if (SAVING.test(says)) u.began = true;
      else if (says && u.began) return true;
      else if (says) u.over = true;
    }
    return u.over && !SAVING.test(says) && this.env.now() - u.at >= SURE_MS;
  }

  /** It was typed and taken out again before Gmail had any of it: the text is as it was. */
  private undone({ box, was }: Unsaved): boolean {
    if (was === null) return false;
    const text = textOf(box);
    return text === was || (isBlank(text) && isBlank(was));
  }

  // ---- the user's hands ----

  /** The user asks for something: it is waited for as long as the first time. */
  private anew(e: Event): void {
    if (!isOurs(e)) this.refused = -Infinity;
  }

  /** The user does something in a box that can change what is in it. */
  private touched(e: Event): void {
    const box = isOurs(e) ? null : boxOf(e.target);
    if (!box) return;
    this.hand = this.env.now();
    if (e.type !== 'compositionend' && !this.unsaved.some((u) => u.box === box)) this.before = { box, text: textOf(box) };
  }

  private input(e: Event): void {
    const box = isOurs(e) ? null : boxOf(e.target);
    if (!box || this.env.now() - this.hand > HAND_MS) return;
    const inText = !!(e.target as Element).closest(EDITOR);
    // (Gmail tells of input by itself, too: where nothing is another than before, nothing was typed.)
    if (inText && !this.unsaved.some((u) => u.box === box) && this.textBefore(box) === textOf(box)) return;
    const u = this.wrote(box, Infinity);
    if (!inText) u.was = null;
    if (!this.asked || (inText && this.asked.text === this.text())) return;
    this.typedOn = true;
    this.settle();
  }

  private textBefore(box: HTMLElement): string | null {
    return this.before?.box === box ? this.before.text : null;
  }

  /** Something came into this box just now, and none of it is saved. */
  private wrote(box: HTMLElement, until: number): Unsaved {
    const at = this.env.now();
    let u = this.unsaved.find((x) => x.box === box);
    if (!u) this.unsaved.push((u = { box, at, was: this.textBefore(box), until, words: null, says: '', began: false, over: false }));
    return Object.assign(u, { at, until: Math.max(u.until, until), began: false, over: false }, lineOf(box));
  }

  /** r, a, f: Gmail's keys for a reply, a reply to all, a forward. */
  private key(e: KeyboardEvent): void {
    if (isOurs(e)) return;
    const box = boxOf(e.target);
    // (A key on one of the buttons of the box: something may come of it that is not in the text.)
    if (box && !(e.target as Element).closest(EDITOR)) this.fresh = false;
    if (box && e.key === 'Escape' && !(e.ctrlKey || e.metaKey || e.altKey || e.isComposing)) return this.escaped(e, box);
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || !/^[raf]$/.test(letterOf(e))) return;
    if (!(e.target as Element | null)?.closest?.(`input, textarea, select, ${EDITOR}`)) this.asks();
  }

  /** Escape in a box. (What of Gmail's is open over the page, its suggestions for a name say, closes by it first.) */
  private escaped(e: KeyboardEvent, box: HTMLElement): void {
    const { doc } = this.env;
    if (popupUp(doc)) return;
    if (this.fresh && !this.unsaved.length && boxesIn(this.view!).includes(box) && this.drop(box)) {
      this.fresh = false;
      this.took = true;
      // (The box is there a moment longer. The next Escape is for the email all the same, however soon it comes.)
      focused(doc)?.blur();
      e.preventDefault();
      return e.stopImmediatePropagation();
    }
    this.env.after(0, () => {
      const has = focused(doc);
      if (boxOf(has) === box) has!.blur();
    });
  }

  private clicked(e: Event): void {
    if (isOurs(e)) return;
    if (asksToWrite(e.target)) this.asks();
  }

  /** One of the buttons of a box is pressed, a file is put to it. */
  private pressed(e: Event): void {
    if (isOurs(e)) return;
    const at = e.target as Element;
    let box = boxOf(at);
    if (e.type !== 'mousedown' || (box && !at.closest(EDITOR))) this.fresh = false;
    if (!hasFiles(e)) return;
    // (Where Gmail has the box that files are chosen with is not known. In a window of its own it is not the reply's.)
    if (!box && this.view && !at.closest('[role="dialog"]')) box = boxesIn(this.view)[0] ?? null;
    if (box) this.wrote(box, this.env.now() + FILE_MS).was = null;
  }

  /** The user asks for a new box. Not where there is one, or where one may be on its way that came with the email: that is a saved draft. */
  private asks(): void {
    const { view } = this;
    if (this.id === null || !view || (this.env.now() - this.since < EARLY_MS && this.bare !== this.id) || view.querySelector('.M9')) return;
    this.due = this.env.now() + COMES_MS;
  }
}

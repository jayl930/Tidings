/**
 * The caret that Gmail puts in a saved draft as its email comes up. Nobody
 * asked for it there, and with it every key would be typed into the draft:
 * the next j a letter in it, and saved (live 2026-12-16).
 *
 * - For a while after an email was asked for here, and once more from the
 *   moment it is up, a focus that goes into an editor in Gmail's column goes
 *   back to where it was, in the same step: no key comes in between. The
 *   draft stays on show.
 * - That ends with the mouse going down, and with any key that does not only
 *   read (r, a letter, Tab): the user may be on the way into it.
 * - An editor that is out of sight never has the caret, however long ago
 *   that was: our list stands in front of Gmail's column, or what Gmail has
 *   up there was opened behind it (away.ts). The keys are our list's then.
 *   (Someone who types in a message or in the search box meanwhile keeps
 *   the caret there, as ever: caret.ts sees to anything else Gmail opens.)
 * - Never while a syllable is being put together in it (Korean): moving the
 *   focus would break it off.
 *
 * And the caret of a reply the user is writing, over a way of ours to Gmail's
 * settings and back (lib/app/sorting.ts). Gmail has the box there again with its
 * whole text and gives it the focus, but the caret is at its start: the
 * next letters stood in front of the text (live 2026-12-31).
 * - It is noted as the tab leaves (`leaves`), as a place in the text: the box may
 *   be another element afterwards (textPlace.ts). Once Gmail has given the box
 *   of that email the focus, with the same text in it, the caret stands there
 *   again, and what was selected is. Nothing gets the focus for it here.
 * - Such a box is no draft that came up by itself: it keeps the caret, also
 *   while our list still stands in front of it.
 * - What is typed on meanwhile is for that box, and it is not there: the keys do
 *   nothing, neither of ours nor of Gmail's. They are not kept, for as a rule the
 *   user is on our own page then.
 * - It is over with the user's hand: the mouse going down, or any other key.
 * - Where the caret was in none of the fields of a reply, a draft that comes
 *   back with its email does not get it, as with any email that is opened.
 *
 * And the caret of a message in a window of its own, over the same way. That
 * window stays, with the same fields in it, but the focus goes: to a link of the
 * settings, back at the list to a row of it, where the next letter would do
 * something to mail, and with the next search to who the message goes to (live
 * 2027-01-01). So here the field gets it back, whichever of the window's it was,
 * as soon as the tab is back, and each time Gmail takes it once more.
 */
import type { ThreadId } from '../core/types';
import { BEHIND, gmailColumn, stageOf } from './column';
import { inMessage } from './compose';
import { cleanHash, emailIn, mainView } from './dom';
import { EDITOR } from './draft';
import type { Env } from './env';
import { typing } from './popups';
import { focused, focusOn, isLent, isOurs, keepFocus, letterOf } from './press';
import { pointAt, readText, type Point } from './textPlace';

/** For so long it is Gmail that puts it there, and not the user. */
export const HOLD_MS = 3_000;
/** Gmail has the box of a reply there again so long after the tab is back, or it does not come. (It took 0.2 s, live 2026-12-31. In a tab that is not in front it can take longer.) */
export const BACK_MS = 5_000;
/** Keys that only read: whoever presses them does not want to type. */
const READS = new Set([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'j', 'k', 'Shift']);
/** Keys that do nothing by themselves. */
const HELD = /^(Shift|Control|Alt|Meta|CapsLock)$/;
/** Keys of a text, wherever that is: they write something, or go about in it. */
const IN_TEXT = /^(.|Enter|Backspace|Delete|Tab|Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown|Dead|Process|Unidentified)$/u;

/** A reply: its email and its text, and where in that the selection began and where the caret was. */
interface Reply {
  id: ThreadId;
  text: string;
  at: readonly (number | null)[];
}
/** A field of a message in a window of its own, and the call that gives it the focus again as it was. */
interface Field {
  el: HTMLElement;
  back(): void;
}
/** What was being written as the tab was sent elsewhere. */
interface Left {
  what: Reply | Field;
  /** The addresses it was sent from and to. */
  ways: readonly string[];
  until: number;
  /** The box of the reply was there again, with the caret in it. */
  there: boolean;
}

/** Whatever the user does begins with one of these. */
const HANDS = ['mousedown', 'keydown', 'compositionstart'] as const;

/** Where the selection began, and where the caret is. */
const ends = ({ anchorNode, anchorOffset, focusNode, focusOffset }: Selection): Point[] => (anchorNode && focusNode ? [[anchorNode, anchorOffset], [focusNode, focusOffset]] : []);

export class DraftCaret {
  private until = -Infinity;
  /** A syllable is being put together. */
  private composing = false;
  private putting = false;
  /** Text written in the page itself, outside Gmail's column, that had the focus last, and the call that puts it back there with what was selected. */
  private text: Field | null = null;
  private left: Left | null = null;
  /** The box that was found again, until it is in sight. */
  private found: { el: HTMLElement; until: number } | null = null;
  /** The keys that were taken going down: Gmail hears all of a key or nothing of it. */
  private down = new Set<string>();
  private stops: (() => void)[] = [];

  constructor(private env: Env) {}

  start(): void {
    const { doc } = this.env;
    const win = doc.defaultView;
    if (!win) return;
    const heard: Record<string, (e: Event) => void> = {
      focusin: (e) => this.into(e as FocusEvent),
      mousedown: (e) => void (isOurs(e) || this.ends()),
      keydown: (e) => void (isOurs(e) || this.reads(e as KeyboardEvent) || this.ends()),
      compositionstart: () => void (this.composing = true),
      compositionend: () => void (this.composing = false),
    };
    const note = (): void => {
      if (this.putting) return;
      const at = focused(doc);
      if (at?.isContentEditable && !this.isDraft(at)) this.text = { el: at, back: keepFocus(doc) };
      // (In a tab that is not in front the browser tells of no focus, but of this.)
      else if (at && !this.returns()) this.isBack(at);
    };
    const hand = (e: Event): void => {
      if (isOurs(e) || HELD.test((e as KeyboardEvent).key ?? '')) return;
      const { code, repeat } = e as KeyboardEvent;
      // (That it went up is never told where the window had lost the focus by then.)
      if (!repeat) this.down.delete(code);
      if (e.type === 'keydown' && (this.isLost(e as KeyboardEvent) || this.down.has(code))) this.takes(e as KeyboardEvent);
      else this.left = null;
    };
    const rest = (e: Event): void => {
      const { code } = e as KeyboardEvent;
      if (isOurs(e) || !this.down.has(code)) return;
      this.takes(e as KeyboardEvent);
      if (e.type === 'keyup') this.down.delete(code);
    };
    for (const [type, fn] of Object.entries(heard)) win.addEventListener(type, fn, true);
    for (const type of HANDS) win.addEventListener(type, hand, true);
    for (const type of ['keypress', 'keyup']) win.addEventListener(type, rest, true);
    doc.addEventListener('selectionchange', note);
    this.stops.push(() => {
      for (const [type, fn] of Object.entries(heard)) win.removeEventListener(type, fn, true);
      for (const type of HANDS) win.removeEventListener(type, hand, true);
      for (const type of ['keypress', 'keyup']) win.removeEventListener(type, rest, true);
      doc.removeEventListener('selectionchange', note);
    });
  }

  stop(): void {
    for (const s of this.stops.splice(0)) s();
    this.ends();
    this.down.clear();
    this.text = this.left = this.found = null;
  }

  /** An email was asked for here, or it is up now: what Gmail does with the caret from here on is its own doing. */
  opens(): void {
    this.until = this.env.now() + HOLD_MS;
  }

  /** At every look: an editor that went out of sight with the caret in it has it no more. */
  tend(): void {
    this.returns();
    const at = focused(this.env.doc);
    if (at && !this.composing && this.isDraft(at) && !this.isBack(at) && this.isHeld()) at.blur();
    if (stageOf(this.env.doc)?.startsWith('read')) this.found = null;
  }

  /**
   * The tab is about to be sent to this address, and is to come back. The call
   * it returns says that it does, or that the user has gone somewhere else.
   */
  leaves(to: string): (back: boolean) => void {
    const { doc } = this.env;
    this.left = null;
    const box = focused(doc);
    if (box && inMessage(box)) return this.waits(to, { el: box, back: keepFocus(doc) });
    const id = this.emailUp();
    const sel = doc.getSelection();
    if (!box || !this.isDraft(box)) return (back) => void (back && this.opens());
    if (!box.matches(EDITOR) || id === null || !sel) return () => {};
    const { text, at } = readText(box, ends(sel));
    if (at.length < 2 || at.includes(null)) return () => {};
    return this.waits(to, { id, text, at });
  }

  private waits(to: string, what: Reply | Field): (back: boolean) => void {
    const left: Left = (this.left = { what, ways: [cleanHash(this.env.hash()), to], until: Infinity, there: false });
    return (back) => {
      if (this.left !== left) return;
      if (back) left.until = this.env.now() + BACK_MS;
      else this.left = null;
      this.returns();
    };
  }

  /** The tab is back, and the field of the message they were writing has not the focus: it gets it. */
  private returns(): boolean {
    const { left } = this;
    if (!left || !('el' in left.what) || left.until === Infinity || !this.due || focused(this.env.doc) === left.what.el) return false;
    this.putting = true;
    left.what.back();
    this.putting = false;
    return true;
  }

  /** The user was writing, and the tab is on that way or their box may still come. */
  private get due(): boolean {
    return !!this.left && this.env.now() < this.left.until && this.left.ways.includes(cleanHash(this.env.hash()));
  }

  /** It was typed for the box that is not there. */
  private isLost(e: KeyboardEvent): boolean {
    return this.due && !this.left!.there && IN_TEXT.test(e.key) && !(e.ctrlKey || e.metaKey || e.altKey) && !typing(this.env.doc, e);
  }

  private takes(e: KeyboardEvent): void {
    this.down.add(e.code);
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  private emailUp(): ThreadId | null {
    const view = mainView(this.env.doc);
    return view && emailIn(view);
  }

  /** This is the box the user was writing in as the tab was sent elsewhere: the caret stands where it was, wherever Gmail has put it. (Unless they have written on by now.) */
  private isBack(at: HTMLElement): boolean {
    const { left, found } = this;
    if (!left && found?.el === at) return this.env.now() < found.until;
    if (!left || !('id' in left.what) || !this.due || !at.matches(EDITOR) || !this.isDraft(at) || this.emailUp() !== left.what.id) return false;
    const sel = this.env.doc.getSelection();
    const now = readText(at, sel ? ends(sel) : []);
    const { what } = left;
    if (now.text !== what.text) return false;
    // (On the way out Gmail has the old one on show for a moment more.)
    if (left.until < Infinity) {
      left.there = true;
      this.found = { el: at, until: left.until };
    }
    if (sel && what.at.some((place, i) => place !== now.at[i])) {
      const [from, to] = what.at.map((place) => pointAt(at, now, place!)) as [Point, Point];
      this.putting = true;
      sel.setBaseAndExtent(...from, ...to);
      this.putting = false;
    }
    return true;
  }

  private ends(): void {
    this.until = -Infinity;
  }

  private reads(e: KeyboardEvent): boolean {
    return READS.has(letterOf(e)) && !(e.ctrlKey || e.metaKey || e.altKey);
  }

  /** An editor in Gmail's column, or a field of its box. (A message in a window of its own is none.) */
  private isDraft(at: HTMLElement): boolean {
    return (at.isContentEditable || at.matches('[role="textbox"], .M9 input, .M9 textarea')) && !!gmailColumn(this.env.doc)?.contains(at) && !at.closest('[role="dialog"]');
  }

  private isHeld(): boolean {
    const { doc } = this.env;
    const stage = stageOf(doc);
    return this.env.now() < this.until || stage === 'list' || stage === 'list-split' || doc.documentElement.hasAttribute(BEHIND);
  }

  private into(e: FocusEvent): void {
    const to = e.target as HTMLElement;
    this.composing = false;
    if (this.putting || isLent() || this.returns() || !this.isDraft(to) || this.isBack(to) || !this.isHeld()) return;
    const from = e.relatedTarget as HTMLElement | null;
    this.putting = true;
    if (from && this.text?.el === from) this.text.back();
    else if (from?.isConnected && !this.isDraft(from)) focusOn(from);
    else to.blur();
    this.putting = false;
    // (Gmail puts the caret at its place in the text right after that, and the focus comes along with it.)
    this.env.after(0, () => this.tend());
  }
}

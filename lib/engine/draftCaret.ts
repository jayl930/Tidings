/**
 * The caret that Gmail puts in a saved draft as its email comes up. Nobody
 * asked for it there, and with it every key would be typed into the draft:
 * the next j a letter in it, and saved (live 2026-12-16, in the structure
 * in use: lib/keys/readerHold.ts).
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
 */
import { BEHIND, gmailColumn, stageOf } from './column';
import type { Env } from './env';
import { focused, focusOn, isLent, isOurs, keepFocus, letterOf } from './press';

/** For so long it is Gmail that puts it there, and not the user. */
export const HOLD_MS = 3_000;
/** Keys that only read: whoever presses them does not want to type. */
const READS = new Set([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'j', 'k', 'Shift']);

export class DraftCaret {
  private until = -Infinity;
  /** A syllable is being put together. */
  private composing = false;
  private putting = false;
  /** Text written in the page itself, outside Gmail's column, that had the focus last, and the call that puts it back there with what was selected. */
  private text: { el: HTMLElement; back(): void } | null = null;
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
      const at = focused(doc);
      if (at?.isContentEditable && !this.isDraft(at)) this.text = { el: at, back: keepFocus(doc) };
    };
    for (const [type, fn] of Object.entries(heard)) win.addEventListener(type, fn, true);
    doc.addEventListener('selectionchange', note);
    this.stops.push(() => {
      for (const [type, fn] of Object.entries(heard)) win.removeEventListener(type, fn, true);
      doc.removeEventListener('selectionchange', note);
    });
  }

  stop(): void {
    for (const s of this.stops.splice(0)) s();
    this.ends();
    this.text = null;
  }

  /** An email was asked for here, or it is up now: what Gmail does with the caret from here on is its own doing. */
  opens(): void {
    this.until = this.env.now() + HOLD_MS;
  }

  /** At every look: an editor that went out of sight with the caret in it has it no more. */
  tend(): void {
    const at = focused(this.env.doc);
    if (at && !this.composing && this.isDraft(at) && this.isHeld()) at.blur();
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
    if (this.putting || isLent() || !this.isDraft(to) || !this.isHeld()) return;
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

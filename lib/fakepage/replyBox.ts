/**
 * The box of a reply in Gmail's reader, for the stand-in page: the one the
 * user opens (r, a, f, or Gmail's buttons at the end of the email), and the
 * one with a saved draft that comes with its email. A page has none of it
 * until a scene asks for it (`on`, `saved`).
 *
 * What it goes by, seen on real Gmail (2026-12-16, 2026-12-19; the same as in
 * the stand-in page of the first browser scripts, gone since):
 * - The box (div.M9) holds the text (contenteditable) and a Discard button
 *   (div.oh.J-Z-I) in one part of it, and outside that part the line that
 *   says how far Gmail is with saving it (span.oG): it is there only from
 *   the first save on.
 * - What is typed is saved some 2.3s after the last key: "Draft saving...",
 *   10 to 50ms later "Draft saved" (live round 14), gone again 2s later. The
 *   line has its class written at every key as well (live 2026-12-30).
 *   Escape in the box takes the caret out of it.
 * - Sent elsewhere by its address while something in the box is not saved,
 *   Gmail stays: the address is the new one, and the email and its box stay
 *   on show, for good (4 of 4, for the inbox's list and for another email).
 *   No other window comes of it. It saves the reply 38 to 55ms after that.
 * - As a new box opens Gmail tells of input that nobody typed, and it writes
 *   the forwarded email into the box of a forward. Such a box is never
 *   saved as long as nothing is typed in it.
 * - The caret goes into a saved draft by itself, some 150ms after its email
 *   is up. (Its box is drawn a moment after the email: here on purpose, so
 *   that nobody takes a look too early for the last word.)
 * - So it does with a reply whose email Gmail was sent away from and back: the
 *   box is there again with its whole text, lines and all, and with the focus,
 *   and the caret is at its start, wherever it was (live 2026-12-31, by way of
 *   the settings, away for 0.35 to 0.6s). It is another element there, with the
 *   same markup (live 2027-01-01, 5 of 5).
 * - The box has a second field one can write in (div.Pv5YRd), which is not
 *   the reply's (live round 14).
 * - Discarded, an empty box is gone after 31ms, without a word. One with
 *   text in it gets a notice, "Draft discarded" with an Undo, 52 to 72ms
 *   after the press (live round 14).
 * - Sent, by its Send button (div.aoO, live 2026-12-30) or with Ctrl Enter, the
 *   box is gone, and "Message sent" with an Undo comes once it is. (How long
 *   that takes was not measured: `sendMs`. Here its Undo brings the draft back.)
 * - The row of a conversation with a draft in it has a mark after the names
 *   (page.ts draws it from `saved`). The row of the list that is kept behind
 *   the email is not drawn again for a draft that comes or goes: it was seen
 *   to say "Draft" until the tab was loaded anew (live 2026-12-25, 2 of 3).
 * - Gmail's own way back from the email (its Back button, u), with something
 *   in the box that is not saved, or with a new box and nothing in it, opens
 *   an empty New Message window, and the email stays.
 *
 * Harsher than what was seen, on purpose, where nothing is known: an email
 * that is left by its address before its box is saved loses what was typed
 * (`lost`), and a new box with nothing in it that is left so opens an empty
 * window as well (`blank`). Discard takes all three of the mouse's events.
 */
import type { ThreadId } from '../core/types';

/** What Gmail's page is to the box. */
export interface ReplyPage {
  readonly doc: Document;
  /** `fn` runs `ms` from now. */
  after(ms: number, fn: () => void): void;
  /** Something under this element changed: whoever watches it is told. */
  touch(el: Node): void;
  /** Gmail's notice says this, with an Undo that takes back no change to mail: `undone` runs with it. */
  note(words: string, undone: () => void): void;
}

/** What was typed in a box, and in which email. */
export interface Typed {
  id: ThreadId;
  text: string;
}

/** Gmail begins to save this long after the last key, and is done with it so much later. */
export const SAVE_MS = 2300;
export const SAVING_MS = 25;
/** Sent elsewhere before that, it saves at once, and is done with it so much later. */
const HELD_MS = 45;
/** A box the user asks for is there after this long, and one that was discarded gone. */
export const BOX_MS = 100;
export const GONE_MS = 31;
/** A saved draft is drawn this long after its email is up. */
const DRAWN_MS = 40;

const FORWARDED = '---------- Forwarded message ---------';

interface Box {
  id: ThreadId;
  el: HTMLElement;
  editor: HTMLElement;
  /** What Gmail has of it. Null: it was never saved. */
  kept: string | null;
  /** The user wrote something in it. */
  typed: boolean;
  /** Counts what was typed: a save that was overtaken by more does not cover it. */
  edits: number;
  covered: number;
  /** The last of it that a save was begun for. */
  saving: number;
}

export class ReplyBoxes {
  /** The user can open a box: r, a and f are Gmail's keys for it, and there are buttons at the end of an email. */
  on = false;
  /** The drafts Gmail has, by the email they answer. */
  readonly saved = new Map<ThreadId, string>();
  /** The same with their lines, for those that were written here. */
  private lines = new Map<ThreadId, { text: string; html: string }>();
  /** Gmail gets through to its server. Not so: nothing is ever saved. */
  online = true;
  /** How long a save takes. */
  savingMs = SAVING_MS;
  /** Escape leaves the browser's focus on the box itself. (Not looked up on real Gmail: it took more than one there.) */
  lingers = false;
  /** Gmail takes the files that are put to a box, and saves the reply with them. */
  takesFiles = true;
  /** The caret goes into a saved draft this long after its email is up. */
  caretMs = 150;
  /** A box that was discarded with text in it gets a notice with an Undo, that much after it went (ms). */
  says = 22;
  /** How long it takes until Gmail says that a message was sent. */
  sendMs = 1500;
  /** The messages that were sent, and not taken back. */
  readonly sent: Typed[] = [];
  /** What was typed in an email that was left before it was saved: gone. */
  readonly lost: Typed[] = [];
  /** The boxes that were discarded, with what the user had written in them. */
  readonly discarded: Typed[] = [];
  /** How many empty New Message windows came of it. */
  blank = 0;
  /** How often Gmail was sent elsewhere by its address and stayed, as something was not saved. */
  held = 0;

  private box: Box | null = null;
  /** The email that is up, and the view it is in. */
  private up: { id: ThreadId; view: HTMLElement } | null = null;
  /** Gmail itself is telling of input. */
  private own = false;

  constructor(private page: ReplyPage) {
    const { doc } = page;
    doc.addEventListener('keydown', (e) => {
      const at = e.target as Element | null;
      if (!this.on || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || at?.closest?.('input, textarea, [contenteditable="true"]')) return;
      if (e.key === 'r' || e.key === 'a' || e.key === 'f') this.asked(e.key === 'f');
    });
    // (The page of a unit test has nothing that writes for a script. In a browser that is the browser's.)
    if (!doc.execCommand) {
      doc.execCommand = (does: string, _ui?: boolean, words = ''): boolean => {
        const at = doc.activeElement as HTMLInputElement | null;
        if (!at?.matches('input, [contenteditable="true"]')) return false;
        const text = at.matches('input') ? 'value' : 'textContent';
        const was = at[text] ?? '';
        at[text] = does === 'delete' ? was.slice(0, -1) : was + (does === 'insertParagraph' ? '\n' : words);
        at.dispatchEvent(new (doc.defaultView!.Event)('input', { bubbles: true }));
        return true;
      };
    }
    doc.addEventListener('click', (e) => {
      const button = (e.target as Element | null)?.closest?.('.ams');
      if (button) this.asked(button.classList.contains('bkG'));
    });
    // A tab with something unsaved in it is not closed or loaded again without a word.
    doc.defaultView?.addEventListener('beforeunload', (e) => {
      if (this.unsaved()) e.preventDefault();
    });
  }

  /** The text in the box that is up. Null: there is none. */
  get text(): string | null {
    return this.box?.editor.textContent ?? null;
  }

  /** The editor of the box that is up, for the hands of a test. */
  get editor(): HTMLElement | null {
    return this.box?.editor ?? null;
  }

  /** What is written in the box that is up is not all with Gmail yet. */
  unsaved(): boolean {
    return !!this.box && this.box.edits !== this.box.covered;
  }

  /** An email came up in this view. */
  came(view: HTMLElement, id: ThreadId): void {
    const up = (this.up = { id, view });
    if (this.on) {
      const end = this.page.doc.createElement('div');
      end.className = 'amn';
      end.innerHTML = '<span class="ams bkH" role="link" tabindex="0">Reply</span><span class="ams bkG" role="link" tabindex="0">Forward</span>';
      view.append(end);
    }
    const kept = this.saved.get(id);
    if (kept === undefined) return;
    this.page.after(DRAWN_MS, () => {
      if (this.up === up && !this.box) this.draw(kept, true);
    });
    this.page.after(this.caretMs, () => {
      const editor = this.up === up && this.box?.editor;
      // (Whoever has clicked into it by then keeps their place.)
      if (!editor || this.page.doc.activeElement === editor) return;
      editor.focus();
      if (this.page.doc.activeElement === editor) this.page.doc.getSelection()?.collapse(editor, 0);
    });
  }

  /** The email that was up is left. */
  left(): void {
    const { box } = this;
    this.up = this.box = null;
    if (!box) return;
    if (box.edits !== box.covered) this.lost.push({ id: box.id, text: box.editor.textContent ?? '' });
    else if (box.kept === null) this.blank++;
  }

  /** Gmail's own way back from the email: true, and it stays, with an empty window opened over it. */
  refuses(): boolean {
    const { box } = this;
    if (!box || (box.kept !== null && !this.unsaved())) return false;
    this.blank++;
    return true;
  }

  /** A box is open under the email. */
  get writing(): boolean {
    return this.box !== null;
  }

  /**
   * Gmail's address names something else: true, and the email stays with its
   * box, as something in that is not saved. It is saved right away then.
   */
  holds(): boolean {
    const { box } = this;
    if (!box || !this.unsaved()) return false;
    this.held++;
    this.save(box, HELD_MS);
    return true;
  }

  /** The user wants to write a reply, or to forward the email. */
  private asked(forward: boolean): void {
    const { up } = this;
    if (!up) return;
    this.page.after(BOX_MS, () => {
      if (this.up !== up) return;
      if (this.box) return this.box.editor.focus();
      const { editor } = this.draw('', false);
      editor.focus();
      this.told(editor);
      if (!forward) return;
      editor.innerHTML = `<br><div class="gmail_quote">${FORWARDED}</div>`;
      this.told(editor);
    });
  }

  /** Gmail tells of input by itself. */
  private told(editor: HTMLElement): void {
    const { defaultView } = this.page.doc;
    this.own = true;
    editor.dispatchEvent(new defaultView!.Event('input', { bubbles: true }));
    this.own = false;
    this.page.touch(editor);
  }

  private draw(text: string, kept: boolean): Box {
    const { doc } = this.page;
    const { id, view } = this.up!;
    const el = doc.createElement('div');
    el.className = 'M9';
    el.tabIndex = -1;
    el.innerHTML =
      '<div class="fake-reply-body"><input class="agP" aria-label="To recipients"><div role="textbox" contenteditable="true" class="Pv5YRd TIYGAd UNQklc"></div><div role="textbox" contenteditable="true" g_editable="true" aria-label="Message Body" class="Am Al editable"></div>' +
      '<div role="button" class="ajR" tabindex="0" aria-label="Show trimmed content"></div><div class="oh J-Z-I" role="button" tabindex="1" aria-label="Discard draft"></div><div class="T-I J-J5-Ji aoO v7 T-I-atl L3" role="button" tabindex="1" aria-label="Send"></div></div>';
    const editor = el.querySelector<HTMLElement>('.Am')!;
    const lines = this.lines.get(id);
    if (kept && lines?.text === text) editor.innerHTML = lines.html;
    else editor.textContent = text;
    const box: Box = (this.box = { id, el, editor, kept: kept ? text : null, typed: false, edits: 0, covered: 0, saving: 0 });
    el.addEventListener('input', () => {
      if (this.own) return;
      const line = el.querySelector('.oG');
      line?.setAttribute('class', line.className);
      this.page.touch(box.editor);
      this.wrote(box);
    });
    el.addEventListener('drop', (e) => this.takesFiles && !!(e as DragEvent).dataTransfer?.files.length && this.wrote(box));
    editor.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      editor.blur();
      if (this.lingers) el.focus();
    });
    el.querySelector('.aoO')!.addEventListener('click', () => this.send(box));
    el.querySelector('.aoO')!.addEventListener('keydown', (e) => (e as KeyboardEvent).key === 'Enter' && this.send(box));
    editor.addEventListener('keydown', (e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && this.send(box));
    const heard: string[] = [];
    for (const type of ['mousedown', 'mouseup', 'click']) {
      el.querySelector('.oh')!.addEventListener(type, () => {
        heard.push(type);
        if (heard.slice(-3).join() === 'mousedown,mouseup,click') this.page.after(GONE_MS, () => this.discard(box));
      });
    }
    view.append(el);
    this.page.touch(view);
    return box;
  }

  private send(box: Box): void {
    if (this.box !== box) return;
    const message: Typed = { id: box.id, text: box.editor.textContent ?? '' };
    this.saved.delete(box.id);
    this.box = null;
    box.el.remove();
    this.sent.push(message);
    this.page.after(this.sendMs, () =>
      this.page.note('Message sent.', () => {
        this.sent.splice(this.sent.indexOf(message), 1);
        this.restore(message.id, message.text);
      }),
    );
    this.page.touch(this.up!.view);
  }

  private discard(box: Box): void {
    if (this.box !== box) return;
    this.discarded.push({ id: box.id, text: box.typed ? (box.editor.textContent ?? '') : '' });
    const kept = this.saved.get(box.id);
    this.saved.delete(box.id);
    this.box = null;
    box.el.remove();
    if (box.editor.textContent) this.page.after(this.says, () => this.page.note('Draft discarded', () => kept !== undefined && this.restore(box.id, kept)));
    this.page.touch(this.up!.view);
  }

  /** Its Undo was pressed: the draft is there again, and its box, where its email is still up. */
  private restore(id: ThreadId, text: string): void {
    this.saved.set(id, text);
    if (this.up?.id === id && !this.box) this.draw(text, true);
  }

  /** The user wrote something: it is saved once no key was pressed for a while. */
  private wrote(box: Box): void {
    box.typed = true;
    const me = ++box.edits;
    this.say(box, '');
    this.page.after(SAVE_MS, () => box.edits === me && box.saving !== me && this.save(box, this.savingMs));
  }

  /** What is written there by now goes to Gmail's server. */
  private save(box: Box, ms: number): void {
    if (this.box !== box || !this.online) return;
    const me = (box.saving = box.edits);
    this.say(box, 'Draft saving\u2026');
    const { textContent, innerHTML: html } = box.editor;
    const text = textContent ?? '';
    this.page.after(ms, () => {
      this.saved.set(box.id, (box.kept = text));
      this.lines.set(box.id, { text, html });
      box.covered = me;
      if (this.box !== box) return;
      this.say(box, 'Draft saved');
      this.page.after(2000, () => box.edits === me && this.say(box, ''));
    });
  }

  /** The line under the box says this. It is drawn with the first thing it has to say. */
  private say(box: Box, words: string): void {
    let line = box.el.querySelector('span.oG');
    if (!line && !words) return;
    if (!line) {
      line = this.page.doc.createElement('span');
      line.className = 'oG aOy';
      box.el.append(line);
    }
    line.textContent = words;
    this.page.touch(box.el);
  }
}

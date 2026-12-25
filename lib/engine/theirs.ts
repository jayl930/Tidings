/**
 * A view of Gmail's own on show (Sent, Drafts, a label, a search, All
 * Mail, Trash) with our panel beside it: what the few keys of ours do there
 * that are about what Gmail shows. The core knows nothing of that mail. It
 * is Gmail that does it, told by its own keys and buttons, to what its own
 * keys are about there.
 *
 * - Gmail's keys that change mail are about the ticked rows, else the email
 *   that is up (in its reader, or in the pane beside the list). With only
 *   its cursor on a row they do nothing ("No conversations selected"): there
 *   the row's own buttons are pressed. It shows a cursor only where its keys
 *   are turned on.
 * - Nothing here may delete for good. Gmail's Delete does in Trash and in
 *   Spam, and discarding a draft does: in those lists, in a search of them,
 *   and for mail that says it is in one of them, nothing is pressed.
 *   (Gmail's button "Delete forever" has a number of its own, 17, and is
 *   known nowhere here: dom.ts.)
 * - The arrows down and up move Gmail's cursor by themselves only while the
 *   browser's focus is in the list. From the page itself, where the focus
 *   is after a list was drawn anew, they went to Gmail's menu at the left
 *   (live, in the structure in use): there j and k are pressed for them.
 * - A key pressed in Gmail's menu at the left is about that menu.
 */
import { cleanHash, cursorRow, emailIn, isList, isTicked, listButton, mainView, readerButton, rowButton, rowEls } from './dom';
import { PANEL_ID } from './column';
import type { Env } from './env';
import { press, pressKey, tap } from './press';

/** The words of an address, as they were typed. */
function wordsIn(hash: string): string {
  const at = cleanHash(hash).toLowerCase().replace(/\+/g, ' ');
  try {
    return decodeURIComponent(at);
  } catch {
    return at;
  }
}

/** Trash or Spam, or a search in one of them: Gmail deletes for good there. */
export const inTrashOrSpam = (hash: string): boolean => /^(trash|spam)(\/|$)|\bin:"?(trash|spam)\b|\bsubset=(trash|spam)\b/.test(wordsIn(hash));
/** The drafts, or a search for them: they are discarded for good. */
export const inDrafts = (hash: string): boolean => /^drafts(\/|$)|\bin:"?drafts?\b|\bis:drafts?\b|\bsubset=drafts?\b/.test(wordsIn(hash));

export class Theirs {
  /** `leave`: what it is given takes Gmail from the email that is up. It runs once that can be left (gmailPort.ts). */
  constructor(
    private env: Env,
    private leave: (go: () => void) => void = (go) => go(),
  ) {}

  private view(): HTMLElement | null {
    return mainView(this.env.doc);
  }

  /** An email is up in the view on show: in Gmail's reader, or in the pane beside its list. */
  email(): boolean {
    const view = this.view();
    return !!view && emailIn(view) !== null;
  }

  /** The browser's focus is in the view itself or in our panel, or on nothing at all: a key there is about the list. */
  here(): boolean {
    const at = this.env.doc.activeElement;
    return this.onPage(at) || !!at!.closest(`div[role="main"], #${PANEL_ID}`);
  }

  /** The focus is on nothing: on the page itself, or on the empty place at its end where Gmail leaves it. */
  private onPage(at: Element | null): boolean {
    const { doc } = this.env;
    if (!at || at === doc.body || at === doc.documentElement) return true;
    return at.tagName === 'DIV' && !at.className && !at.getAttribute('role') && at.parentElement?.parentElement === doc.body && !at.textContent?.trim();
  }

  /** The list on show has nothing in it, and says so. */
  empty(): boolean {
    const view = this.view();
    return !!view && isList(view) && !rowEls(view).length && !!view.querySelector('td.TC');
  }

  /**
   * An arrow down or up: Gmail's cursor goes a row on, or, with an email
   * beside the list, the next email comes up. False: Gmail does it by
   * itself, or the key is about something else (its reader scrolls).
   */
  move(by: 1 | -1): boolean {
    const view = this.view();
    if (!view || !isList(view) || !rowEls(view).length) return false;
    const at = this.env.doc.activeElement;
    const button = at?.closest('div[role="main"] [gh="tm"] [role="button"]') as HTMLElement | null | undefined;
    if (emailIn(view) === null && !this.onPage(at) && !(button && button.getAttribute('aria-expanded') !== 'true')) return false;
    if (emailIn(view) !== null && !this.here()) return false;
    button?.blur();
    this.leave(() => pressKey(this.env.doc, by > 0 ? 'j' : 'k'));
    return true;
  }

  /** The email of the row under Gmail's cursor opens. False: the cursor is on none. */
  open(): boolean {
    const view = this.view();
    if (!view || !isList(view) || !cursorRow(view) || !this.here()) return false;
    pressKey(this.env.doc, 'o');
    return true;
  }

  /** The email that is up closes, and the list it was opened from is back: by Gmail's Back button, or, for one in the pane, which has none, by its key. */
  close(): void {
    const { doc } = this.env;
    const view = this.view();
    const back = doc.querySelector('div.aeH div[gh="mtb"] div.T-I[act="19"]');
    this.leave(() => (back && view && !isList(view) ? press(back) : pressKey(doc, 'u')));
  }

  /** Gmail's own key for deleting does it for good here. */
  forGood(): boolean {
    const view = this.view();
    return inTrashOrSpam(this.env.hash()) || (!!view && !isList(view) && this.gone(view));
  }

  /** Its chips say that it is in Trash or in Spam: a row, or an email that is up. */
  private gone(at: Element): boolean {
    // (In English, and as Gmail's menu names them in the language of the page.)
    const names = ['Trash', 'Spam', ...['trash', 'spam'].map((folder) => this.env.doc.querySelector(`a.J-Ke[href$="#${folder}"]`)?.textContent?.trim())];
    return [...at.querySelectorAll('.at[title], .hN[data-name]')].some((chip) => names.includes((chip.getAttribute('title') ?? chip.getAttribute('data-name'))!.trim()));
  }

  /**
   * The row under Gmail's cursor is archived, or goes to Trash, where
   * Gmail's own key for it would do nothing. False: rows are ticked or an
   * email is up, and that key does it, or there is no such row, or none
   * that may be touched.
   */
  row(act: 'archive' | 'trash'): boolean {
    const view = this.view();
    if (!view || !isList(view) || !this.here() || emailIn(view) !== null || rowEls(view).some(isTicked) || this.forGood()) return false;
    if (act === 'trash' && inDrafts(this.env.hash())) return false;
    const row = cursorRow(view);
    const button = row && !this.gone(row) && rowButton(row, act);
    if (button) tap(button);
    return !!button;
  }

  /** What Gmail's keys are about goes to Trash, or the row under its cursor. Nothing happens where there is no such mail, or where it would be deleted for good. */
  remove(): void {
    const { doc } = this.env;
    const view = this.view();
    if (!view || this.forGood() || inDrafts(this.env.hash())) return;
    if (!isList(view)) {
      const button = readerButton(doc, 'trash');
      if (button && emailIn(view) !== null) this.leave(() => press(button));
      return;
    }
    const ticked = rowEls(view).filter(isTicked);
    if (ticked.length || emailIn(view) !== null) {
      const button = listButton(view, 'trash');
      if (button && !ticked.some((tr) => this.gone(tr))) this.leave(() => press(button));
      return;
    }
    this.row('trash');
  }
}

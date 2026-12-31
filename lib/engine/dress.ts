/**
 * The lists of Gmail's own views (Sent, Drafts, All mail...) in the look
 * of our list: a header with the view's name over it, as our list has one,
 * and its rows drawn as ours are. The look, and nothing else: the list, its
 * toolbar, its keys and all that a click does are Gmail's.
 *
 * The header is a box of ours at the top of Gmail's column, over its card
 * (what is drawn in it: lib/widgets/viewHeader.ts). How high its list is Gmail
 * works out by script, from where the list begins, and only when it hears that
 * the window has another size: without that the end of the list was 44px below
 * the window (live, 2026-12-31). So it is told when the header comes and when
 * it goes.
 *
 * How the rows look is in look.ts, by the word on the page's root element.
 */
import { viewAt, type GmailView } from '../core/gmailViews';
import { DRESSED, gmailColumn, VIEW_HEAD_ID } from './column';
import { cleanHash, isList, mainView } from './dom';
import { resized } from './press';

/**
 * The view of Gmail's own whose list is on show, going by the address. Null:
 * something else is, an email opened from that list too. (That one takes the
 * list's place, but in Gmail's split layout, where it stands beside it.) An empty
 * list has no table, and an email that was only just asked for has the
 * list still there.
 */
export function listedView(doc: Document, hash: string): GmailView | null {
  const at = cleanHash(hash);
  const view = mainView(doc);
  const list = !!view && (isList(view) || (/^\w+(\/p\d+)?$/.test(at) && !view.querySelector('h2.hP')));
  return list ? viewAt(at) : null;
}

/** The box of the header, on the page or not. */
export class Dress {
  private box: HTMLElement;

  constructor(private doc: Document) {
    // (One left behind by an earlier run of this code goes.)
    doc.getElementById(VIEW_HEAD_ID)?.remove();
    this.box = doc.createElement('div');
    this.box.id = VIEW_HEAD_ID;
  }

  /** What the header is drawn in. */
  get place(): HTMLElement {
    return this.box;
  }

  /** Gmail's list is in our look from now on, or as Gmail has it. */
  wear(on: boolean): void {
    const column = on ? gmailColumn(this.doc) : null;
    const was = this.box.parentElement;
    this.doc.documentElement.toggleAttribute(DRESSED, !!column);
    if (was === column && (!column || column.firstElementChild === this.box)) return;
    if (column) column.prepend(this.box);
    else this.box.remove();
    resized(this.doc);
  }
}

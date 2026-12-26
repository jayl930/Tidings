/**
 * Gmail's page for a test without a browser: drawn in a document of its
 * own (happy-dom), in a tab whose history is kept here and can be looked
 * at, on the clock the test moves (lib/sim's Sched).
 */
import { Window } from 'happy-dom';
import type { Grouping } from '../core/bundles';
import type { Sched } from '../sim/sched';
import { FakePage, type Quirks } from './page';
import { ModelTab } from './tab';

/**
 * In a menu that is there and hidden by `visibility`, by whoever's style
 * sheet: nothing in it takes the focus either (measured live with Gmail's
 * label menu). One that is there and transparent does. (Asked for menus
 * alone, for it takes long. The mark is there because the document keeps what
 * it worked out about an element until that element itself changes.)
 */
let asked = 0;
function unseen(el: HTMLElement): boolean {
  if (!el.closest('body > [role="menu"]')) return false;
  el.setAttribute('data-asked', String(++asked));
  return el.ownerDocument.defaultView!.getComputedStyle(el).visibility === 'hidden';
}

// What is not on show takes no focus in a browser. happy-dom gives it all the same. (Its windows share their classes: once is for all of them.)
const { prototype } = new Window().HTMLElement as unknown as { prototype: HTMLElement };
const { focus } = prototype;
prototype.focus = function (this: HTMLElement, options?: FocusOptions) {
  for (let el: HTMLElement | null = this; el; el = el.parentElement) if (el.style?.display === 'none') return;
  if (unseen(this)) return;
  focus.call(this, options);
};

export class TestPage extends FakePage {
  declare readonly tab: ModelTab;
  private win: Window;

  /**
   * `pageSize`: how many rows of the inbox Gmail shows at a time. 0: all
   * of them, on one page. `at`: the address the tab is opened on.
   */
  constructor(sched: Sched, rand: () => number, quirks: Quirks, grouping: Grouping, pageSize = 0, at = 'inbox') {
    const win = new Window({ url: 'https://mail.google.com/mail/u/0/' });
    super(sched, rand, quirks, grouping, pageSize, win.document as unknown as Document, new ModelTab(at));
    this.win = win;
  }

  /**
   * The tab's history, oldest first, and the step Gmail is on. `ours`: the
   * step was added through the engine's own `go`, and only that has written
   * over it since.
   */
  get history(): readonly { hash: string; ours: boolean }[] {
    return this.tab.history;
  }

  get step(): number {
    return this.tab.step;
  }

  /** Or the address is that of another place the user has sent it to, in the moment in which it leaves the email by itself: that place comes once it has. */
  override get closing(): boolean {
    return super.closing || (this.leaving && !this.history[this.step]!.ours && !/^(?:inbox|all)\//.test(this.address));
  }

  override dispose(): void {
    void this.win.happyDOM.close();
  }
}

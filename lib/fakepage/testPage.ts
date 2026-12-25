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

// What is not on show takes no focus in a browser. happy-dom gives it all the same. (Its windows share their classes: once is for all of them.)
const { prototype } = new Window().HTMLElement as unknown as { prototype: HTMLElement };
const { focus } = prototype;
prototype.focus = function (this: HTMLElement, options?: FocusOptions) {
  for (let el: HTMLElement | null = this; el; el = el.parentElement) if (el.style?.display === 'none') return;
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

  override dispose(): void {
    void this.win.happyDOM.close();
  }
}

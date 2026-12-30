/**
 * The labels there are, as Gmail's own label menu lists them, for the label
 * picker (lib/screen/picking.ts says what it asks: LabelSource). Nothing
 * else on Gmail's page has them all: its sidebar hides some.
 *
 * Read afresh each time the picker opens. That takes some mail to open the
 * menu for: the mail the picker is about where it is at hand (its rows are
 * ticked for it, or it is the email that is up), else the first row of the
 * list that is not behind. Nothing is changed: the menu is read out of sight
 * (menu.ts), closed, and the ticks go again.
 *
 * - It begins once the picker has been painted: Gmail holds the page up for
 *   a tenth of a second as it ticks a row and opens its menu, and until then
 *   l would show nothing (Q157).
 * - It has its place among what the engine does, one thing at a time: not in
 *   the middle of a request, and before the next one begins. While it is at
 *   it (some 0.1s) no request is taken further.
 * - It is always answered (`onLabels`), within READ_MS: with what was last
 *   read where nothing could be read now.
 * - Which of Gmail's categories mail is in only this menu says. It is kept
 *   for the mail it was read for (`categories`).
 */
import type { ThreadId } from '../core/types';
import { emailIn, itemCheck, itemLabel, labelItems, listLabels, readerLabels, readRows, systemNames, type Where } from './dom';
import type { Env } from './env';
import type { Asked } from './inbox';
import type { LabelMenu } from './menu';
import type { Ticks } from './act/ticks';

/** How long a reading may take, with all it has to wait for. */
export const READ_MS = 1_800;

/** A label as Gmail lists it. Its menu shows no colours. */
export interface GmailLabel {
  label: string;
  color: string;
}

type Check = 'on' | 'off' | 'some';

/** A reading that was asked for. `ticking`: rows are ticked for it, and it holds Gmail until it is over. */
interface Reading {
  ids: readonly ThreadId[];
  ready: boolean;
  begun: boolean;
  ticking: boolean;
  stop: () => void;
}

export class Labels {
  /** Runs when a reading is over. Set by whoever asks. */
  onLabels: (() => void) | null = null;
  /** Gmail's list of them was read, and this is it. Set by the app, for the options page. */
  onRead: ((all: readonly GmailLabel[]) => void) | null = null;
  private known: readonly GmailLabel[] | null = null;
  /** What the menu said last, and the mail that was for. */
  private said: { ids: readonly ThreadId[]; checks: ReadonlyMap<string, Check> } | null = null;
  private reading: Reading | null = null;

  constructor(
    private env: Env,
    private menu: LabelMenu,
    private ticks: Pick<Ticks, 'exactly' | 'stand' | 'leaving'>,
    private inbox: Pick<Asked, 'isBehind'>,
    private look: () => void,
  ) {}

  stop(): void {
    this.reading?.stop();
    this.reading = null;
  }

  // ---- for the picker ----

  /** Every label in Gmail's order, its categories too, as last read. Null: never read. */
  labels(): readonly GmailLabel[] | null {
    return this.known;
  }

  /** How each label and each category stands on exactly this mail, as the menu said when it was last read for it. Null: it was not. */
  checks(ids: readonly ThreadId[]): ReadonlyMap<string, Check> | null {
    const s = this.said;
    return s && s.ids.length === ids.length && ids.every((id) => s.ids.includes(id)) ? s.checks : null;
  }

  /** Read them now, if it can be for this mail. Answered by `onLabels`, once for all that was asked until then. */
  readLabels(ids: readonly ThreadId[] = []): void {
    this.reading?.stop();
    const r: Reading = { ids: [...ids], ready: false, begun: false, ticking: false, stop: () => {} };
    const late = this.env.after(READ_MS, () => this.over(r));
    let begin = (): void => {};
    const painted = this.env.frame(() => {
      begin = this.env.after(0, () => {
        r.ready = true;
        this.look();
      });
    });
    r.stop = () => {
      late();
      painted();
      begin();
    };
    this.reading = r;
  }

  /** Gmail's notices are kept out of sight (`on`), for as long as the picker is up. */
  quiet(on: boolean): void {
    this.menu.quiet(on);
  }

  // ---- for the loop ----

  /** One is asked for or under way. */
  get busy(): boolean {
    return !!this.reading?.ready;
  }

  /** The rows ticked for it are to stay, while there are any. */
  get holds(): Reading | null {
    return this.reading?.begun ? this.reading : null;
  }

  /**
   * It is taken one step further, as things stand at this look. `free`:
   * nothing else is in the middle of its work with Gmail. True: this look
   * is its own, and nothing else is to be done with Gmail in it.
   */
  turn(w: Where, free: boolean): boolean {
    const r = this.reading;
    if (!r?.ready || (!r.begun && (!free || this.menu.taken() || this.ticks.leaving()))) return false;
    // (The user has opened Move to meanwhile: a press on the button would close that.)
    if (r.begun && this.menu.taken()) return this.wait();
    // Nothing of the inbox is on show: there is nothing to open the menu for.
    if (w.at === 'away') return this.over(r);
    if (w.at === 'none' || w.at === 'behind') return r.begun;
    let button: HTMLElement | null;
    let mail: ThreadId[];
    if (w.at === 'reader') {
      mail = [emailIn(w.view)!];
      button = readerLabels(this.env.doc);
    } else {
      const rows = readRows(w.view, systemNames(this.env.doc));
      const its = rows.filter((x) => r.ids.includes(x.id));
      const some = its.length && its.length === r.ids.length ? its : rows.filter((x) => !this.inbox.isBehind(x.id)).slice(0, 1);
      if (!some.length) return this.over(r);
      r.ticking = true;
      mail = some.map((x) => x.id);
      // (Pressed only a moment after they were ticked: act/label.ts says why.)
      const stand = this.ticks.stand(w.view, some);
      button = this.ticks.exactly(w.view, some) && stand ? listLabels(w.view) : null;
    }
    r.begun = true;
    if (!button) return this.wait();
    const menu = this.menu.open(button, mail);
    const items = menu && labelItems(menu);
    if (!items?.length) return this.wait();
    this.known = items.map((e) => ({ label: itemLabel(e), color: '' }));
    this.onRead?.(this.known);
    this.said = { ids: mail, checks: new Map(items.map((e) => [itemLabel(e), itemCheck(e)])) };
    return this.over(r);
  }

  private wait(): true {
    this.menu.soon();
    return true;
  }

  /** The reading is over, whether or not anything was read. Nothing else is done in this look: what was ticked for it goes first. */
  private over(r: Reading): boolean {
    if (this.reading !== r) return false;
    const held = r.begun;
    r.stop();
    this.reading = null;
    this.menu.close();
    this.onLabels?.();
    if (held) this.menu.soon(0);
    return held;
  }
}

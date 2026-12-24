/**
 * Our own list: the rows of the bundle on screen, each a copy of Gmail's
 * own row of its conversation, made to say what the core says of it. It is
 * drawn from the core alone, in one go, whenever something changed: which
 * rows, in which order, what each says, where the cursor is. Nothing here
 * waits, and nothing here asks Gmail anything.
 *
 * - The cursor shows on its row while the keys are with the list. With the
 *   keys in the panel of bundles no row is marked: the mark is where the
 *   keys are (as in the structure in use).
 * - In a label's bundle the rows do not show that label's own chip: every
 *   row there has it.
 */
import type { Core } from '../core/core';
import { labelOf, type ThreadId } from '../core/types';
import { copyRow, drawNear, isSized, partOf, patchRow, reveal, sizeRows, type Frame } from '../engine/copy';
import { hideChip } from '../engine/look';

/** Where Gmail's own rows come from: the engine. */
export interface RowSource {
  /** Gmail's own row of a conversation, as it was last read. */
  row(id: ThreadId): HTMLElement | undefined;
  /** Another number whenever that row was drawn anew or says something else. */
  rev(id: ThreadId): number;
}

/** The attribute that names the conversation of a row of ours. */
export const ROW = 'data-tidings-row';

interface Entry {
  el: HTMLElement;
  /** The number Gmail's row had when it was copied. */
  rev: number;
  /** What the copy was last made to say. */
  said: string;
}

export class List {
  private entries = new Map<ThreadId, Entry>();
  private frame: Frame | null = null;
  private body: HTMLElement | null = null;
  private cursor: ThreadId | null = null;
  private unhook: (() => void) | null = null;

  constructor(
    private core: Core,
    private source: RowSource,
  ) {}

  /** The frame the rows go in. Rows that stood in another one move over at the next `render`. */
  into(frame: Frame): void {
    const body = frame.body;
    if (body === this.body) return;
    this.unhook?.();
    this.frame = frame;
    this.body = body;
    const onClick = (e: Event) => {
      const at = e.target as Element | null;
      const id = at?.closest?.(`[${ROW}]`)?.getAttribute(ROW);
      if (!at || !id) return;
      const part = partOf(at);
      if (part === 'tick') this.core.pick(id);
      // The star and the buttons that show over a row do nothing yet.
      else if (part === 'row') this.core.open(id);
    };
    body.addEventListener('click', onClick);
    this.unhook = () => body.removeEventListener('click', onClick);
  }

  /** The row of ours for a conversation, when it is on the page. */
  rowOf(id: ThreadId): HTMLElement | undefined {
    return this.entries.get(id)?.el;
  }

  /** The rows on the page are those of the bundle on screen, in its order, each saying what the core says. */
  render(): void {
    const frame = this.frame;
    const body = this.body;
    if (!frame || !body) return;
    const v = this.core.view;
    const ids = this.core.rows().filter((id) => this.source.row(id) && this.core.facts(id));
    const wanted = new Set(ids);
    // Rows whose conversations left the bundle go first, so that the rest only moves where it has to.
    for (const [id, e] of this.entries) {
      if (wanted.has(id)) continue;
      e.el.remove();
      this.entries.delete(id);
    }
    hideChip(body.ownerDocument, labelOf(v.key));
    const ticked = new Set(v.picked);
    const rows: HTMLElement[] = [];
    for (const id of ids) {
      const f = this.core.facts(id)!;
      const rev = this.source.rev(id);
      let e = this.entries.get(id);
      if (!e || e.rev !== rev) {
        // Gmail drew the row anew: our copy of the old one is behind. The new one takes its place.
        const el = copyRow(this.source.row(id)!);
        el.setAttribute(ROW, id);
        if (e?.el.parentNode === body) e.el.replaceWith(el);
        e = { el, rev, said: '' };
        this.entries.set(id, e);
      }
      const cursor = v.zone === 'list' && id === v.cursor;
      const picked = ticked.has(id);
      const say = `${f.unread}|${cursor}|${picked}`;
      if (e.said !== say) {
        patchRow(e.el, f, { cursor, picked });
        e.said = say;
      }
      rows.push(e.el);
    }
    // The order: a row that stands where it should is left alone.
    const here = [...body.children];
    let at = 0;
    for (const el of rows) {
      if (here[at] === el) {
        at++;
        continue;
      }
      body.insertBefore(el, here[at] ?? null);
      const was = here.indexOf(el, at);
      if (was >= 0) here.splice(was, 1);
    }
    // Whatever else stands in the list is not a row of ours.
    for (const el of here.slice(at)) el.remove();
    // How high a row is, once there is one on show to tell: the rows out of sight are then counted, not drawn.
    if (!isSized(frame)) sizeRows(frame);
    // The cursor's row is brought into sight when the cursor moved.
    if (v.cursor !== this.cursor) {
      this.cursor = v.cursor;
      const row = v.cursor === null ? undefined : this.entries.get(v.cursor)?.el;
      if (row) reveal(frame, row);
    }
    // Other rows may stand in sight now than before: they are drawn in this step, not a frame late.
    drawNear(frame);
  }

  /** Our rows are taken off the page. */
  stop(): void {
    this.unhook?.();
    this.unhook = null;
    for (const e of this.entries.values()) e.el.remove();
    this.entries.clear();
    this.body = null;
    this.frame = null;
  }
}

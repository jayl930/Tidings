/**
 * What Gmail's rows say, kept as it was read for as long as nothing in the
 * row changed.
 *
 * The engine looks again whenever anything under Gmail's views changed, and
 * whoever has something to do there goes through all the rows for the one it
 * is about. One label on one mail made for 35 looks, and with 500 mails in
 * the inbox all 500 rows were read at each of them, some of them several
 * times over: 2.5s of work on a slow machine for one row that changed
 * (e2e/tools/cost.mjs, 2026-12-26). So a row is read once, and again when
 * something in it did change.
 *
 * Nothing is looked at less often for that, and nothing is believed longer
 * than it holds. The browser tells which nodes changed, and is asked for the
 * latest of it at every read (`Env.follow`): also what it was about to tell
 * at the end of the script that runs just now. A row is let go when
 * - anything in it is marked or worded another way, or comes or goes;
 * - it comes into the page, by itself or with what it stands in (out of the
 *   page nobody follows it);
 * - Gmail's own folders have other names than before: a chip with such a name
 *   is no label (dom.ts).
 * What is kept is for the rows in the container of Gmail's views alone. Any
 * other row is read each time.
 *
 * The rows are looked up afresh at every read all the same: which there are,
 * in which order, and which list is on show, is never kept.
 */
import type { Facts, ThreadId } from '../core/types';
import type { Change, Env } from './env';

/** A conversation's row in a list of Gmail's, as it was read. */
export interface Row {
  id: ThreadId;
  /** The id Gmail's address takes to show the conversation. */
  legacy: string;
  facts: Facts;
  /** Gmail's own row. */
  el: HTMLElement;
}

interface Said {
  /** What was read of the row. Null: it is no conversation's. Left out: that was not asked yet. */
  row?: Row | null;
  words?: string;
}

const pages = new WeakMap<Document, KeptRows>();

export class KeptRows {
  private said = new WeakMap<Node, Said>();
  /** The names of Gmail's own folders the rows were read by. */
  private names = '';

  private constructor(
    private box: Node,
    /** What changed that nobody was told of yet. */
    private latest: () => readonly Change[],
  ) {}

  /**
   * From here on the rows in `box`, the container of Gmail's views, are kept
   * as they are read. `fn` runs when anything in it changed, and is given what
   * (nothing, where that was asked for before it was told: Env.follow).
   * Returns the call that ends both.
   */
  static in(env: Env, box: Node, fn: (changes: readonly Change[]) => void): () => void {
    const heard = env.follow(box, (changes) => {
      kept.changed(changes);
      fn(changes);
    });
    const kept = new KeptRows(box, heard.latest);
    pages.set(env.doc, kept);
    return () => {
      heard.stop();
      if (pages.get(env.doc) === kept) pages.delete(env.doc);
    };
  }

  /** Whoever keeps the row this is, or the rows in it. Null: nobody does. */
  static of(el: Element): KeptRows | null {
    const kept = pages.get(el.ownerDocument);
    return kept?.box.contains(el) ? kept : null;
  }

  /** What these rows, all of one list, say. `system`: the names of Gmail's own folders. */
  rows(all: readonly HTMLElement[], system: ReadonlySet<string>, read: (tr: HTMLElement) => Row | null): (Row | null)[] {
    this.changed(this.latest());
    const names = [...system].join('\n');
    if (names !== this.names) {
      this.names = names;
      this.said = new WeakMap();
    }
    return all.map((tr) => {
      const said = this.at(tr);
      return said.row === undefined ? (said.row = read(tr)) : said.row;
    });
  }

  /** The words of a row. */
  words(tr: HTMLElement, read: (tr: HTMLElement) => string): string {
    this.changed(this.latest());
    return (this.at(tr).words ??= read(tr));
  }

  private at(tr: HTMLElement): Said {
    let said = this.said.get(tr);
    if (!said) this.said.set(tr, (said = {}));
    return said;
  }

  /** Whatever row something changed in, or came into the page with, is read anew. */
  private changed(changes: readonly Change[]): void {
    if (!changes.length) return;
    const seen = new Set<Node>();
    for (const { target, addedNodes } of changes) {
      for (let n: Node | null = target; n && !seen.has(n); n = n.parentNode) {
        seen.add(n);
        this.said.delete(n);
      }
      for (const n of addedNodes) {
        this.said.delete(n);
        // (With a view of Gmail's that is back all its rows are: 1 is an element.)
        if (n.nodeType === 1) for (const tr of (n as Element).querySelectorAll('tr')) this.said.delete(tr);
      }
    }
  }
}

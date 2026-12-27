/**
 * Where our list has its rows from: Gmail's own, as the engine read them, and
 * for mail that is known by the note of the last time alone one that is made
 * after them (lib/engine/notedRow.ts), until Gmail's own is there.
 */
import type { Core } from '../core/core';
import { INBOX, type ThreadId } from '../core/types';
import { notedRow } from '../engine/notedRow';
import type { RowSource } from './list';

/** The number of a row that was made here. (Gmail's own have others, and none is 0.) */
const MADE = -1;

export function withNoted(core: Core, gmails: RowSource): RowSource {
  const made = new Map<ThreadId, HTMLElement>();
  /** One of Gmail's rows to go by, whichever. */
  let like: HTMLElement | undefined;
  const row = (id: ThreadId): HTMLElement | undefined => {
    const own = gmails.row(id);
    if (own) {
      made.delete(id);
      return (like = own);
    }
    if (!core.mail.isNoted(id)) return undefined;
    // (A bundle may have none of Gmail's first page.)
    for (const x of like ? [] : core.rows(INBOX)) if ((like = gmails.row(x))) break;
    if (!like) return undefined;
    if (!made.has(id)) made.set(id, notedRow(like, core.facts(id)!));
    return made.get(id);
  };
  return { row, rev: (id) => gmails.rev(id) || (made.has(id) ? MADE : 0), nothing: () => gmails.nothing(), empty: () => gmails.empty() };
}

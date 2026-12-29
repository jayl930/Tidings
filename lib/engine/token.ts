/**
 * The id of a conversation as Gmail itself writes it in its address
 * ('#inbox/FMfcgz…', 32 characters).
 *
 * Gmail also takes the short id a row carries ('#inbox/18c…', 16 hex
 * digits), but then writes the long one over it a moment after the email
 * shows, and that leaves the short one behind in the tab's history: the
 * browser's Back lands on it, Gmail opens the same email again, and Back
 * never reaches the list (live 2026-12-23). Opened by the long id there is
 * nothing to rewrite, and Back goes back to the list.
 *
 * The long id is the conversation's id without its 'thread-' ('f:' and a
 * number), written in base 64 as usual and then, read as one number, with
 * 40 consonants for digits instead of the 64 characters, so that it can
 * never spell a word. (Known from Gmail's compose links, where the same
 * form names the conversation a draft answers.)
 */
import type { ThreadId } from '../core/types';
import { emailIn, pageOf, type Row } from './dom';

const CONSONANTS = 'BCDFGHJKLMNPQRSTVWXZbcdfghjklmnpqrstvwxz';

/** The short id, where the conversation's id is a number: 'thread-f:' and that number. None for one of another make: only its row says it. */
export function shortId(id: ThreadId): string | null {
  const m = /^thread-f:(\d+)$/.exec(id);
  return m && BigInt(m[1]!).toString(16);
}

/** The long id for a conversation's id ('thread-f:1786…'). None for an id of another make. */
export function longId(id: ThreadId): string | null {
  const m = /^thread-([a-z]:[\x21-\x7e]+)$/.exec(id);
  if (!m) return null;
  // The text as one number, filled up with zero bits to a whole count of base-64 digits.
  let n = 0n;
  for (const ch of m[1]!) n = (n << 8n) | BigInt(ch.charCodeAt(0));
  const bits = m[1]!.length * 8;
  n <<= BigInt((6 - (bits % 6)) % 6);
  let out = '';
  for (; n > 0n; n /= 40n) out = CONSONANTS[Number(n % 40n)] + out;
  return out;
}

/** What Gmail is sent to a conversation by: the long id, or its row's short one where none can be worked out. */
export const nameOf = (id: ThreadId, inbox: { row(id: ThreadId): Pick<Row, 'legacy'> | undefined }): string | undefined => longId(id) ?? inbox.row(id)?.legacy;

/** The email Gmail's address names (`cleanHash`), of the inbox or under '#all': by its long id or its short one. Null: none. */
export const emailAt = (at: string): string | null => (pageOf(at) === null && /^(?:inbox|all)\/(.+)$/.exec(at)?.[1]) || null;

/** The names an address can have for the email in this view: by the long id, and by the short one. */
export function namesIn(view: HTMLElement): string[] {
  const id = emailIn(view);
  return id === null ? [] : [longId(id), view.querySelector('h2.hP')?.getAttribute('data-legacy-thread-id')].filter((x): x is string => !!x);
}

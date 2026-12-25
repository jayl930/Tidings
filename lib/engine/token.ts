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

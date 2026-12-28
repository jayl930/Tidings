/**
 * Which label Gmail's notice is about. Its words are in the language of the
 * page, and are read nowhere else. But the name of a label is the user's
 * own, in every language: "Conversation added to LABEL", "Conversation
 * removed from LABEL" (live rounds 14 and 26).
 *
 * It is asked for one thing only: of several labels put on or taken off
 * within a moment, whose notice this is. Of two 23ms apart Gmail has one
 * notice, and not to know whose it was held the user's z back for four
 * seconds (live round 26). So there must be nothing but labels to choose
 * from: a label can be called "read", and that word is in the notice for
 * another change too.
 */
import type { Op } from '../core/types';

const LETTER = /[\p{L}\p{N}]/u;

/** The name stands there by itself, and is no part of another word. */
function says(words: string, name: string): boolean {
  for (let at = words.indexOf(name); name && at >= 0; at = words.indexOf(name, at + 1)) {
    if (!LETTER.test(words[at - 1] ?? '') && !LETTER.test(words[at + name.length] ?? '')) return true;
  }
  return false;
}

/**
 * The place in `ops` of the one label the notice names. -1: it names none of
 * them, or more than one, or there is something else among them. (Whether
 * Gmail writes the whole path of a label under another one was not looked
 * at: where its last part alone is there, that may be the one it means.)
 */
export function namedIn(words: string, ops: readonly Op[]): number {
  if (!ops.every((op) => op.type === 'label')) return -1;
  const names = ops.map((op) => (op.type === 'label' ? op.label : ''));
  const maybe = names.filter((name) => says(words, name.split('/').pop()!));
  return maybe.length === 1 && says(words, maybe[0]!) ? names.indexOf(maybe[0]!) : -1;
}

/**
 * A row for a conversation Gmail has not shown in this tab. The tab was loaded
 * anew, and what stood below Gmail's first page stands in our list again as it
 * was noted the last time (lib/core/lastInbox.ts). Gmail loads that page only
 * once no email is up.
 *
 * It is made after one of Gmail's own rows, so that Gmail's style sheet draws
 * it like them. It says what the note has: who it is from, the subject, the
 * labels, whether it is unread. The note has no date and nothing of the text,
 * and the rule is that it never will: those places are empty until Gmail's own
 * row is there and takes the place of this one.
 */
import type { Facts } from '../core/types';
import { bare } from './bare';

/** `like`: any of Gmail's own rows. (What patchRow says of every row is not said here.) */
export function notedRow(like: HTMLElement, f: Facts): HTMLElement {
  const row = bare(like);
  const doc = row.ownerDocument;
  const from = row.querySelector('.yW');
  if (from) {
    const names = doc.createElement('span');
    names.className = 'bA4';
    f.senders.forEach((name, i) => {
      const one = doc.createElement('span');
      one.className = 'yP';
      // (By this a name of a sender is known. Which address it is was not noted.)
      one.setAttribute('email', '');
      one.setAttribute('name', name);
      one.textContent = name;
      names.append(...(i ? [', '] : []), one);
    });
    from.replaceChildren(names);
  }
  const subject = row.querySelector('.bog > span') ?? row.querySelector('.bog');
  if (subject) subject.textContent = f.subject;
  for (const el of row.querySelectorAll('.y2, td.xW span > span')) el.textContent = '';
  for (const el of row.querySelectorAll('td.xW [title], td.xW [aria-label]')) el.removeAttribute('title'), el.removeAttribute('aria-label');
  // What that other mail had: files, a mark of importance.
  for (const el of row.querySelectorAll('.brd, td.yf img, .pG')) el.remove();
  return row;
}

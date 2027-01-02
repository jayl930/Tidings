/**
 * The numbers in Gmail's menu at the left: how much unread mail the inbox has,
 * and each label. They are there whatever Gmail has on show, and change when
 * anything does, here or on the phone. What they are good for:
 * lib/core/numbers.ts.
 *
 * A line has its link (a.J-Ke) and, where there is anything unread, the number
 * after it (.bsU), both in one box (.TO). A label's link has its whole path in
 * the address ('#label/Projects%2FTo+do'). A label that Gmail does not list, for
 * it is hidden or its parent is folded, has no line: nothing is said of it.
 */
import type { Said } from '../core/numbers';

const LABEL = '#label/';

/** The number on the line of this link as it is written there, '' where there is none. */
const written = (link: Element): string => link.closest('.TO')?.querySelector('.bsU')?.textContent?.trim() ?? '';
const numberOn = (link: Element): number => Number(written(link).replace(/\D/g, ''));

/** The menu itself. */
export const menuOf = (doc: Document): Element | null => doc.querySelector('.aeN');

const inboxLine = (doc: Document): Element | null => doc.querySelector('.TO a.J-Ke[href$="#inbox"]');

/** The number beside the inbox, as it is written there. Empty when nothing is unread, null when the menu does not say. */
export function inboxSays(doc: Document): string | null {
  const link = inboxLine(doc);
  return link && written(link);
}

/** The label a link of Gmail's leads to. Null: its address is none we can read. */
function labelIn(href: string): string | null {
  try {
    return decodeURIComponent(href.slice(href.indexOf(LABEL) + LABEL.length).replace(/\+/g, ' '));
  } catch {
    return null;
  }
}

export function numbersIn(doc: Document): Said {
  const inbox = inboxLine(doc);
  const labels = new Map<string, number>();
  for (const link of doc.querySelectorAll(`.TO a.J-Ke[href*="${LABEL}"]`)) {
    const label = labelIn(link.getAttribute('href')!);
    if (label) labels.set(label, numberOn(link));
  }
  return { inbox: inbox && numberOn(inbox), labels };
}

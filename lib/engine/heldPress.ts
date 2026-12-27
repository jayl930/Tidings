/**
 * A press on the still picture of the very email the user is reading, while
 * Gmail is away from that (stillHands.ts), on something only Gmail can answer
 * for: Reply, the star, a button over the email, a message that is folded, an
 * address. The picture stands there for 0.8 to 1.7s some 3s after an email came
 * up (18 tries, live round 25), and a press in that time was lost.
 *
 * So it is noted what was pressed, and pressed in the email itself once that is
 * there again: found by what it says of itself (its name, its words, which of
 * its kind it is), as nothing else is left of it in the picture. Only
 * where the email has just as many of its kind: a press that cannot be placed
 * for sure is none.
 *
 * It is the user's own press, and goes as theirs (not marked as one of ours,
 * press.ts): whoever listens for what the user does with Gmail hears of it, and Gmail
 * may give the focus to what it opens.
 */

/** What says of itself what it is. */
const NAMED = 'a, button, input, area, label, summary, [role="button"], [role="link"], [role="checkbox"], [aria-label], [title]';

/** Something that was pressed, as it can be found again in another copy of the same email. */
export interface Pressed {
  says: string;
  nth: number;
  of: number;
}

const saysOf = (el: Element): string => {
  const name = ['role', 'aria-label', 'title', 'href'].map((a) => el.getAttribute(a) ?? '');
  // (Its class changes with the mouse over it. What has no name has nothing else.)
  return [el.tagName, ...(name.some((n) => n) ? name : [el.className]), (el.textContent ?? '').trim().slice(0, 80)].join('|');
};
const alike = (says: string, card: Element): Element[] => [...card.querySelectorAll(says.slice(0, says.indexOf('|')))].filter((el) => saysOf(el) === says);

/** What was pressed there in `card`. */
export function noted(at: Element, card: Element): Pressed | null {
  const named = at.closest(NAMED);
  const el = named && card.contains(named) && named !== card ? named : at;
  const says = saysOf(el);
  const all = alike(says, card);
  const nth = all.indexOf(el);
  return nth < 0 ? null : { says, nth, of: all.length };
}

/** The same in the email itself. Null: that cannot be said for sure. */
export function foundIn(card: Element, { says, nth, of }: Pressed): Element | null {
  const all = alike(says, card);
  // (Gmail keeps its other views in the same card, out of sight. The picture has none of them.)
  const its = all.length === of ? all : all.filter((el) => el.getClientRects().length > 0);
  return its.length === of ? its[nth]! : null;
}

/** The user's press, a moment later. */
export function pressLate(el: Element): void {
  const view = el.ownerDocument.defaultView;
  if (!view) return;
  const { left, top, width, height } = el.getBoundingClientRect();
  const at = { button: 0, detail: 1, clientX: Math.round(left + width / 2), clientY: Math.round(top + height / 2) };
  for (const type of ['mousedown', 'mouseup', 'click']) el.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, composed: true, view, ...at }));
}

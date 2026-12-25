/**
 * What a copy of Gmail's markup takes along: how it looks, what it says to
 * a screen reader, its tooltips. Nothing Gmail's own code could find it by
 * or act on (no ids, none of its action attributes, no conversation id), so
 * nothing Gmail looks up by id lands on something of ours.
 */

/** An attribute of Gmail's that a copy keeps. */
const kept = (name: string): boolean => name === 'class' || name === 'style' || name === 'title' || name === 'role' || name === 'email' || name === 'name' || name === 'alt' || name === 'src' || name === 'dir' || name === 'data-tooltip' || name === 'aria-label' || name === 'aria-checked';

/** The element is left with what a copy keeps. What is in it stays as it is. */
export function strip(el: Element): void {
  for (const name of el.getAttributeNames()) if (!kept(name)) el.removeAttribute(name);
}

/** A copy of an element of Gmail's, with everything in it. */
export function bare<T extends Element>(el: T): T {
  const copy = el.cloneNode(true) as T;
  for (const e of [copy, ...copy.querySelectorAll('*')]) strip(e);
  return copy;
}

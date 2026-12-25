/**
 * What a copy of Gmail's markup takes along: how it looks, what it says to
 * a screen reader, its tooltips. Nothing Gmail's own code could find it by
 * or act on (no ids, none of its action attributes, no conversation id), so
 * nothing Gmail looks up by id lands on something of ours.
 *
 * Some of Gmail's icons are drawings in the page (an svg) and not a picture
 * of its style sheet: what such a drawing is made of is in its attributes,
 * and a copy without them is an empty box.
 */

/** An attribute of Gmail's that a copy keeps. */
const kept = (name: string): boolean => name === 'class' || name === 'style' || name === 'title' || name === 'role' || name === 'email' || name === 'name' || name === 'alt' || name === 'src' || name === 'dir' || name === 'data-tooltip' || name === 'aria-label' || name === 'aria-checked';

/** What the lines and the colours of a drawing are made of. (No id, and nothing that goes by one: it would name Gmail's.) */
const DRAWN = /^(viewBox|preserveAspectRatio|width|height|x|y|[xy][12]|[cr][xy]?|d|points|transform|opacity|fill(-rule|-opacity)?|clip-rule|stroke(-.+)?)$/;
const SVG = 'http://www.w3.org/2000/svg';

/** The element is left with what a copy keeps. What is in it stays as it is. */
export function strip(el: Element): void {
  const drawing = el.namespaceURI === SVG;
  for (const name of el.getAttributeNames()) if (!kept(name) && !(drawing && DRAWN.test(name))) el.removeAttribute(name);
}

/** A copy of an element of Gmail's, with everything in it. */
export function bare<T extends Element>(el: T): T {
  const copy = el.cloneNode(true) as T;
  for (const e of [copy, ...copy.querySelectorAll('*')]) strip(e);
  return copy;
}

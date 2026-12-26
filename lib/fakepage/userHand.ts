/**
 * The user's own hand on the page made for tests, as the browser tells of
 * it: the mouse goes down on something of Gmail's that leads somewhere, a key
 * goes down and up. Who took Gmail where it is goes by that (lib/engine/strays.ts).
 */

/** The mouse goes down there. */
export function mouseDown(el: Element): void {
  const win = el.ownerDocument.defaultView!;
  el.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true, cancelable: true, composed: true }));
}

/** One key after the other, each down and up. `at`: what has the focus. */
export function type(at: Element, ...keys: string[]): void {
  const win = at.ownerDocument.defaultView!;
  for (const key of keys) for (const name of ['keydown', 'keyup']) at.dispatchEvent(new win.KeyboardEvent(name, { key, code: key, bubbles: true, cancelable: true, composed: true }));
}

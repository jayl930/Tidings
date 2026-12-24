/**
 * The one place that makes Gmail believe the user did something. Gmail's
 * own buttons (div.T-I[role=button]: Refresh, Archive, Back, ...) do
 * nothing on a click alone: they take the mouse going down and up on them
 * (live 2026-12-23, also while the list is hidden).
 */
export function press(el: Element): void {
  const view = el.ownerDocument.defaultView;
  if (!view) return;
  for (const type of ['mousedown', 'mouseup']) el.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, view }));
}

/**
 * The buttons on a row of Gmail's list (Archive, Mark as read, ...) and the
 * Undo in its notice are of another make: they take a click alone, with the
 * mouse nowhere near (live 2026-12-23, also while the list is hidden).
 */
export function tap(el: Element): void {
  const view = el.ownerDocument.defaultView;
  if (!view) return;
  el.dispatchEvent(new view.MouseEvent('click', { bubbles: true, cancelable: true, view }));
}

/**
 * Gmail measures its page again, as it does when the user makes the window
 * smaller: it sizes the lists and the reader of its own by script, and only
 * then.
 */
export function resized(doc: Document): void {
  const view = doc.defaultView;
  if (view) view.dispatchEvent(new view.Event('resize'));
}

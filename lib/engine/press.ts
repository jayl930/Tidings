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

/** The keys pressed here, which are not the user's. */
const ours = new WeakSet<Event>();

/** The key was pressed by the engine: whoever takes the user's keys before Gmail lets it pass. */
export const isOurs = (e: Event): boolean => ours.has(e);

/**
 * A letter is typed at Gmail's page itself, in no box of it: for one of
 * Gmail's own keys, which it takes only where the user has turned them on
 * in its settings. Gmail goes by the number of a key (keyCode), so each of
 * the three events has the one the browser gives it: the key's going down
 * and up, the letter's for what it types.
 */
export function pressKey(doc: Document, letter: string): void {
  const view = doc.defaultView;
  if (!view) return;
  const upper = letter.toUpperCase();
  for (const name of ['keydown', 'keypress', 'keyup']) {
    const n = (name === 'keypress' ? letter : upper).charCodeAt(0);
    const e = new view.KeyboardEvent(name, { key: letter, code: `Key${upper}`, keyCode: n, which: n, charCode: name === 'keypress' ? n : 0, bubbles: true, cancelable: true, composed: true });
    ours.add(e);
    doc.body.dispatchEvent(e);
  }
}

/**
 * The one place that makes Gmail believe the user did something. Gmail's
 * own buttons (div.T-I[role=button]: Refresh, Archive, Back, ...) do
 * nothing on a click alone: they take the mouse going down and up on them
 * (live 2026-12-23, also while the list is hidden).
 */
export function press(el: Element): void {
  const view = el.ownerDocument.defaultView;
  if (!view) return;
  for (const type of ['mousedown', 'mouseup']) send(el, new view.MouseEvent(type, { bubbles: true, cancelable: true, view }));
}

/**
 * The buttons on a row of Gmail's list (Archive, Mark as read, ...) and the
 * Undo in its notice are of another make: they take a click alone, with the
 * mouse nowhere near (live 2026-12-23, also while the list is hidden).
 */
export function tap(el: Element): void {
  const view = el.ownerDocument.defaultView;
  if (!view) return;
  send(el, new view.MouseEvent('click', { bubbles: true, cancelable: true, view }));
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

/** The keys and the mouse as they are pressed here, which are not the user's. */
const ours = new WeakSet<Event>();

/** The key or the mouse was pressed by the engine: whoever takes the user's keys before Gmail lets it pass, and whoever goes by the user's hands leaves it out. */
export const isOurs = (e: Event): boolean => ours.has(e);

function send(el: Element, e: Event): void {
  ours.add(e);
  el.dispatchEvent(e);
}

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

/** An item of Gmail's label menu takes all three: the mouse going down and up on it, and the click (live, also while the menu is out of sight). */
export function pick(el: Element): void {
  press(el);
  tap(el);
}

/** Something is written into a box of Gmail's. Gmail goes by the event that says so, not by the keys; the focus is not needed. */
export function write(box: HTMLInputElement, text: string): void {
  const view = box.ownerDocument.defaultView;
  if (!view) return;
  box.value = text;
  box.dispatchEvent(new view.Event('input', { bubbles: true }));
}

/**
 * Escape is pressed in a box of Gmail's, which takes it only while it has
 * the browser's focus. That is back where it was in the same step, with
 * whatever was selected there: no key of the user's comes in between.
 */
export function escape(box: HTMLElement): void {
  const doc = box.ownerDocument;
  const view = doc.defaultView;
  if (!view) return;
  const back = keepFocus(doc);
  box.focus({ preventScroll: true });
  const e = new view.KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true });
  ours.add(e);
  box.dispatchEvent(e);
  back();
}

/** What has the browser's focus, also inside one of our own shadow roots. */
export function focused(doc: Document): HTMLElement | null {
  let el = doc.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el as HTMLElement | null;
}

/** The call it returns puts the browser's focus back where it is now, with whatever is selected there. */
export function keepFocus(doc: Document): () => void {
  const was = focused(doc);
  // (A box of one line keeps its own place in the text. Text that is written in the page itself does not.)
  const sel = was?.isContentEditable ? doc.getSelection() : null;
  const at = sel?.anchorNode && sel.focusNode ? ([sel.anchorNode, sel.anchorOffset, sel.focusNode, sel.focusOffset] as const) : null;
  return () => {
    const now = focused(doc);
    if (now === was) return;
    if (!was || was === doc.body || !was.isConnected) return now?.blur();
    was.focus({ preventScroll: true });
    if (at) sel!.setBaseAndExtent(...at);
  };
}

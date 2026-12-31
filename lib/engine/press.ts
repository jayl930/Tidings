/**
 * The one place that makes Gmail believe the user did something. Gmail's
 * own buttons (div.T-I[role=button]: Refresh, Archive, Back, ...) do
 * nothing on a click alone: they take the mouse going down and up on them
 * (live 2026-12-23, also while the list is hidden).
 *
 * Where a press lands: in the middle of what is pressed, as a user's does.
 * Gmail goes by that. A press on an item of one of its menus at the very
 * point at which the button was pressed that opened the menu does nothing
 * (live 2026-12-25: 0 of 8 at one point, 24 of 24 at two; with no point given
 * every press is at 0,0). It is made so on purpose: the mouse going up again
 * after the press that opened a menu must not pick what came up under it. So
 * no two presses in a row land on the same point here:
 * - One that would is made a pixel further right, still in the same thing.
 * - What has no size at the moment (the buttons of a row the mouse is not
 *   on, a menu that is put out of sight) has no middle. It gets a point of
 *   its own above the window's left corner, by a number no other element
 *   has: no user's press lands there, and none on anything with a size.
 *
 * And the browser's focus stays where it is. Gmail's buttons take it as the
 * mouse goes down on them (it was found on Refresh after our label picker
 * was closed, live 2026-12-25). Where Gmail puts it somewhere else all the
 * same, it is back in the same step, with what was selected there.
 */
export function press(el: Element): void {
  pressed(el, () => false);
}

/**
 * The same on a button of Gmail's whose menu the user asked for. Gmail can
 * give that menu the focus within the press itself: the filter box of Move
 * to had it for that long, lost it again as the focus was put back, and
 * Escape and letters did nothing in the menu (live 2026-12-25, round 17). So
 * what is in a menu or a dialog of Gmail's by then keeps it. Anywhere else
 * it goes back where it was.
 */
export function pressToOpen(el: Element): void {
  pressed(el, inPopup);
}

/** In a menu or a dialog of Gmail's. */
const inPopup: (at: Element | null) => boolean = (at) => !!at?.closest('body > [role="menu"], body > [role="dialog"], body > [role="alertdialog"]');

/**
 * The right button of the mouse goes down and up on a row of Gmail's list, at
 * the point where the user pressed it on ours: Gmail's menu for a row comes
 * up at the pointer, and goes by what the event says of that. (The order is
 * that of Windows, where the menu is asked for last. On a Mac the mouse goes
 * up after it.) What the menu gives the focus to keeps it.
 */
export function rightClick(el: Element, at: Spot): void {
  const doc = el.ownerDocument;
  spots.set(doc, [...(spots.get(doc) ?? []), at].slice(-KEPT_SPOTS));
  lend(doc, () => mouse(el, ['mousedown', 'mouseup', 'contextmenu'], at, 2), inPopup);
}

function pressed(el: Element, stays: (at: Element | null) => boolean): void {
  // (While its toolbar is inert nothing in it can take the focus at all: given back, it would have left the user's
  // box for a moment, and a syllable being put together there, in Korean, would be broken off.)
  const bar = el.closest('[gh="mtb"], [gh="tm"]') ?? el;
  const was = bar.hasAttribute('inert');
  lend(el.ownerDocument, () => {
    bar.setAttribute('inert', '');
    mouse(el, ['mousedown', 'mouseup']);
    if (!was) bar.removeAttribute('inert');
  }, stays);
}

/**
 * The buttons on a row of Gmail's list (Archive, Mark as read, ...) and the
 * Undo in its notice are of another make: they take a click alone, with the
 * mouse nowhere near (live 2026-12-23, also while the list is hidden).
 * Several at once are one call: where each of them stands is looked up
 * before the first is clicked. (Looked up in between, the browser would have
 * to lay Gmail's page out anew for every tick on it.)
 */
export function tap(...els: readonly Element[]): void {
  if (!els.length) return;
  const at = els.map(spotOn);
  lend(els[0]!.ownerDocument, () => els.forEach((el, i) => mouse(el, ['click'], at[i])));
}

/** An item of Gmail's label menu takes all three: the mouse going down and up on it, and the click (live, also while the menu is out of sight). */
export function pick(el: Element): void {
  lend(el.ownerDocument, () => mouse(el, ['mousedown', 'mouseup', 'click']));
}

/** The same for something the user asked to have open: whatever Gmail gives the focus to then keeps it. */
export function pressFor(el: Element): void {
  mouse(el, ['mousedown', 'mouseup', 'click']);
}

/**
 * The user's own press, made a moment after they made it, for what they pressed
 * was not there at that moment (heldPress.ts). It goes as theirs: whoever listens
 * for what the user does with Gmail hears of it, and what Gmail opens by it may
 * take the focus.
 */
export function pressLate(el: Element): void {
  mouse(el, ['mousedown', 'mouseup', 'click'], spotOn(el), 0, true);
}

/** A point in the window. */
export interface Spot {
  x: number;
  y: number;
}
/** The points of the last presses on a page: the next one lands on none of them. (More than one: between the press that opens a menu and the one on its item there may be another.) */
const spots = new WeakMap<Document, Spot[]>();
const KEPT_SPOTS = 4;
/** The number of each element that was pressed while it had no size, and how far apart their points are: room for a few presses in a row on each. */
const numbers = new WeakMap<Element, number>();
const APART = 2 * KEPT_SPOTS;
let numbered = 0;

/** Where a press on this element lands now. */
function spotOn(el: Element): Spot {
  const doc = el.ownerDocument;
  const last = spots.get(doc) ?? [];
  const r = el.getBoundingClientRect();
  const spot = { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  if (!r.width || !r.height) {
    if (!numbers.has(el)) numbers.set(el, ++numbered);
    Object.assign(spot, { x: -APART * numbers.get(el)!, y: -1 });
  }
  while (last.some((p) => p.x === spot.x && p.y === spot.y)) spot.x++;
  spots.set(doc, [...last, spot].slice(-KEPT_SPOTS));
  return spot;
}

/** One press on this element: these events, all at one point. `button`: which one of the mouse. `theirs`: it is the user's, as one of their own hand would be. */
function mouse(el: Element, types: readonly string[], { x, y } = spotOn(el), button = 0, theirs = false): void {
  const view = el.ownerDocument.defaultView;
  if (!view) return;
  const at = { button, clientX: x, clientY: y, screenX: x + (view.screenX || 0), screenY: y + (view.screenY || 0) + Math.max(0, view.outerHeight - view.innerHeight || 0) };
  for (const type of types) {
    if (theirs) el.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, composed: true, detail: 1, view, ...at }));
    else send(el, new view.MouseEvent(type, { bubbles: true, cancelable: true, view, ...at }));
  }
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

/** The keys that type a sign and are pressed here: the browser's name and number for each, and whether Shift is held down for it. */
const SIGNS: Record<string, readonly [code: string, n: number, shift: boolean]> = { '=': ['Equal', 187, false], '-': ['Minus', 189, false], _: ['Minus', 189, true] };

/**
 * A letter is typed at Gmail's page itself, in no box of it, or one of a few
 * signs: for one of Gmail's own keys, which it takes only where the user has
 * turned them on in its settings. Gmail goes by the number of a key
 * (keyCode), so each of the three events has the one the browser gives it:
 * the key's going down and up, the letter's for what it types.
 */
export function pressKey(doc: Document, letter: string): void {
  const view = doc.defaultView;
  if (!view) return;
  const upper = letter.toUpperCase();
  const [code, down, shiftKey] = SIGNS[letter] ?? [`Key${upper}`, upper.charCodeAt(0), false];
  for (const name of ['keydown', 'keypress', 'keyup']) {
    const n = name === 'keypress' ? letter.charCodeAt(0) : down;
    const e = new view.KeyboardEvent(name, { key: letter, code, shiftKey, keyCode: n, which: n, charCode: name === 'keypress' ? n : 0, bubbles: true, cancelable: true, composed: true });
    ours.add(e);
    doc.body.dispatchEvent(e);
  }
}

/** The keys of the user's that are pressed here once more. */
const again = new WeakSet<Event>();
/** It is a key of theirs, pressed once more here: whoever kept it the first time lets it pass. */
export const isAgain = (e: Event): boolean => again.has(e);

/**
 * A key the user pressed goes to what has the focus now, or to the page. It is
 * theirs, for whoever hears it: it went to something of Gmail's that they had
 * not seen (act/called.ts), or was pressed before what it is for was there
 * (lib/screen/replyKeys.ts). What it types follows where nobody took it. False:
 * somebody did.
 */
export function pressOnPage(doc: Document, e: KeyboardEvent): boolean {
  const view = doc.defaultView;
  if (!view) return false;
  const { key, code, shiftKey, ctrlKey, altKey, metaKey, repeat } = e;
  const press = (type: string, n: number): boolean => {
    const its = new view.KeyboardEvent(type, { key, code, keyCode: n, which: n, shiftKey, ctrlKey, altKey, metaKey, repeat, bubbles: true, cancelable: true, composed: true });
    again.add(its);
    return (doc.activeElement ?? doc.body).dispatchEvent(its);
  };
  return press('keydown', e.keyCode) && (key.length !== 1 || press('keypress', key.charCodeAt(0)));
}

/** The keys that write something and have a name, and what the browser calls what they do. */
const WRITES: Record<string, string> = { Enter: 'insertParagraph', Backspace: 'delete' };
/** It writes something in a box, all by itself. */
export const writes = (e: KeyboardEvent): boolean => e.key.length === 1 || e.key in WRITES;

/**
 * A key the user pressed before the box it is for was there: it is pressed in
 * the box that has the caret now. A key made by a script writes nothing, so the
 * browser is asked to, where nobody took the key. That is how Gmail itself writes into its boxes: the box hears of it
 * as of any typing.
 */
export function pressInBox(doc: Document, e: KeyboardEvent): void {
  if (pressOnPage(doc, e)) doc.execCommand(WRITES[e.key] ?? 'insertText', false, e.key.length === 1 ? e.key : undefined);
}

/** The letter on a key the user pressed, as Gmail goes by it, whichever language is being typed (the Korean ㅓ is j). A key that is no letter's: its name. */
export const letterOf = (e: KeyboardEvent): string => (/^[!-~]$/.test(e.key) ? e.key.toLowerCase() : (/^Key([A-Z])$/.exec(e.code ?? '')?.[1]?.toLowerCase() ?? e.key));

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
 * False: the box could not take the focus, and Gmail did not hear the key.
 */
export function escape(box: HTMLElement): boolean {
  const doc = box.ownerDocument;
  const view = doc.defaultView;
  if (!view) return false;
  return lend(doc, () => {
    box.focus({ preventScroll: true });
    if (focused(doc) !== box) return false;
    const e = new view.KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true });
    ours.add(e);
    box.dispatchEvent(e);
    return true;
  });
}

/** How many of the calls below are under way. */
let lent = 0;
/** The browser's focus is lent to something of Gmail's for the length of this step: where it is right now is nobody's doing, and whoever follows it looks away. */
export const isLent = (): boolean => lent > 0;

/** `fn` runs, and the browser's focus is where it was before it, whatever that made of it. `stays`: but for where it may be left. */
function lend<T>(doc: Document, fn: () => T, stays: (at: Element | null) => boolean = () => false): T {
  const back = keepFocus(doc);
  lent++;
  try {
    return fn();
  } finally {
    if (!stays(doc.activeElement)) back();
    lent--;
  }
}

/**
 * What has the keys of a menu the user opened gets the focus Gmail gave it while it could not take it: a box that was
 * out of sight, a button whose toolbar was inert for the press. False: it takes none.
 */
export function enter(at: HTMLElement): boolean {
  at.focus({ preventScroll: true });
  return focused(at.ownerDocument) === at;
}

/** What has the browser's focus, also inside one of our own shadow roots. */
export function focused(doc: Document): HTMLElement | null {
  let el = doc.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el as HTMLElement | null;
}

/** The browser's focus goes there, and nothing scrolls for it. */
export const focusOn = (el: HTMLElement): void => el.focus({ preventScroll: true });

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
    focusOn(was);
    // (A menu of Gmail's that closed meanwhile takes none, and what was lent the focus must not keep it: the user's next key would go there.)
    if (focused(doc) !== was) return focused(doc)?.blur();
    if (at) sel!.setBaseAndExtent(...at);
  };
}

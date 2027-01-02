/**
 * Gmail's colours, for what we draw on its page. They are not those of the
 * computer: Gmail has themes of its own, and the user can change them in
 * its quick settings while the tab is open.
 *
 * What Gmail does then (live 2026-12-20): it swaps a style element in the head
 * of its page, and a class on its body. Nothing in its lists changes, so nobody
 * who follows those hears of it, and what we had drawn kept the old colours
 * (dark words on dark) until the next click. So the head and that class are
 * followed here.
 *
 * - The colours are looked at once Gmail's script is through with its page,
 *   before that is painted: ours is in the new ones in the frame in which
 *   Gmail is. But once a frame at most: a tab that loads gets dozens of
 *   style sheets. And as a style sheet that Gmail loads for it is in, which
 *   the browser tells of its link (`load`). Of one that another style sheet
 *   brings in nobody is told: for that they are looked at twice more.
 * - Our own style sheets stand in that head too, and one of them changes
 *   with every bundle that comes on screen. They say nothing of Gmail's
 *   theme, and looking all the same would have the page styled once more in
 *   the very frame our list is drawn in.
 * - Nor does a style element with nothing in it: Gmail puts a new one there
 *   with every email that comes up (live 2026-12-30), and the page was styled
 *   up to six times for it, the first in the middle of the motion.
 *
 * What is taken: the colour of the card Gmail's lists stand on, whether that
 * is a dark one, and for our list's place the colours Gmail has under names
 * of its own (--gm3-...). It writes those on elements inside its column, not
 * on the body, so the copies of its rows in our list, which stand beside
 * that column, took the light ones in a dark theme (live 2026-12-20).
 *
 * Two things do not say what theme Gmail is in:
 * - A page that is still loading. It has no view for a second and more, and what
 *   we draw goes by the note of the last tab, which is wrong once after every
 *   change of theme made elsewhere: our panel stood white in a dark Gmail until
 *   the list was there. The card the view will stand on is there as soon as our
 *   panel is, and Gmail's page behind it. A dark one is taken at once
 *   (`darkAlready`). A light one is not: any page is white before its style
 *   sheets are in, and a user of a dark Gmail would see ours flash white at
 *   every start.
 * - An email. It is dark on white in a dark Gmail too (live 2026-12-20). So its
 *   view alone never makes a dark Gmail a light one: that takes a list.
 */
import { cardColor, colorOf, gmailColumn, isDark, setDark, THEME } from './column';
import { isList, mainView } from './dom';
import type { Env } from './env';

/** What the name of each style sheet of ours begins with. */
const OURS = 'tidings-';

/** After Gmail changed something about its style sheets its colours are looked at at once, and again this much later, ms. */
export const LOOK_AGAIN_MS = [300, 1500];

/** Everything about Gmail's page that a change of theme changes: its style sheets, and the classes on its body. */
function marks(doc: Document): unknown[] {
  const sheets = [...doc.head.querySelectorAll<HTMLElement>('style, link')].filter((el) => !el.id.startsWith(OURS) && (el.tagName !== 'STYLE' || el.firstChild));
  return [doc.body?.className, ...sheets.flatMap((el) => [el, el.firstChild, (el.firstChild as CharacterData | null)?.length, el.getAttribute('media'), el.getAttribute('href')])];
}

/** `fn` runs when Gmail's colours may be others than before, ahead of the frame that shows them. Returns the call that stops it. */
export function onTheme(env: Env, fn: () => void): () => void {
  const { doc } = env;
  if (!doc.head || !doc.body) return () => {};
  let was = marks(doc);
  /** They were looked at in this frame already: the call that ends the wait for the next one. */
  let frame: (() => void) | null = null;
  let more = false;
  const look = (): void => {
    more = frame !== null;
    if (more) return;
    frame = env.frame(() => {
      frame = null;
      if (more) look();
    });
    fn();
  };
  let later: (() => void)[] = [];
  const drop = (): void => later.splice(0).forEach((stop) => stop());
  const changed = (): void => {
    const now = marks(doc);
    if (now.length === was.length && now.every((x, i) => x === was[i])) return;
    was = now;
    look();
    drop();
    later = LOOK_AGAIN_MS.map((ms) => env.after(ms, fn));
  };
  const loaded = (e: Event): void => void ((e.target as Element).matches(`link:not([id^="${OURS}"])`) && look());
  // (It does not go up the page: it is heard on its way down.)
  doc.head.addEventListener('load', loaded, true);
  const stops = [env.watch(doc.head, changed), env.attr(doc.body, 'class', changed), () => doc.head.removeEventListener('load', loaded, true), drop, () => frame?.()];
  return () => stops.forEach((stop) => stop());
}

/** The colour of the card behind `view`. Null: it does not say, or it says no more than that an email is white. */
function cardOf(view: HTMLElement, dark: boolean): string | null {
  const color = cardColor(view);
  return color && dark && !isDark(color) && !isList(view) ? null : color;
}

/** Gmail is in a dark theme, though it has no view up yet: the colour of its card, or of its page where the card has none. Null: that is not known. */
export function darkAlready(doc: Document): string | null {
  for (const el of [gmailColumn(doc)?.firstElementChild, doc.body]) {
    const color = el && colorOf(el);
    // (One that lets most of what is behind it through says nothing.)
    if (color && !/^rgba\(.*,\s*0?\.[0-4]\d*\s*\)$/.test(color)) return isDark(color) ? color : null;
  }
  return null;
}

/** We draw in dark colours from here on, on a card of this one, until a view of Gmail's says more. */
export function wearDark(doc: Document, card: string): void {
  doc.documentElement.style.setProperty('--tidings-card', card);
  setDark(doc, true);
}

/** Gmail is in a dark theme, going by the card that `view` stands on (left out: whatever it has on show). Null: there is nothing to tell by yet. */
export function gmailIsDark(doc: Document, view: HTMLElement | null = mainView(doc)): boolean | null {
  if (!view) return darkAlready(doc) ? true : null;
  const color = cardOf(view, true);
  return color ? isDark(color) : null;
}

/** The names of what was last written on an element of ours for Gmail's colours. */
const written = new WeakMap<HTMLElement, string[]>();

/**
 * What we draw takes Gmail's colours as they are now. `view`: the view of
 * Gmail's they are read from (it need not be on show). `host`: the place of
 * our list. Returns whether Gmail is in a dark theme.
 */
export function wearTheme(doc: Document, view: HTMLElement, host: HTMLElement): boolean {
  const root = doc.documentElement.style;
  const was = doc.documentElement.getAttribute(THEME) === 'dark';
  const color = cardOf(view, was);
  // (A view that does not say, on its way in or out: as it was.)
  const dark = color ? isDark(color) : was;
  if (color && root.getPropertyValue('--tidings-card') !== color) root.setProperty('--tidings-card', color);
  setDark(doc, dark);
  const win = doc.defaultView;
  if (!win || !host.parentElement) return dark;
  // What a row of Gmail's takes from around it, where that is another thing than what one of ours does.
  const theirs = win.getComputedStyle(view);
  const ours = win.getComputedStyle(host.parentElement);
  const wanted = new Map<string, string>();
  for (let i = 0; i < theirs.length; i++) {
    const name = theirs[i]!;
    if (!name.startsWith('--') || name.startsWith('--' + OURS)) continue;
    const value = theirs.getPropertyValue(name);
    if (value !== ours.getPropertyValue(name)) wanted.set(name, value);
  }
  if (theirs.color && theirs.color !== ours.color) wanted.set('color', theirs.color);
  for (const name of written.get(host) ?? []) if (!wanted.has(name)) host.style.removeProperty(name);
  for (const [name, value] of wanted) if (host.style.getPropertyValue(name) !== value) host.style.setProperty(name, value);
  written.set(host, [...wanted.keys()]);
  return dark;
}

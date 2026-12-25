/**
 * The button in Gmail's search box that empties it (a cross), pressed while
 * the results of a search are on show. Gmail empties the box, opens its list
 * of recent searches below it, and leaves its address and the results where
 * they are (live 2026-12-25). For the user the search is over with that: our
 * list is to be back, as it was before.
 *
 * - The button is known by what it does, not by its name (that is in the
 *   page's language): a click inside the box's form after which the box is
 *   empty and was not before.
 * - Gmail may empty the box a moment after the click. It is looked at a few
 *   times, and no longer than EMPTIED_MS: later, it was something else.
 * - The caret leaves the box, for that is what closes the recent searches.
 *   Gmail puts it there as it empties the box, or a moment later: it is sent
 *   away again until the user presses something.
 * - Over a list that is no search (Sent, a label) the button only empties
 *   the box, and with an email up from the results, and no list beside it, it
 *   is Gmail's as well.
 */
import { cleanHash, isList, mainView } from './dom';
import type { Env } from './env';

const BOX = 'input[name="q"]';
/** When the box is looked at after a click beside it, ms. */
const LOOKS = [0, 50, 150, 300];
/** From then on an empty box has nothing to do with the click. */
export const EMPTIED_MS = LOOKS.at(-1)!;
/** For this long Gmail may still put the caret back into its box, ms. */
export const AWAY_MS = 600;

const isSearch = (hash: string): boolean => /^(advanced-)?search\//.test(cleanHash(hash));

/** `over`: the user is done with the search. */
export function onSearchCleared(env: Env, over: () => void): () => void {
  const { doc } = env;
  let ends: (() => void)[] = [];
  const end = (): void => {
    for (const fn of ends.splice(0)) fn();
  };
  const results = (): boolean => {
    const view = mainView(doc);
    return isSearch(env.hash()) && !!view && isList(view);
  };
  /** The caret is out of the box, and stays out of it until the user does something. */
  const outOf = (input: HTMLInputElement): void => {
    const blur = (): void => {
      if (doc.activeElement === input) input.blur();
    };
    const back = (e: Event): void => void (e.target === input && env.after(0, blur));
    doc.addEventListener('focusin', back, true);
    for (const type of ['pointerdown', 'keydown']) doc.addEventListener(type, end, true);
    ends.push(
      () => doc.removeEventListener('focusin', back, true),
      () => ['pointerdown', 'keydown'].forEach((type) => doc.removeEventListener(type, end, true)),
      env.after(AWAY_MS, end),
    );
    blur();
  };
  const click = (e: Event): void => {
    const target = e.target as Element | null;
    const input = target?.closest?.('form')?.querySelector<HTMLInputElement>(BOX);
    if (!input || target === input) return;
    end();
    if (!input.value || !results()) return;
    const from = env.hash();
    const look = (): void => {
      if (!ends.length || input.value) return;
      end();
      if (env.hash() !== from) return;
      outOf(input);
      over();
    };
    ends = LOOKS.map((ms) => env.after(ms, look));
  };
  doc.addEventListener('click', click, true);
  return () => {
    end();
    doc.removeEventListener('click', click, true);
  };
}

/**
 * The text in Gmail's empty search box in the first seconds of a tab. Gmail
 * first says "Search mail" there, and about three seconds later another text,
 * "Ask Gmail" (live 2026-12-16): a word that changes at the top of a page
 * that stands still otherwise. So the box says from its first frame what
 * Gmail settled on last time, as in the structure in use.
 *
 * It is Gmail's own box with another text for its hint and nothing more: the
 * browser draws that, where the box is empty, and moves it with the box when
 * Gmail makes that lower (46px, then 20px, about its middle). What Gmail
 * writes there itself counts from then on, and is what the next tab goes by.
 * When it writes nothing for a while the next tab goes by what it began with.
 *
 * (The words of a search that Gmail was sent to behind our list: searchBox.ts.)
 */
import type { Env } from './env';

/** Gmail has said by then what it has to say there, ms (as in the structure in use). */
export const SETTLE_MS = 8_000;

/** The text Gmail settled on, from tab to tab. */
export interface HintNote {
  read(): string | null;
  keep(text: string): void;
}

/** The box says what it said last. False: there is none yet. */
export function sayHint(env: Pick<Env, 'doc' | 'after' | 'attr'>, note: HintNote): boolean {
  const box = env.doc.querySelector<HTMLInputElement>('input[name="q"]');
  const began = box?.placeholder;
  if (!box || !began) return false;
  const last = note.read();
  if (last) box.placeholder = last;
  const settled = (text: string): void => {
    stop();
    late();
    if (text !== last) note.keep(text);
  };
  const stop = env.attr(box, 'placeholder', () => settled(box.placeholder));
  const late = env.after(SETTLE_MS, () => settled(began));
  return true;
}

/**
 * Gmail's own Back button over an email beside our list (reader.ts has its
 * place). A click on it is the left arrow: the email closes in that same step,
 * and Gmail is led back as it is after the key. Gmail itself gets to hear
 * nothing of the click: it would go to the list the email is in for Gmail,
 * which is another one where the email was opened by its id.
 *
 * In the picture of an email that is still to come (emailStill.ts) it does the same.
 *
 * With a menu or a window of Gmail's up the press is left to Gmail, which
 * closes that with it. (The engine knows Back for what it is: hands.ts.) So it
 * is where the email has the page to itself.
 */
import { stageOf } from './column';
import type { Env } from './env';
import { popupUp, windowUp } from './popups';
import { isOurs } from './press';
import { BACK, BAR, CARD, STILL_ID } from './reader';

const BUTTON = `:is(${CARD}, #${STILL_ID}) ${BAR} .T-I${BACK}`;

/** `closes`: the user wants the email closed. Gives back what ends it. */
export function installBack({ doc }: Pick<Env, 'doc'>, closes: () => void): () => void {
  const win = doc.defaultView!;
  /** The press that goes on is for us. */
  let ours = false;
  const heard = (e: MouseEvent): void => {
    if (isOurs(e) || e.button !== 0) return;
    const on = !!(e.target as Element | null)?.closest?.(BUTTON);
    if (e.type === 'mousedown') ours = on && stageOf(doc) === 'read-split' && !popupUp(doc) && !windowUp(doc);
    if (!ours || !on) return;
    // (Nothing takes the focus: the keys stay where they are. What listens at the window itself hears of it all the same.)
    e.preventDefault();
    e.stopPropagation();
    if (e.type !== 'click') return;
    ours = false;
    closes();
  };
  const TYPES = ['mousedown', 'mouseup', 'click'] as const;
  for (const type of TYPES) win.addEventListener(type, heard, true);
  return () => {
    for (const type of TYPES) win.removeEventListener(type, heard, true);
  };
}

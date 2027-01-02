/**
 * Waiting for Gmail's settings. They are looked at whenever the page changes,
 * and not by the clock: in a tab that was out of sight for some minutes that
 * is looked at once a minute only.
 */
import { DRAW_MS, WAIT_MS } from './protocol';

/** So long something of Gmail's has to close, before it is told once more. */
export const CLOSE_MS = 200;

/** What stopped it, in words for the user. */
export class Refused extends Error {}
export const NO_ANSWER = 'Gmail did not answer. Try again.';

/** `look` runs at each change of the page, or of its address. The call it returns ends that. */
function watch(look: () => void): () => void {
  const seer = new MutationObserver(look);
  seer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  addEventListener('hashchange', look);
  return () => {
    seer.disconnect();
    removeEventListener('hashchange', look);
  };
}

/** What `get` gives once there is anything. */
export function until<T>(get: () => T | null | undefined | false, ms = WAIT_MS): Promise<T> {
  return new Promise((done, fail) => {
    const over = (then: () => void): void => {
      unwatch();
      clearTimeout(bound);
      then();
    };
    const look = (): boolean => {
      try {
        const v = get();
        if (v) over(() => done(v));
        return !!v;
      } catch (e) {
        over(() => fail(e));
        return true;
      }
    };
    const unwatch = watch(look);
    const bound = setTimeout(() => look() || over(() => fail(new Refused(NO_ANSWER))), ms);
    look();
  });
}

/** That number has stayed what it is for a moment. (Gmail may still be drawing its rows, and nothing tells which is the last.) */
export function still(count: () => number): Promise<void> {
  return new Promise((done) => {
    let was = count();
    const over = (): void => {
      unwatch();
      done();
    };
    let clock = setTimeout(over, DRAW_MS);
    const unwatch = watch(() => {
      if (was === (was = count())) return;
      clearTimeout(clock);
      clock = setTimeout(over, DRAW_MS);
    });
  });
}

/*
 * What we just changed is on screen before Gmail is asked for work that
 * blocks the page. Gmail has it to itself for 0.1-0.4s over a key (longest
 * in a long list), and given the key first nothing moved for that long after
 * e, z or a label off (live 2026-12-22, Q153, Q276). Once drawn, the motions
 * run on beside it (gmail-dom/rowGlide).
 *
 * Never out of order: the next key or press, which can come before that frame
 * on a busy page, finds everything asked for before it done.
 */
const due = new Set<() => void>();

export function afterPaint(then: () => void): void {
  const go = () => {
    if (!due.delete(go)) return;
    clearTimeout(late);
    then();
  };
  due.add(go);
  // No frames in a tab in the background.
  const late = setTimeout(go, 80);
  requestAnimationFrame(() => setTimeout(go, 0));
}
/** `ms` from now, or right before the next key or press. */
export function inAMoment(ms: number, then: () => void): void {
  const go = () => {
    if (!due.delete(go)) return;
    clearTimeout(timer);
    then();
  };
  due.add(go);
  const timer = setTimeout(go, ms);
}
export const painted = () => new Promise<void>((done) => afterPaint(done));

const INPUT = ['keydown', 'pointerdown', 'mousedown'] as const;
/** Before every other listener of ours. */
export function installAfterPaint(): () => void {
  const onInput = (e: Event) => {
    if (e.isTrusted) for (const go of [...due]) go();
  };
  for (const t of INPUT) window.addEventListener(t, onInput, true);
  return () => INPUT.forEach((t) => window.removeEventListener(t, onInput, true));
}

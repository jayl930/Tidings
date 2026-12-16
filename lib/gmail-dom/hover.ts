/**
 * Gmail's hover look is a class it puts on and takes off as the mouse moves:
 * `aqw` on a list row (its date gives way to the archive, delete, mark read
 * and snooze buttons) and a class ending in `-JW` on a button, star or
 * checkbox (verified live 2026-12-16).
 *
 * Our page observer must let these go by without reading the page. On a row,
 * Gmail takes `aqw` off for a moment when the mouse passes from the date onto
 * a button that took its place, and puts it back on the next mouseover. Any
 * layout read in an observer at that moment (offsetHeight, getBoundingClientRect)
 * lays the row out without its buttons, the browser never sends that
 * mouseover, the date comes back under the mouse, Gmail shows the buttons
 * again, and the row flickers every frame for as long as the mouse rests there
 * (proven on plain Gmail too: one observer that reads offsetHeight is enough).
 */
const HOVER = /^(?:aqw|[\w-]+-JW)$/;

type ClassRecord = Pick<MutationRecord, 'type' | 'attributeName' | 'oldValue'> & {
  target: object;
};

const tokens = (s: unknown) => (typeof s === 'string' ? s.split(/\s+/).filter(Boolean) : []);

/** True when every record is only Gmail's hover look coming or going. Needs attributeOldValue. */
export function onlyHover(recs: readonly ClassRecord[]): boolean {
  if (!recs.length) return false;
  for (const r of recs) {
    if (r.type !== 'attributes' || r.attributeName !== 'class' || r.oldValue == null) return false;
    const was = new Set(tokens(r.oldValue));
    const now = new Set(tokens((r.target as { className?: unknown }).className));
    for (const c of now) if (!was.has(c) && !HOVER.test(c)) return false;
    for (const c of was) if (!now.has(c) && !HOVER.test(c)) return false;
  }
  return true;
}

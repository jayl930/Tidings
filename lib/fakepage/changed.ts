/**
 * What a rule reads off the page, kept until the page changes there: for the
 * rules that look at every single moment of a run (screenRules.ts,
 * random.test.ts). Time moves on some ten thousand times in a run, and at most
 * of those moments nothing is drawn. Looking it all up anew each time was a
 * third of what a run took. What is kept is what looking again would find: so
 * nothing is seen less.
 *
 * It goes by the page's own record of what changed (elements that came or
 * went, attributes, text), which is there at once, not only once it is told.
 * What is no part of the page (the clock, the core, what the engine says) and
 * what is in a shadow root is not in that record: a rule looks at that every
 * time.
 */

/**
 * What `look` finds on a page, looked up again only once something there has
 * changed. `about`: a selector for all the elements it goes by. It is looked up
 * again then only once one of these changed, or something in one, or one came
 * or went. (What the look itself writes on the page does not count.)
 */
export function keptBy<T>(look: (doc: Document) => T, about?: string): (doc: Document) => T {
  const kept = new WeakMap<Document, { changed(): boolean; found: T }>();
  return (doc) => {
    const k = kept.get(doc);
    if (k && !k.changed()) return k.found;
    const now = k ?? { changed: changes(doc, about), found: undefined as T };
    now.found = look(doc);
    now.changed();
    kept.set(doc, now);
    return now.found;
  };
}

/** To be asked again and again: whether anything (about these elements) changed since the last time. */
function changes(doc: Document, about?: string): () => boolean {
  /** Those there were: one that is changed into something else is none any more. */
  let were = new WeakSet<Node>();
  const known = (): void => {
    were = new WeakSet(about ? doc.querySelectorAll(about) : []);
  };
  const has = (node: Node): boolean => {
    const el = (node.nodeType === 1 ? node : node.parentElement) as Element | null;
    return were.has(node) || !!el?.closest(about!);
  };
  const concerns = (r: MutationRecord): boolean =>
    !about || has(r.target) || [...r.addedNodes, ...r.removedNodes].some((n) => were.has(n) || (n.nodeType === 1 && ((n as Element).matches(about) || !!(n as Element).querySelector(about))));
  const said: MutationRecord[] = [];
  const view = doc.defaultView as Window & typeof globalThis;
  // (Told by itself between two turns of the event loop: that is kept for whoever asks next.)
  const seen = new view.MutationObserver((records) => said.push(...records));
  seen.observe(doc, { subtree: true, childList: true, attributes: true, characterData: true });
  known();
  return () => {
    const changed = [...said.splice(0), ...seen.takeRecords()].some(concerns);
    if (changed) known();
    return changed;
  };
}

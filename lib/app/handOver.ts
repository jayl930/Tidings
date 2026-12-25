/**
 * What the two scripts of a tab say to each other. They are made apart, and
 * share nothing but the page and the tab's window (in a world of the
 * extension's own: neither Gmail nor its page can see it).
 *
 * The first one (boot.ts) puts our elements on the page as soon as Gmail's
 * row is there. The other one (app.ts) may have run before that, or may still
 * be to come. When it is there it goes on with them in the very same step:
 * it is not told of the row otherwise, and what nobody takes over goes again
 * after a while.
 */
type Tab = Window & { tidingsNext?: () => void };
const tab = (doc: Document): Tab | null => doc.defaultView;

/** The second script is there: `fn` runs when the first one has put our elements on the page. Returns the call that ends it. */
export function awaitFirst(doc: Document, fn: () => void): () => void {
  const win = tab(doc);
  if (!win) return () => {};
  win.tidingsNext = fn;
  return () => {
    if (win.tidingsNext === fn) delete win.tidingsNext;
  };
}

/** The first one has. False: the second one is still to come. */
export function handOver(doc: Document): boolean {
  const next = tab(doc)?.tidingsNext;
  next?.();
  return !!next;
}

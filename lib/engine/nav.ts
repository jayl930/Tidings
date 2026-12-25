/**
 * The user's click on "Inbox" in Gmail's own menu at the left. Our list
 * stands over Gmail's inbox, and most of the time Gmail is on its inbox
 * already: then the click changes nothing in Gmail, its address neither, so
 * there is nothing else to tell that the user asked for the whole inbox.
 * The click is only heard. Gmail does with it what it always does.
 */

/**
 * `fn` runs when the user clicks Gmail's own entry for its inbox, before
 * Gmail hears of it. Not for a click that opens it somewhere else (with
 * Ctrl, the middle button). Returns the call that stops it.
 */
export function onInboxClick(doc: Document, fn: () => void): () => void {
  const heard = (e: MouseEvent): void => {
    if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const at = e.target as Element | null;
    // The whole line of the menu takes the click, not only the word in it.
    const link = at?.closest?.('a[href]') ?? at?.closest?.('.TO')?.querySelector('a[href]');
    if (link?.getAttribute('href')!.endsWith('#inbox')) fn();
  };
  doc.addEventListener('click', heard, true);
  return () => doc.removeEventListener('click', heard, true);
}

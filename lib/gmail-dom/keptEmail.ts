/*
 * Gmail's right split keeps the email that was open in a list for when that
 * list shows again: back on #inbox it opens that email again and marks it
 * read. A Refresh reads the inbox pages, so a mail read in the plain inbox
 * earlier and unread since was marked read by a Refresh in a bundle, and
 * drawn over the bundle for a moment (live 2026-12-21, QA Q128). Gmail keeps
 * it with nothing of it left in the page (seen live from Home), so the
 * inbox lists with an email left open are noted here as they are seen.
 */

const kept = new Set<string>();
const inboxList = (h: string) => /^#(inbox|category\/[^/]+)(\/p\d+)?$/.test(h);

/** What a read of the page saw: the list on screen, an email open beside it, the list's rows. */
export function noteKeptEmail(hash: string, openInSplit: boolean, rowsVisible: boolean): void {
  if (!inboxList(hash)) return;
  if (openInSplit) kept.add(hash);
  else if (rowsVisible) kept.delete(hash);
}

/** An inbox list was left with an email open in it: going back there opens that email. */
export const inboxEmailKept = (): boolean => kept.size > 0;

/** For tests. */
export function forgetKeptEmails(): void {
  kept.clear();
}

/**
 * Gmail's own views that the panel leads to: Gmail's menu, where they stand
 * otherwise, is hidden while the panel is there. Those the user chose stand as
 * icons at the panel's foot, the others in the menu behind its three dots
 * (lib/widgets/foot.ts, more.ts). Which those are is a setting (`Prefs.views`).
 */

/** In the order Gmail has them in. An id is what Gmail's address says of that view. */
export const GMAIL_VIEWS = [
  { id: 'starred', name: 'Starred' },
  { id: 'snoozed', name: 'Snoozed' },
  { id: 'imp', name: 'Important' },
  { id: 'sent', name: 'Sent' },
  { id: 'scheduled', name: 'Scheduled' },
  { id: 'drafts', name: 'Drafts' },
  { id: 'all', name: 'All mail' },
  { id: 'spam', name: 'Spam' },
  { id: 'trash', name: 'Trash' },
] as const;
export type GmailView = (typeof GMAIL_VIEWS)[number]['id'];

/** The foot of the panel has room for so many, the name of one of them and the three dots. */
export const MAX_VIEWS = 4;

/** Those of `ids` that are views, each once, and no more than there is room for. */
export const asViews = (ids: readonly string[]): GmailView[] => [...new Set(ids)].filter((id): id is GmailView => GMAIL_VIEWS.some((v) => v.id === id)).slice(0, MAX_VIEWS);

/** The view Gmail's address (after its '#') is in: its list, a further page of it, or an email opened from it. */
export const viewAt = (hash: string): GmailView | null => GMAIL_VIEWS.find((v) => v.id === hash.split(/[/?]/)[0])?.id ?? null;

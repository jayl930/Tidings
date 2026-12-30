/**
 * Sort existing mail: the options page asks, the Gmail tab of that account
 * does the work in Gmail's own Filters settings (each chosen filter is
 * saved again with "Also apply filter to matching conversations" ticked, so
 * Gmail sorts the old mail on its side, thousands of mails included).
 *
 * The two sides talk only through chrome.storage.local, per account:
 *   sortReq:<a>  options page -> Gmail tab: list the filters, run, or stop
 *   filters:<a>  Gmail tab -> options page: the filters it read
 *   sortJob:<a>  Gmail tab -> options page: progress of a run
 */

/** One Gmail filter as its Filters settings row shows it. */
export interface FilterInfo {
  /** Stable while the filter list does not change: position + text. */
  id: string;
  /** "Matches:" text, e.g. from:(x@y.com) */
  match: string;
  /** "Do this:" text, e.g. Skip Inbox, Apply label "News" */
  action: string;
  /** Sends matching mail to Trash: off unless the person turns it on. */
  deletes: boolean;
}

export interface FilterList {
  at: number;
  filters: FilterInfo[];
  /** Why the list could not be read, in words for the page. */
  error?: string;
}

export type SortReq =
  | { kind: 'list'; at: number }
  | { kind: 'run'; at: number; ids: string[] }
  | { kind: 'stop'; at: number };

export type ItemStatus = 'waiting' | 'running' | 'done' | 'failed';

export interface SortJob {
  at: number;
  state: 'running' | 'done' | 'stopped' | 'failed';
  items: { id: string; status: ItemStatus; count?: number; note?: string }[];
  error?: string;
}

export const reqKey = (a: string) => `local:sortReq:${a}` as const;
export const listKey = (a: string) => `local:filters:${a}` as const;
export const jobKey = (a: string) => `local:sortJob:${a}` as const;

/** A run that has not moved for this long belongs to a closed Gmail tab. */
export const STALE_MS = 90_000;

/** What the tab's look at the filters is made of, ms at most: it makes sure that no other tab is at it, Gmail shows them, and Gmail draws the last of them. */
export const CLAIM_MS = 240;
export const WAIT_MS = 15_000;
export const DRAW_MS = 300;
/** So long that look takes at most. In a tab nobody looks at a clock can be a second late, at each of the three and as it sets out. */
export const LIST_MS = CLAIM_MS + WAIT_MS + DRAW_MS + 4 * 1_000;

/** Short stable hash, for filter ids. */
export function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export const filterId = (index: number, match: string, action: string) => `${index}-${hash(match + '\n' + action)}`;

/** "Also apply filter to 1,284 matching conversations." -> 1284 */
export function countFromLabel(text: string): number | undefined {
  const m = text.replace(/[  ]/g, ' ').match(/\d[\d,.\s]*/);
  if (!m) return undefined;
  const n = Number(m[0].replace(/[^\d]/g, ''));
  return Number.isFinite(n) ? n : undefined;
}

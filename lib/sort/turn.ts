/**
 * Who works in Gmail's settings: one tab of an account at a time, and in it one
 * thing at a time ("Sort existing mail", or the labels: lib/labels). The others
 * wait until it is their turn. The browser's own locks see to that, and a tab
 * that is closed gives its turn back by that.
 *
 * What the options page asks for stays where it was written until a tab takes
 * it, in its turn: so it is done once, and by a tab that was opened after it was
 * asked for, too.
 */
import { storage } from 'wxt/utils/storage';

const TURN = 'tidings-settings:';
const SORTING = 'tidings-sorting:';

/** (Neither the storage nor the locks are there any more once the extension was reloaded under this tab: nobody has to hear of it.) */
export const quiet = (p: Promise<unknown>): void => void p.catch(() => {});

export const inTurn = async <T>(account: string, does: () => Promise<T>): Promise<Awaited<T>> => await navigator.locks.request(TURN + account, does);

/** Mail is being sorted in this tab, in its turn: that can take many minutes. */
export const sorting = async <T>(account: string, does: () => Promise<T>): Promise<Awaited<T>> => await navigator.locks.request(SORTING + account, does);
/** It is, in this tab or in another. */
export const isSorting = async (account: string): Promise<boolean> => !!(await navigator.locks.query()).held?.some((l) => l.name === SORTING + account);

/** What is asked for under `key`, for whoever takes it. Null: nothing, or nobody waits for it any more. */
export async function take<R extends { until: number }>(key: `local:${string}`): Promise<R | null> {
  const r = await storage.getItem<R>(key);
  if (r) await storage.removeItem(key);
  return r && Date.now() < r.until ? r : null;
}

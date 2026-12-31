/**
 * Who works in Gmail's settings: one tab of an account at a time, and in it one
 * thing at a time ("Sort existing mail", or the labels: lib/labels). The first
 * to take the lock has it.
 */
import { storage } from 'wxt/utils/storage';
import { CLAIM_MS, STALE_MS } from './protocol';

/** What this tab goes by. */
export const TAB = Math.random().toString(36).slice(2);
const lockKey = (a: string) => `local:sortLock:${a}` as const;

/** (The storage cannot be written to any more once the extension was reloaded under this tab: nobody has to hear of it.) */
export const quiet = (p: Promise<unknown>): void => void p.catch(() => {});

/** This tab is at it, whatever it does there. */
let busy = false;

/** The turn is this tab's: true. Then `giveTurn` is due. */
export async function takeTurn(account: string): Promise<boolean> {
  if (busy) return false;
  busy = true;
  let mine = false;
  try {
    const l = await storage.getItem<{ tab: string; at: number }>(lockKey(account));
    if (l && l.tab !== TAB && Date.now() - l.at < STALE_MS) return false;
    await keepTurn(account);
    await new Promise((r) => setTimeout(r, (CLAIM_MS / 2) * (1 + Math.random())));
    mine = (await storage.getItem<{ tab: string }>(lockKey(account)))?.tab === TAB;
    return mine;
  } finally {
    busy = mine;
  }
}

/** It goes on: nobody takes the lock for one a closed tab left behind. */
export const keepTurn = (account: string): Promise<void> => storage.setItem(lockKey(account), { tab: TAB, at: Date.now() });

export function giveTurn(account: string): void {
  busy = false;
  quiet(storage.removeItem(lockKey(account)));
}

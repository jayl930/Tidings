/**
 * The user's label rules, applied to the mail that is there: "Sort existing
 * mail" (runner.ts), asked for from a tab of Gmail and not from the options
 * page. Only filters that apply a label, and none that deletes.
 */
import { storage } from 'wxt/utils/storage';
import { jobKey, listKey, reqKey, STALE_MS, type FilterList, type SortJob, type SortReq } from './protocol';

/** Gmail's list of filters has to be there by then. */
const LIST_MS = 40_000;
/** The tab that listed them is on its way back from there: the run is asked for again until it begins. */
const BEGIN_MS = 3_000;
const BEGINS = 6;

/** The next value under `key` that is as wanted. Null: none came for so long. */
const next = <T>(key: `local:${string}`, wanted: (v: T) => boolean, ms: number): Promise<T | null> =>
  new Promise((done) => {
    const end = (v: T | null): void => (stop(), clearTimeout(timer), done(v));
    const stop = storage.watch<T>(key, (v) => {
      if (!v) return;
      if (wanted(v)) return end(v);
      clearTimeout(timer);
      timer = setTimeout(() => end(null), ms);
    });
    let timer = setTimeout(() => end(null), ms);
  });

const ask = (account: string, req: SortReq): Promise<void> => storage.setItem(reqKey(account), req);

/** True: each of them was applied, or there are none. */
export async function applyLabelRules(account: string): Promise<boolean> {
  const listed = next<FilterList>(listKey(account), () => true, LIST_MS);
  await ask(account, { kind: 'list', at: Date.now() });
  const list = await listed;
  if (!list || list.error) return false;
  const ids = list.filters.filter((f) => !f.deletes && /apply label/i.test(f.action)).map((f) => f.id);
  if (!ids.length) return true;
  const job = jobKey(account);
  let begun: SortJob | null = null;
  for (let n = 0; n < BEGINS && !begun; n++) {
    const begins = next<SortJob>(job, () => true, BEGIN_MS);
    await ask(account, { kind: 'run', at: Date.now(), ids });
    begun = await begins;
  }
  const over = (j: SortJob): boolean => j.state !== 'running';
  const last = begun && over(begun) ? begun : begun && (await next<SortJob>(job, over, STALE_MS));
  return !!last && last.state === 'done' && last.items.every((i) => i.status === 'done');
}

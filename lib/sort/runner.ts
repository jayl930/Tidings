/**
 * The Gmail tab's side of "Sort existing mail" (see protocol.ts). It works in
 * Gmail's own Filters settings: reads the filter rows, and for each chosen
 * filter opens edit, presses Continue, ticks "Also apply filter to N
 * matching conversations" and presses Update filter. Gmail then sorts the
 * old mail on its own servers. Afterwards the tab goes back where it was.
 *
 * It touches nothing of ours, and knows of the tab only its address (`Way`).
 */
import { storage } from 'wxt/utils/storage';
import { countFromLabel, filterId, jobKey, listKey, reqKey, type FilterInfo, type FilterList, type SortJob, type SortReq } from './protocol';
import * as F from './filtersDom';
import { inTurn, quiet, sorting, take } from './turn';

/** The way to a page of Gmail's settings: gets the tab ready for it, and gives the way back to where it was. */
export interface Way {
  out(place: string): Promise<() => void>;
}

export interface SortRunner {
  /** The user's label rules, applied to the mail that is there: each filter that applies a label, and none that deletes. True: each of them was, or there are none. */
  applyLabelRules(): Promise<boolean>;
  stop(): void;
}

export function installSortRunner(account: string, way: Way): SortRunner {
  /** The run is to end after the filter it is at. */
  let stop = false;

  /** At Gmail's filters, in this tab's turn. */
  const there = async <T>(does: () => Promise<T>): Promise<T> => {
    const back = await way.out(F.FILTERS);
    try {
      return await does();
    } finally {
      back();
    }
  };

  const onReq = (): Promise<void> =>
    inTurn(account, async () => {
      const r = await take<SortReq>(reqKey(account));
      if (r?.kind === 'list') await there(list);
      if (r?.kind === 'run') await there(() => run(r.ids));
    }).catch((e) => console.error('[tidings] sort mail:', e));

  async function readFilters(): Promise<FilterInfo[]> {
    await F.openFilters();
    return F.rows().map((r, i) => ({ id: filterId(i, r.match, r.action), match: r.match, action: r.action, deletes: r.deletes }));
  }

  async function list() {
    let filters: FilterInfo[] = [];
    let error: string | undefined;
    try {
      filters = await readFilters();
    } catch {
      error = "Gmail's Filters settings did not open. Sort mail reads Gmail in English for now: if Gmail is in English, reload the Gmail tab and try again.";
    }
    await storage.setItem<FilterList>(listKey(account), { at: Date.now(), filters, error });
  }

  /** True: each of them was applied. */
  const run = (ids: string[]): Promise<boolean> =>
    sorting(account, async () => {
      stop = false;
      const job: SortJob = { at: 0, state: 'running', items: ids.map((id) => ({ id, status: 'waiting' })) };
      const writeJob = () => quiet(storage.setItem(jobKey(account), { ...job, at: Date.now() }));
      writeJob();
      try {
        for (const item of job.items) {
          if (stop) break;
          item.status = 'running';
          writeJob();
          try {
            await F.openFilters();
            const rows = F.rows();
            const i = rows.findIndex((r, n) => filterId(n, r.match, r.action) === item.id);
            if (i < 0) throw new Error('This filter changed in Gmail since the list was read.');
            const text = await F.applyToExisting(rows[i]!.el);
            item.count = countFromLabel(text ?? '') ?? 0;
            item.status = 'done';
          } catch (e) {
            item.status = 'failed';
            item.note = e instanceof Error && e.message ? e.message : 'Gmail did not answer.';
            await F.closeDialogs();
          }
          writeJob();
        }
        job.state = stop ? 'stopped' : 'done';
      } catch (e) {
        job.state = 'failed';
        job.error = String(e);
      }
      writeJob();
      return job.items.every((i) => i.status === 'done');
    });

  // (What was asked for before this tab was there is done as well.)
  void onReq();
  return {
    applyLabelRules: () =>
      inTurn(account, () =>
        there(async () => {
          const ids = (await readFilters()).filter((f) => !f.deletes && /apply label/i.test(f.action)).map((f) => f.id);
          return !ids.length || run(ids);
        }),
      ),
    stop: storage.watch<SortReq>(reqKey(account), (r) => {
      if (r?.kind === 'stop') stop = true;
      else if (r) void onReq();
    }),
  };
}

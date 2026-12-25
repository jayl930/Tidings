/**
 * The Gmail tab's side of "Sort existing mail" (see protocol.ts). It works in
 * Gmail's own Filters settings: reads the filter rows, and for each chosen
 * filter opens edit, presses Continue, ticks "Also apply filter to N
 * matching conversations" and presses Update filter. Gmail then sorts the
 * old mail on its own servers. Afterwards the tab goes back where it was.
 *
 * Both structures use it: it touches nothing of either, and knows of the tab
 * only its address (`Way`).
 */
import { storage } from 'wxt/utils/storage';
import { countFromLabel, filterId, jobKey, listKey, reqKey, STALE_MS, type FilterInfo, type SortJob, type SortReq } from './protocol';
import * as F from './filtersDom';

const TAB = Math.random().toString(36).slice(2);
const lockKey = (a: string) => `local:sortLock:${a}` as const;

/** The way to Gmail's filters: gets the tab ready for them, and gives the way back to where it was. */
export interface Way {
  out(): Promise<() => void>;
}
/** By the address alone. (Opening the filters goes there by itself.) */
const BY_ADDRESS: Way = {
  out: async () => {
    const back = location.hash;
    return () => {
      if (location.hash !== back) location.hash = back;
    };
  },
};

/** (The storage cannot be written to any more once the extension was reloaded under this tab: nobody has to hear of it.) */
const quiet = (p: Promise<unknown>): void => void p.catch(() => {});

export function installSortRunner(account: string, way: Way = BY_ADDRESS): () => void {
  const started = Date.now();
  let busy = false;
  let stop = false;
  let job: SortJob | null = null;

  const writeJob = () => {
    if (!job) return;
    job.at = Date.now();
    quiet(storage.setItem(jobKey(account), job));
  };

  /** One Gmail tab per account does the work: the first to take the lock. */
  const claim = async (): Promise<boolean> => {
    const l = await storage.getItem<{ tab: string; at: number }>(lockKey(account));
    if (l && l.tab !== TAB && Date.now() - l.at < STALE_MS) return false;
    await storage.setItem(lockKey(account), { tab: TAB, at: Date.now() });
    await sleep(120 + Math.random() * 120);
    return (await storage.getItem<{ tab: string }>(lockKey(account)))?.tab === TAB;
  };
  const release = () => quiet(storage.removeItem(lockKey(account)));

  const onReq = async (r: SortReq | null) => {
    if (!r || r.at < started - 2000 || Date.now() - r.at > 15_000) return;
    if (r.kind === 'stop') return void (stop = true);
    if (busy) return;
    if (!(await claim())) return;
    busy = true;
    let back: () => void = () => {};
    try {
      back = await way.out();
      if (r.kind === 'list') await list();
      else await run(r.ids);
    } catch (e) {
      console.error('[gmail-bundles] sort', e);
    } finally {
      back();
      busy = false;
      release();
    }
  };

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
    await storage.setItem(listKey(account), { at: Date.now(), filters, error });
  }

  async function run(ids: string[]) {
    stop = false;
    job = { at: Date.now(), state: 'running', items: ids.map((id) => ({ id, status: 'waiting' })) };
    writeJob();
    try {
      for (const item of job.items) {
        if (stop) break;
        item.status = 'running';
        writeJob();
        quiet(storage.setItem(lockKey(account), { tab: TAB, at: Date.now() }));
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
  }

  return storage.watch<SortReq>(reqKey(account), (r) => void onReq(r));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

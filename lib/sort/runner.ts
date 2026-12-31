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
import { countFromLabel, filterId, jobKey, listKey, reqKey, type FilterInfo, type SortJob, type SortReq } from './protocol';
import * as F from './filtersDom';
import { giveTurn, keepTurn, quiet, takeTurn } from './turn';

/** The way to a page of Gmail's settings: gets the tab ready for it, and gives the way back to where it was. */
export interface Way {
  out(place: string): Promise<() => void>;
}

export function installSortRunner(account: string, way: Way): () => void {
  const started = Date.now();
  let stop = false;
  let job: SortJob | null = null;

  const writeJob = () => {
    if (!job) return;
    job.at = Date.now();
    quiet(storage.setItem(jobKey(account), job));
  };

  const onReq = async (r: SortReq | null) => {
    if (!r || r.at < started - 2000 || Date.now() - r.at > 15_000) return;
    if (r.kind === 'stop') return void (stop = true);
    if (!(await takeTurn(account))) return;
    let back: () => void = () => {};
    try {
      back = await way.out(F.FILTERS);
      if (r.kind === 'list') await list();
      else await run(r.ids);
    } catch (e) {
      console.error('[tidings] sort mail:', e);
    } finally {
      back();
      giveTurn(account);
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
        quiet(keepTurn(account));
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

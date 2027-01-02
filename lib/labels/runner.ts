/**
 * The Gmail tab's side of the labels in the options page (see protocol.ts):
 * works in Gmail's own Labels settings (labelsDom.ts), one request at a time,
 * and says with each what labels there are then. Afterwards the tab goes back
 * where it was.
 *
 * It knows of the tab only the way there and back (`Way`).
 */
import { storage } from 'wxt/utils/storage';
import { gone, here, inTurn, isSorting, quiet, take } from '../sort/turn';
import * as D from './labelsDom';
import { ELSE_MS, HEARD_MS, labelReqKey, labelsKey, renamed, within, type LabelAnswer, type LabelReq } from './protocol';

/** The way to a page of Gmail's settings, and back from there. `changed`: the labels are not what they were. */
export interface Way {
  out(place: string): Promise<(changed?: boolean) => void>;
}

/** What else goes by the names of labels: each of these is called so now, or is gone (null). */
export type Renamed = (names: ReadonlyMap<string, string | null>) => Promise<void>;

/** What this tab goes by. */
const TAB = Math.random().toString(36).slice(2);
const UNREAD = "Gmail's Labels settings did not open. Reload the Gmail tab and try again.";
const SORTING = 'Gmail is sorting your mail. Try again once that is done.';

export function installLabelRunner(account: string, way: Way, along: Renamed): () => void {
  const key = labelReqKey(account);
  const told = () => storage.getItem<LabelAnswer>(labelsKey(account));
  const tell = (a: LabelAnswer) => storage.setItem(labelsKey(account), a);

  const does = async (r: LabelReq): Promise<void> => {
    let back: (changed?: boolean) => void = () => {};
    let changed = false;
    let knows = true;
    const answer: LabelAnswer = { to: r.at, at: 0, by: TAB, labels: null };
    try {
      back = await way.out(D.LABELS);
      await D.openLabels().catch(() => {
        throw new D.Refused(UNREAD);
      });
      if (r.kind === 'save') {
        const its = (D.labels() ?? []).map((l) => l.path).filter((p) => r.from !== null && within(p, r.from));
        knows = await D.save(r.from, r.path);
        changed = answer.saved = true;
        await along(new Map(its.map((p) => [p, renamed(p, r.from!, r.path)])));
        if (r.color !== undefined) await D.paint(r.path, r.color);
      } else if (r.kind === 'remove') {
        // (Whatever is said of it then: Gmail may have done it.)
        changed = true;
        knows = await D.remove(r.all);
        await along(new Map(r.all.map((p) => [p, null])));
      }
    } catch (e) {
      answer.error = e instanceof D.Refused ? e.message : 'Something went wrong in Gmail. Try again.';
      if (e instanceof D.Behind) knows = changed = false;
      if (!(e instanceof D.Refused)) console.error('[tidings] labels:', e);
      await D.closeAll();
    } finally {
      if (knows) answer.labels = D.labels();
      back(changed);
      await tell({ ...answer, at: Date.now() });
    }
  };

  const onReq = async (): Promise<void> => {
    const last = await told();
    // (What was known of them stands.)
    if (await isSorting(account)) {
      const r = await take<LabelReq>(key);
      return r ? tell({ ...(last ?? { labels: null, at: 0 }), to: r.at, error: SORTING, saved: false }) : undefined;
    }
    if (last?.by && last.by !== TAB && Date.now() - last.at < HEARD_MS) await gone(last.by, ELSE_MS);
    await inTurn(account, async () => {
      const r = await take<LabelReq>(key);
      if (r) await does(r);
    });
  };

  // (What was asked for before this tab was there is done as well. Where the extension was reloaded under it nobody has to hear of it.)
  quiet(onReq());
  const unwatch = storage.watch<LabelReq>(key, (r) => r && quiet(onReq()));
  const leave = here(TAB);
  return () => {
    unwatch();
    leave();
  };
}

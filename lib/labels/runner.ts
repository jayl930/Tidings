/**
 * The Gmail tab's side of the labels in the options page (see protocol.ts):
 * works in Gmail's own Labels settings (labelsDom.ts), one request at a time,
 * and says with each what labels there are then. Afterwards the tab goes back
 * where it was.
 *
 * It knows of the tab only the way there and back (`Way`).
 */
import { storage } from 'wxt/utils/storage';
import { giveTurn, quiet, takeTurn } from '../sort/turn';
import * as D from './labelsDom';
import { labelReqKey, labelsKey, type LabelAnswer, type LabelReq } from './protocol';

/** The way to a page of Gmail's settings, and back from there. `changed`: the labels are not what they were. */
export interface Way {
  out(place: string): Promise<(changed?: boolean) => void>;
}

const UNREAD = "Gmail's Labels settings did not open. Reload the Gmail tab and try again.";

export function installLabelRunner(account: string, way: Way): () => void {
  const started = Date.now();

  const onReq = async (r: LabelReq | null): Promise<void> => {
    if (!r || r.at < started - 2000 || Date.now() - r.at > 15_000) return;
    if (!(await takeTurn(account))) return;
    let back: (changed?: boolean) => void = () => {};
    let changed = false;
    const answer: LabelAnswer = { to: r.at, at: 0, labels: null };
    try {
      back = await way.out(D.LABELS);
      await D.openLabels().catch(() => {
        throw new D.Refused(UNREAD);
      });
      if (r.kind === 'save') {
        await D.save(r.from, r.path);
        changed = answer.saved = true;
        if (r.color !== undefined) await D.paint(r.path, r.color);
      } else if (r.kind === 'remove') {
        // (Whatever is said of it then: Gmail may have done it.)
        changed = true;
        await D.remove(r.all);
      }
    } catch (e) {
      answer.error = e instanceof D.Refused ? e.message : 'Something went wrong in Gmail. Try again.';
      if (!(e instanceof D.Refused)) console.error('[tidings] labels:', e);
      await D.closeAll();
    } finally {
      if (answer.error !== UNREAD) answer.labels = D.labels();
      back(changed);
      giveTurn(account);
      quiet(storage.setItem(labelsKey(account), { ...answer, at: Date.now() }));
    }
  };

  return storage.watch<LabelReq>(labelReqKey(account), (r) => void onReq(r));
}

/**
 * The chips of labels beside the subject of the email in Gmail's reader, where
 * one of them was taken off a moment ago: it is gone from the key on, and stays
 * gone.
 *
 * - Gmail takes the chip away 24 to 44ms after it was told, and is told only
 *   once its notice for the change before is up. Until then the label stood
 *   there though our row had lost it already.
 * - l, a label, Enter, and z 169ms later: the label went, and was back for 28ms.
 *   That is as long as Gmail draws the star in the head as it was before, once
 *   its server has answered (26 to 43ms, headStar.ts), and nothing here draws a
 *   chip in that head. So it is taken to be the same: the answer to the label
 *   comes after the z. (That is read from the times; the answer itself was not
 *   looked at.)
 *
 * It goes by what the core says of the email, as headChip.ts does for the chip
 * "Inbox": a label the user puts on again, with a key of ours or in Gmail's menu,
 * or that Gmail would not take off, is seen again at once. And only for GONE_MS:
 * after that the head says what Gmail has it say. A style sheet does it, and
 * Gmail's chips are not touched: whoever reads the labels there reads Gmail's.
 */
import type { Facts, ThreadId } from '../core/types';
import type { Env } from './env';
import { quoted } from './look';

const STYLE_ID = 'tidings-head-labels';
/** So long after a label came off Gmail may draw it there once more, ms. (As with a star: BLINK_MS in blink.ts.) */
export const GONE_MS = 5_000;

export class HeadLabels {
  private id: ThreadId | null = null;
  private had: readonly string[] = [];
  /** The labels that came off, and until when each is kept out of sight. */
  private off = new Map<string, number>();
  private wait: (() => void) | null = null;

  constructor(private env: Pick<Env, 'doc' | 'now' | 'after'>) {}

  /** `f`: the email that is being read, as our screen has it. Null: none is, or nothing is known of it. */
  look(f: Pick<Facts, 'id' | 'labels'> | null): void {
    if ((f?.id ?? null) !== this.id) {
      this.id = f?.id ?? null;
      this.had = f?.labels ?? [];
      this.off.clear();
    }
    if (f && f.labels !== this.had) {
      for (const label of this.had) if (!f.labels.includes(label)) this.off.set(label, this.env.now() + GONE_MS);
      for (const label of f.labels) this.off.delete(label);
      this.had = f.labels;
    }
    this.draw();
  }

  private draw(): void {
    const { doc, now, after } = this.env;
    for (const [label, until] of this.off) if (now() >= until) this.off.delete(label);
    this.wait?.();
    this.wait = this.off.size ? after(Math.min(...this.off.values()) - now(), () => this.draw()) : null;
    const st = doc.getElementById(STYLE_ID);
    if (!this.off.size) return st?.remove();
    const chips = [...this.off.keys()].map((label) => `.hN[data-name=${quoted(label)}]`).join(', ');
    const text = `div[role="main"] h2.hP + * .ahR:has(${chips}) { display: none !important; }`;
    if (st?.textContent === text) return;
    const css = st ?? doc.createElement('style');
    css.id = STYLE_ID;
    css.textContent = text;
    if (!st) (doc.head ?? doc.documentElement).append(css);
  }

  stop(): void {
    this.look(null);
  }
}

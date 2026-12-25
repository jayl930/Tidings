/**
 * Beside a view of Gmail's own (Sent, a label, a search) the keys are
 * Gmail's: when it comes on show, and whenever another one does, also where
 * they were with our panel until then. They come to the panel by the left
 * arrow (keyTable.ts), and go back by the right arrow and Escape, or when
 * the mouse goes down anywhere but in the panel.
 */
import type { Core } from '../core/core';
import { PANEL_ID } from '../engine/column';
import { cleanHash } from '../engine/dom';
import type { Env } from '../engine/env';
import { isOurs } from '../engine/press';

export class Beside {
  /** Where Gmail is, while that is a view of its own. */
  private at: string | null = null;
  private forget: () => void;

  /** `atHome`: Gmail shows its inbox or an email of it, and our list can stand there. */
  constructor(
    private env: Env,
    private core: Core,
    private atHome: () => boolean,
  ) {
    const { doc } = env;
    const down = (e: Event): void => {
      if (this.at !== null && !isOurs(e) && !(e.target as Element | null)?.closest?.(`#${PANEL_ID}`)) this.give();
    };
    doc.addEventListener('mousedown', down, true);
    this.forget = () => doc.removeEventListener('mousedown', down, true);
  }

  /** To be called whenever anything changed, before the screen is drawn. */
  look(): void {
    const at = this.atHome() ? null : cleanHash(this.env.hash());
    if (at === this.at) return;
    this.at = at;
    if (at !== null) this.give();
  }

  /** The keys are Gmail's. */
  private give(): void {
    if (this.core.view.zone === 'panel') this.core.zone('list');
  }

  stop(): void {
    this.forget();
  }
}

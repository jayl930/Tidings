/** Gmail's own list of one of its views (Sent, Drafts...) in our look, with a header of ours over it, for as long as it is on show beside the panel. */
import type { Stage as Mode } from '../engine/column';
import { panelOf } from '../engine/column';
import { Dress, listedView } from '../engine/dress';
import type { Env } from '../engine/env';
import { ViewHeader } from '../widgets/viewHeader';

export class ViewHead {
  private dress: Dress;
  private header: ViewHeader;

  constructor(private env: Env) {
    this.dress = new Dress(env.doc);
    this.header = new ViewHeader(this.dress.place);
  }

  /** `mode`: what is on show. */
  look(mode: Mode | null, dark: boolean): void {
    const view = mode === 'native' && panelOf(this.env.doc) ? listedView(this.env.doc, this.env.hash()) : null;
    if (view) this.header.render(view, dark);
    this.dress.wear(view !== null);
  }

  stop(): void {
    this.dress.wear(false);
  }
}

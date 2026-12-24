/**
 * What is on show: our own list, Gmail's column, or both side by side. One
 * computation from how things stand, written to the page as one word (see
 * lib/engine/column.ts), so the page changes in one step and never shows
 * something in between.
 *
 * - Gmail's column comes on show once Gmail's reader shows the very email
 *   being read. Until then our list stays.
 * - From one email to the next Gmail's column stays on show with the
 *   email that was up, as it does in Gmail itself, and with nothing but an
 *   email the user went to on the way. Whatever else Gmail's reader comes
 *   to show is not ours to show: our list stands in front of it.
 * - Closing shows our list at once: nothing waits for Gmail to get back
 *   to its own.
 * - Whatever Gmail shows that is not its inbox (another list, a search,
 *   the settings) is Gmail's own, as it is without us. So is everything
 *   while Gmail's page is not as the engine knows it, and an inbox with
 *   nothing in it.
 */
import type { Core } from '../core/core';
import { INBOX, type ThreadId } from '../core/types';
import { cardColor, installStage, mount, setStage, splitWidth, unmount, type Stage as Mode } from '../engine/column';
import { copyFrame, isSplit, type Frame } from '../engine/copy';

/** What the stage asks of the engine and the runner. */
export interface StageSource {
  /** Gmail's view of the first page of the inbox, once it was seen. */
  homeView(): HTMLElement | null;
  /** Gmail shows its inbox or an email of it. */
  atHome(): boolean;
  /** Gmail's page is not as the engine knows it. */
  readonly broken: boolean;
  /** The email Gmail's reader has on show at this very moment. None once Gmail was told to leave it. */
  showing(): ThreadId | null;
}

export class Stage {
  private frame: Frame | null = null;
  private split = false;
  /** The emails the user went to since one was opened: Gmail's column may show any of them while the last is coming up. */
  private trail = new Set<ThreadId>();

  /** `onFrame`: our list's frame is on the page (again): the rows go in its body. */
  constructor(
    private doc: Document,
    private core: Core,
    private gmail: StageSource,
    private onFrame: (frame: Frame) => void,
  ) {
    installStage(doc);
  }

  /** The word for how things stand now. Our list's frame is put on the page as soon as there is something to make it after. */
  private mode(): Mode {
    const g = this.gmail;
    const open = this.core.view.open;
    if (open === null) this.trail.clear();
    else this.trail.add(open);
    const places = mount(this.doc);
    const home = g.homeView();
    if (places && home) this.build(places.host, home);
    if (g.broken || !g.atHome()) return 'native';
    // Gmail is not there yet: nothing of ours can be either.
    if (!places || !home) return 'boot';
    // An inbox without a single conversation is Gmail's own empty list, with what Gmail says there.
    if (!this.frame || !this.core.rows(INBOX).length) return 'native';
    const up = g.showing();
    const reading = up !== null && this.trail.has(up);
    if (this.split) return reading ? 'read-split' : 'list-split';
    return reading ? 'read' : 'list';
  }

  private build(host: HTMLElement, home: HTMLElement): void {
    if (this.frame && this.split === isSplit(home)) {
      // Gmail built its row anew, and ours with it: the frame goes back in.
      if (this.frame.root.parentNode !== host) host.append(this.frame.root);
      return;
    }
    const frame = copyFrame(home);
    if (!frame) return;
    this.frame?.root.remove();
    this.frame = frame;
    this.split = isSplit(home);
    host.append(frame.root);
    const root = this.doc.documentElement;
    const color = cardColor(home);
    if (color) root.style.setProperty('--tidings-card', color);
    const width = splitWidth(home);
    if (width) root.style.setProperty('--tidings-split', width);
    this.onFrame(frame);
  }

  update(): Mode {
    const mode = this.mode();
    setStage(this.doc, mode);
    return mode;
  }

  /** Gmail as it is without us. */
  stop(): void {
    this.frame?.root.remove();
    this.frame = null;
    unmount(this.doc);
    this.doc.documentElement.style.removeProperty('--tidings-card');
    this.doc.documentElement.style.removeProperty('--tidings-split');
  }
}

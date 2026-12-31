/**
 * The foot of the panel: the views of Gmail's own that the user chose, as
 * icons on one line, with the three dots at its right end (more.ts). The one on
 * show has the look of the bundle on screen, and says its name.
 *
 * It says it whole or not at all: four icons with "Scheduled" have no room in a
 * narrow panel. What is left then is the icon in its mark. The style sheet
 * works that out by itself, with the panel's edge under the mouse too: it is
 * told how wide the foot has to be for that name (`--need`).
 */
import { GMAIL_VIEWS, type GmailView } from '../core/gmailViews';
import { el, icon } from './el';
import { VIEW_BOX, VIEW_ICONS } from './viewIcons';

/** An icon with no name, the space between two things on the line, the three dots, and an open view without its name. */
const [ICON, GAP, DOTS, MARK] = [30, 2, 28, 45];
/** How wide the names are in Google Sans (14px, 500), and a little more for another font. (e2e/v2-foot.mjs measures them.) */
const SPARE = 4;
const NAME_WIDTHS: Record<GmailView, number> = { starred: 48, snoozed: 56, imp: 66, sent: 30, scheduled: 69, drafts: 40, all: 47, spam: 37, trash: 35 };

/** So much room the line takes, px, with `many` views of which `on` says its name. */
export const needOf = (many: number, on: GmailView): number => (many - 1) * (ICON + GAP) + MARK + NAME_WIDTHS[on] + SPARE + GAP + DOTS;

export const FOOT_CSS = `
.foot { display: flex; align-items: center; gap: ${GAP}px; padding: 0 8px 8px 10px; container-type: inline-size; }
.view {
  display: flex; align-items: center; flex: none; height: 34px; padding: 0 6px;
  border: 0; border-radius: var(--r-m); background: none; color: var(--ink-2); cursor: pointer;
  font: 500 14px/20px var(--font);
}
.view svg { flex: none; }
.view:hover { background: var(--bg-hover); color: var(--ink); }
.view:focus-visible { outline: 2px solid var(--focus); outline-offset: 1px; }
/* (--room is far more than any of this needs, or less than nothing.) */
.view.on { --room: calc((100cqw - var(--need) * 1px + 0.5px) * 999); background: var(--bg-sel); color: var(--ink); padding: 0 clamp(6px, var(--room), 10px); }
.view .nm { overflow: hidden; white-space: nowrap; max-width: clamp(0px, var(--room), 140px); }
.view .nm span { margin-left: 7px; }
`;

export class Foot {
  private views = new Map<GmailView, HTMLButtonElement>();
  private said = '';

  /** `foot`: the line, with the three dots in it. */
  constructor(
    private foot: HTMLElement,
    private go: (view: GmailView) => void,
  ) {}

  /** `views`: those that stand there, first to last. `on`: the one Gmail has on show. */
  render(views: readonly GmailView[], on: GmailView | null): void {
    const said = `${views.join()} ${on}`;
    if (said === this.said) return;
    this.said = said;
    const wanted = views.map((id) => this.views.get(id) ?? this.make(id));
    for (const [id, button] of this.views) if (!views.includes(id)) button.remove();
    // (One that stands where it should is left alone: it may be under the mouse.)
    wanted.forEach((button, i) => this.foot.children[i] !== button && this.foot.insertBefore(button, this.foot.children[i] ?? null));
    views.forEach((id, i) => this.mark(wanted[i]!, id, id === on, views.length));
  }

  private make(id: GmailView): HTMLButtonElement {
    const doc = this.foot.ownerDocument;
    const { name } = GMAIL_VIEWS.find((v) => v.id === id)!;
    const button = el(doc, 'button', 'view', icon(doc, '', VIEW_BOX, 18, VIEW_ICONS[id]));
    button.title = name;
    button.setAttribute('aria-label', name);
    button.addEventListener('click', () => this.go(id));
    this.views.set(id, button);
    return button;
  }

  private mark(button: HTMLButtonElement, id: GmailView, on: boolean, many: number): void {
    const doc = this.foot.ownerDocument;
    button.classList.toggle('on', on);
    button.style.setProperty('--need', String(needOf(many, id)));
    if (on) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
    const name = button.querySelector('.nm');
    if (on && !name) button.append(el(doc, 'span', 'nm', el(doc, 'span', '', button.title)));
    else if (!on) name?.remove();
  }
}

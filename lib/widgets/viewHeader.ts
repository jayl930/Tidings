/** The header above the list of one of Gmail's own views: its icon and its name, where the header of a bundle has its dot and its name. */
import { GMAIL_VIEWS, type GmailView } from '../core/gmailViews';
import { el, icon, rootOf, setTheme } from './el';
import { HEAD_CSS } from './header';
import { TOKENS } from './tokens';
import { VIEW_BOX, VIEW_ICONS } from './viewIcons';

const CSS = `${TOKENS}
${HEAD_CSS}
.bh-view { color: var(--ink-2); flex: none; }
.bh-view + h1 { margin-left: 1px; }`;

export class ViewHeader {
  private root: ShadowRoot;
  private of: GmailView | null = null;

  constructor(private host: HTMLElement) {
    this.root = rootOf(host, CSS);
  }

  render(view: GmailView, dark: boolean): void {
    setTheme(this.host, dark);
    if (view === this.of) return;
    this.of = view;
    const doc = this.host.ownerDocument;
    const { name } = GMAIL_VIEWS.find((v) => v.id === view)!;
    const section = el(doc, 'section', 'bh', icon(doc, 'bh-view', VIEW_BOX, 20, VIEW_ICONS[view]), el(doc, 'h1', '', name));
    section.setAttribute('aria-label', name);
    this.root.querySelector('section')?.remove();
    this.root.append(section);
  }
}

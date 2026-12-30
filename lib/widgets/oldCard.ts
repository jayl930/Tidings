/**
 * The card at the foot of the panel that offers to archive the old mail of the
 * inbox, once, and then shows how far that is (lib/app/oldMail.ts does it).
 * The number is Gmail's own, which it does not always say.
 */
import { el } from './el';

/** How old the mail is, by the words of a search, and as it is said. */
export const AGES = { '30d': '30 days', '90d': '3 months', '1y': '1 year' } as const;
export type Age = keyof typeof AGES;

export type OldState =
  /** `of`: so many there are. Null: many. Undefined: they are being counted. `rules`: the label rules go first (null: they cannot). `failed`: they were tried, and it came to nothing. */
  | { is: 'offer'; age: Age; of: number | null | undefined; rules: boolean | null; failed: boolean }
  /** The label rules are being applied. */
  | { is: 'rules' }
  /** `back`: into the inbox again. `rests`: an email is open, and it goes on after that. */
  | { is: 'moving'; back: boolean; n: number; of: number | null; rests: boolean }
  /** `n`: so many were archived (`back`: put back). `left`: it ended before all were. */
  | { is: 'done'; back: boolean; n: number; left: boolean; rules: boolean };

/** What the user asks of it. */
export interface OldAsks {
  age(age: Age): void;
  rules(on: boolean): void;
  start(): void;
  stop(): void;
  undo(): void;
  /** Not now, or it has said all: it goes. */
  close(): void;
}

export const OLD_CSS = `
.old { display: flex; flex-direction: column; align-items: stretch; gap: 8px; margin: 0 10px 6px; padding: 12px; border-radius: var(--r-m); background: var(--bg); box-shadow: 0 0 0 1px var(--line); color: var(--ink-2); font-size: 12px; line-height: 1.4; }
.old b { color: var(--ink); font-weight: 600; font-size: 13px; }
.old select { align-self: flex-start; height: 28px; padding: 0 6px; border: 1px solid var(--ink-3); border-radius: 6px; background: var(--bg); color: var(--ink); font: 500 12px/1 var(--font); }
.old label { display: flex; align-items: flex-start; gap: 8px; color: var(--ink); cursor: pointer; }
.old input { width: 15px; height: 15px; margin: 1px 0 0; flex: none; accent-color: var(--accent); }
.old .row { display: flex; gap: 4px; }
.old button { border: 0; border-radius: 16px; padding: 7px 12px; background: none; color: var(--accent); font: 500 12px/1.2 var(--font); cursor: pointer; }
.old button:hover { background: var(--bg-hover); }
.old .go, .old .go:hover { background: var(--accent); color: var(--accent-ink); padding: 7px 16px; }
.old button:focus-visible, .old select:focus-visible, .old input:focus-visible { outline: 2px solid var(--focus); outline-offset: 1px; }
.old .far { height: 4px; border-radius: 2px; background: var(--line); overflow: hidden; }
.old .far i { display: block; height: 100%; background: var(--accent); }
.rail .old { display: none; }
`;

const number = (n: number): string => n.toLocaleString('en-US');
const emails = (n: number): string => (n === 1 ? '1 email' : `${number(n)} emails`);

export class OldCard {
  private card: HTMLElement;
  private said = '';

  /** `foot`: the card stands before it. */
  constructor(
    private foot: HTMLElement,
    private asks: OldAsks,
  ) {
    this.card = el(foot.ownerDocument, 'div', 'old');
    this.card.setAttribute('role', 'status');
  }

  render(state: OldState | null): void {
    if (!state) return void (this.card.remove(), (this.said = ''));
    const say = JSON.stringify(state);
    if (say !== this.said) this.card.replaceChildren(...this.parts(state));
    this.said = say;
    if (!this.card.isConnected) this.foot.before(this.card);
  }

  private parts(s: OldState): HTMLElement[] {
    const { asks } = this;
    switch (s.is) {
      case 'offer': {
        const count = s.of === undefined ? 'Counting…' : s.of === null ? 'There are many.' : `About ${emails(s.of)}.`;
        const rules = s.rules === null ? [] : [this.tick('Apply my label rules first', s.rules)];
        const failed = s.failed ? [this.words("Not all of your label rules could be applied. Nothing was archived yet.")] : [];
        return [this.title('Archive old mail?'), ...failed, this.words('Emails in your inbox older than'), this.choice(s.age), this.words(`${count} They stay in All Mail and in search. Starred ones stay here.`), ...rules, this.row(this.button('Archive', () => asks.start(), 'go'), this.button('Not now', () => asks.close()))];
      }
      case 'rules':
        return [this.title('Applying your label rules'), this.words("Gmail's filter settings are open for this. Please leave them open.")];
      case 'moving': {
        const far = s.of === null ? `${number(s.n)} so far.` : `${number(s.n)} of about ${number(s.of)}.`;
        const bar = s.of === null ? [] : [this.bar(s.n / Math.max(1, s.of))];
        return [this.title(s.back ? 'Putting old mail back' : 'Archiving old mail'), ...bar, this.words(`${far} ${s.rests ? 'Goes on when no email is open.' : 'You can keep working.'}`), this.row(this.button('Stop', () => asks.stop()))];
      }
      case 'done': {
        const did = `${emails(s.n)} ${s.back ? 'back in the inbox' : 'archived'}`;
        const left = s.left ? [this.words(s.back ? 'The others are in All Mail.' : 'The others are still in your inbox.')] : [];
        const where = s.back ? [] : [this.words(s.rules ? 'Your label rules were applied first. Find the emails under their labels, in All Mail or by search.' : 'Find them in All Mail or by search.')];
        const undo = s.back || !s.n ? [] : [this.button('Undo', () => asks.undo())];
        return [this.title(did), ...left, ...where, this.row(...undo, this.button('Close', () => asks.close()))];
      }
    }
  }

  private title(words: string): HTMLElement {
    return el(this.foot.ownerDocument, 'b', '', words);
  }

  private words(words: string): HTMLElement {
    return el(this.foot.ownerDocument, 'span', '', words);
  }

  private row(...buttons: HTMLElement[]): HTMLElement {
    return el(this.foot.ownerDocument, 'div', 'row', ...buttons);
  }

  private button(words: string, does: () => void, cls = ''): HTMLElement {
    const b = el(this.foot.ownerDocument, 'button', cls, words);
    b.type = 'button';
    b.addEventListener('click', does);
    return b;
  }

  private bar(part: number): HTMLElement {
    const i = el(this.foot.ownerDocument, 'i');
    i.style.width = `${Math.min(100, Math.round(part * 100))}%`;
    return el(this.foot.ownerDocument, 'div', 'far', i);
  }

  private choice(age: Age): HTMLElement {
    const doc = this.foot.ownerDocument;
    const box = el(doc, 'select');
    box.setAttribute('aria-label', 'Older than');
    for (const [value, words] of Object.entries(AGES)) {
      const o = el(doc, 'option', '', words);
      o.value = value;
      o.selected = value === age;
      box.append(o);
    }
    // (The keys are the list's again once it is chosen.)
    box.addEventListener('change', () => (box.blur(), this.asks.age(box.value as Age)));
    return box;
  }

  private tick(words: string, on: boolean): HTMLElement {
    const doc = this.foot.ownerDocument;
    const box = el(doc, 'input');
    box.type = 'checkbox';
    box.checked = on;
    box.addEventListener('change', () => (box.blur(), this.asks.rules(box.checked)));
    return el(doc, 'label', '', box, el(doc, 'span', '', words));
  }
}

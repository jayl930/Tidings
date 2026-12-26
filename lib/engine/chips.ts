/**
 * The chips on a row of ours: its labels, and Gmail's grey "Inbox".
 *
 * Our rows are copies of Gmail's, and Gmail draws a row anew only some time
 * after its labels changed: 0.1s later in the list, with an email open once
 * that is closed, and never for a change made by id. The core knows it with
 * the key. So the chips of a copy are made to say what the core says, in
 * Gmail's own markup: when Gmail's row comes, nothing on ours changes.
 *
 * What is known of Gmail's chips (live 2026-12-23): each stands in a box of
 * its own, div.ar.as > div.at[title] > div.au > div.av. The title is the
 * label's whole path, the text its last part, and the colours are written on
 * the elements. The boxes stand in one div.yi before the subject (.y6); a
 * row without a chip has no div.yi. In a search each row whose mail is in
 * the inbox has the chip "Inbox" before its labels, in the page's language.
 * The labels stand in the order of their paths (as the structure in use has
 * them, lib/gmail-dom/rowChips.ts).
 *
 * How the chip of a label looks is learned from every row that is read
 * (dom.ts): a label's colours are the same wherever it is. One that was on
 * no row yet gets the look Gmail gives a label without a colour, until
 * Gmail's own row says better.
 */
import type { Facts } from '../core/types';
import { bare } from './bare';

/** How a chip looks: its box, as Gmail drew it last on any row, or as it was made here while it was on none. */
interface Look {
  box: HTMLElement;
  /** The colours it was drawn with. */
  style: string | null;
  /** It is a label's, not one of Gmail's folders'. */
  label: boolean;
}

const looks = new WeakMap<Document, Map<string, Look>>();

/** The colours Gmail gives a label that has none of its own. */
const PLAIN = { back: '#ddd', text: '#666' };

const chipsOf = (row: Element): Element[] => [...row.querySelectorAll('.ar.as > .at[title]')];
const nameOf = (chip: Element): string => (chip.getAttribute('title') ?? '').trim();
const boxOf = (chip: Element): Element => chip.parentElement!;

const knownOn = (doc: Document): Map<string, Look> => {
  let known = looks.get(doc);
  if (!known) looks.set(doc, (known = new Map()));
  return known;
};

/** A chip on one of Gmail's rows: this is how that of `name` looks. `label`: it is a label's. */
export function learnChip(chip: Element, name: string, label: boolean): void {
  const box = chip.closest<HTMLElement>('.ar.as');
  if (!box) return;
  const known = knownOn(chip.ownerDocument);
  const style = chip.getAttribute('style');
  const was = known.get(name);
  if (!was || was.style !== style || was.label !== label) known.set(name, { box: bare(box), style, label });
}

/** A chip in its box as Gmail draws one, in the colour of its label, or plain. */
function make(doc: Document, name: string, back: string): HTMLElement {
  const el = (cls: string, attributes: Record<string, string>, ...inside: (Element | string)[]): HTMLElement => {
    const made = doc.createElement('div');
    made.className = cls;
    for (const [key, value] of Object.entries(attributes)) made.setAttribute(key, value);
    made.append(...inside);
    return made;
  };
  const text = el('av', { style: `color: ${PLAIN.text};` }, name.split('/').pop()!);
  return el('ar as', {}, el('at', { title: name, style: `background-color: ${back}; border-color: ${back};` }, el('au', { style: `border-color: ${back};` }, text)));
}

/** A chip in its box, for a row of ours. `label`: it is a label's, of this colour where that is known. */
function chipFor(doc: Document, name: string, label: boolean, colour?: string): HTMLElement {
  const known = knownOn(doc);
  let look = known.get(name);
  if (!look) known.set(name, (look = { box: make(doc, name, colour || PLAIN.back), style: null, label }));
  return look.box.cloneNode(true) as HTMLElement;
}

/**
 * The chips on a copy are those of the labels the mail has, and with
 * `inbox` Gmail's "Inbox" before them. A row that was read while its mail was
 * in Trash (a look by its id) says so: that goes once the mail is back. What
 * is right already is left alone, and so is a chip that is none of these.
 * `inboxName`, `isTrash`: what the page calls the inbox and Trash, asked for
 * only where it matters.
 */
export function fitChips(copy: HTMLElement, f: Facts, inbox: boolean, inboxName: () => string, isTrash: (name: string) => boolean): void {
  const subject = copy.querySelector('.y6');
  if (!subject) return;
  const doc = copy.ownerDocument;
  const known = knownOn(doc);
  const isLabel = (name: string): boolean => f.labels.includes(name) || !!known.get(name)?.label;
  const isInbox = (name: string): boolean => name === 'Inbox' || name === inboxName();
  for (const chip of chipsOf(copy)) {
    const name = nameOf(chip);
    if (isLabel(name) ? f.labels.includes(name) : isInbox(name) ? inbox : f.trash !== false || !isTrash(name)) continue;
    const line = boxOf(chip).parentElement!;
    boxOf(chip).remove();
    // With the last one gone the row is as Gmail draws one without labels.
    if (line.classList.contains('yi') && !line.childElementCount) line.remove();
  }
  const put = (box: HTMLElement, before: Element | null | undefined): void => {
    if (before) return void before.before(box);
    let line = copy.querySelector('.yi');
    if (!line) {
      line = doc.createElement('div');
      line.className = 'yi';
      subject.before(line);
    }
    line.append(box);
  };
  for (const label of f.labels) {
    const there = chipsOf(copy);
    if (there.some((c) => nameOf(c) === label)) continue;
    const next = there.find((c) => isLabel(nameOf(c)) && nameOf(c).localeCompare(label) > 0);
    put(chipFor(doc, label, true, f.labelColors[label]), next && boxOf(next));
  }
  if (inbox && !chipsOf(copy).some((c) => !isLabel(nameOf(c)) && isInbox(nameOf(c)))) put(chipFor(doc, inboxName(), false), copy.querySelector('.yi')?.firstElementChild);
}

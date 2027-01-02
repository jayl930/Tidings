/**
 * A label is put on or taken off, through Gmail's own label menu, out of
 * sight (menu.ts): on rows of the list on show (`labelRows`, one or
 * several) or on the email Gmail's reader has up (`labelReader`).
 *
 * What it goes by, looked up on real Gmail:
 * - The menu over the list is for the ticked rows: exactly the rows of the
 *   change are ticked first, as for any change to several (ticks.ts). Gmail
 *   draws its list anew 0.9s after a label, and a tick can go with that
 *   (Q262): where the ticks are not as they were, the menu that is up is not
 *   for these rows, and is opened afresh.
 * - Our press is on the whole item of a label. With one conversation that
 *   does it, and the menu closes. With several the menu waits for its Apply.
 *   That one is known by coming on show with our press, and by having no
 *   number. (The user's press is on the name or on the box: hands.ts.)
 * - Opened right after a change the menu may still say what was before it
 *   (Q54). A press turns a label over, so nothing is pressed that says what
 *   is wanted already: the menu is opened again a few times, and if it goes
 *   on saying so, the conversation is not as we knew it. That is answered as
 *   "could not", and the core looks at the mail again.
 * - A label the menu does not show is looked for with its filter box.
 * - Gmail ignores a press that would take a conversation out of the category
 *   it is in: that cannot be asked of it.
 *
 * The item that is pressed is the one whose title is the whole path of the
 * label, and nothing else in the menu is. Gmail is told in the very look
 * that found the rows (or the email) and the menu right.
 */
import { CATEGORIES } from '../../core/ops';
import { emailIn, filterBox, itemCheck, labelItem, listLabels, readerLabels, readRows, systemNames, unnumbered } from '../dom';
import { CLOSE_MS } from '../menu';
import { pick, write } from '../press';
import { refused, type Act, type Tools, type Way } from './way';

/** How long Gmail gets for one label, from the first tick to the press that makes the change, before it is given up. */
export const LABEL_MS = 4_000;
/** How long its filter box gets to bring a label up. */
export const FIND_MS = 800;
/** A menu that says a label is as wanted already is opened again this often, this long after it was closed. */
export const STALE_TIMES = 6;
export const STALE_MS = 150;
/** A label may take two presses to be as wanted, where only some of the conversations have it. */
const PRESSES = 3;

/** How far a change is. */
interface Step {
  /** When the label was looked for with the filter box, in the menu that is up. */
  sought: number | null;
  /** How often its item was pressed in that menu, and what had no number before. */
  presses: number;
  others: ReadonlySet<Element>;
  /** How often the menu said the label was as wanted already, and when it may be opened again. */
  stale: number;
  next: number;
}
const steps = new WeakMap<Act, Step>();

/** The change cannot be made: the menu goes, with nothing done in it. */
function giveUp(job: Act, { loop, menu }: Tools): void {
  menu.close();
  loop.over(refused(job));
}

/** The change is taken one step further with the menu `button` opens, which is for exactly the mail it is asked for. */
function work(job: Act, button: HTMLElement, tools: Tools): void {
  if (job.op.type !== 'label' || (!job.op.on && CATEGORIES.has(job.op.label))) return giveUp(job, tools);
  const { loop, menu, answers } = tools;
  const { label, on } = job.op;
  const now = loop.env.now();
  const fresh = { sought: null, presses: 0, others: new Set<Element>() };
  const s = steps.get(job) ?? { ...fresh, stale: 0, next: 0 };
  steps.set(job, s);
  const told = (): void => {
    answers.tell(job.cmd, job.op, job.ids, false);
    menu.close(CLOSE_MS);
  };
  // It closed after the press: Gmail took that for the whole of it.
  if (s.presses && !menu.up()) return told();
  if (loop.late()) return giveUp(job, tools);
  if (now < s.next) return menu.soon(s.next - now);
  const up = menu.open(button, job.ids);
  if (!up) return;
  const item = labelItem(up, label);
  if (!item) {
    const box = filterBox(up);
    if (s.sought === null && box) {
      s.sought = now;
      write(box, label);
    }
    const left = (s.sought ?? 0) + FIND_MS - now;
    return left > 0 ? menu.soon(left) : giveUp(job, tools);
  }
  if (itemCheck(item) !== (on ? 'on' : 'off')) {
    if (s.presses >= PRESSES) return giveUp(job, tools);
    if (!s.presses++) s.others = new Set(unnumbered(up));
    pick(item);
    // One conversation: that was it, unless the menu asks for its Apply all the same.
    if (job.ids.length < 2 && !applyOf(up, s)) return told();
    return menu.soon(0);
  }
  if (s.presses) {
    const apply = applyOf(up, s);
    if (!apply) return menu.soon();
    pick(apply);
    return told();
  }
  if (++s.stale > STALE_TIMES) return giveUp(job, tools);
  Object.assign(s, fresh, { next: now + STALE_MS });
  menu.again();
  menu.soon(STALE_MS);
}

/** Its Apply, now that a label was pressed: the one thing without a number that was not there before. */
function applyOf(menu: HTMLElement, s: Step): HTMLElement | null {
  const found = unnumbered(menu).filter((e) => !s.others.has(e));
  return found.length === 1 ? found[0]! : null;
}

/** On rows of the list on show: exactly these are ticked, one or several, and the list's menu is for them. */
export const labelRows: Way = (job, view, _change, tools) => {
  const { loop, ticks, menu } = tools;
  if (menu.taken()) return loop.late() ? giveUp(job, tools) : undefined;
  const wanted = new Set(job.ids);
  const rows = readRows(view, systemNames(loop.env.doc)).filter((r) => wanted.has(r.id));
  if (rows.length !== wanted.size) return giveUp(job, tools);
  if (!job.ticking) {
    job.ticking = true;
    loop.limit(LABEL_MS);
  }
  // Ticked otherwise than when the menu opened: what it says and does is not for these rows. And the button is
  // pressed only a moment after they were ticked: Gmail has its toolbar to see to first.
  if (!ticks.stand(view, rows)) {
    menu.again();
    steps.delete(job);
    ticks.exactly(view, rows);
    return loop.late() ? giveUp(job, tools) : menu.soon();
  }
  const button = listLabels(view);
  if (button) return work(job, button, tools);
  if (loop.late()) giveUp(job, tools);
};

/** On the email Gmail's reader has up: it goes by that email, whatever the address says. */
export const labelReader: Way = (job, view, _change, tools) => {
  const { loop, menu } = tools;
  if (menu.taken()) return loop.late() ? giveUp(job, tools) : undefined;
  if (job.ids.length !== 1 || emailIn(view) !== job.ids[0]) return giveUp(job, tools);
  if (!steps.has(job)) loop.limit(LABEL_MS);
  const button = readerLabels(loop.env.doc);
  if (button) return work(job, button, tools);
  steps.set(job, steps.get(job) ?? { sought: null, presses: 0, others: new Set(), stale: 0, next: 0 });
  if (loop.late()) giveUp(job, tools);
};

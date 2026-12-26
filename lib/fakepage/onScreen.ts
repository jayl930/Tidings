/**
 * What a user does on the page itself, for random use of the whole stack
 * (random.test.ts): with the mouse on a row of our list, and with keys that
 * are about no mail. Everything else a run does, it asks of the core
 * (lib/sim/randomRun.ts). Of a hundred of these:
 * - 50: one to three clicks on rows, one soon after the other: the star
 *   (40%), the buttons Archive, Delete and Mark as read or unread (45%), the
 *   box that ticks a row (15%). Also beside an email that is up.
 * - 20: Gmail's own g and a letter: i, s, t, d or a.
 * - 15: the menu at the foot of the panel, or with ? the sheet of keys; an
 *   entry of the menu by the keys or with the mouse, or Escape.
 * - 15: l, and the name of a label that there is none of.
 *
 * Not here: Gmail's own Refresh, which our list stands in front of, and the
 * button that switches bundles off, which is the app's and not in the run
 * (lib/app/onOff.test.ts).
 */
import type { Op, ThreadId } from '../core/types';
import { INBOX } from '../core/types';
import { HOST_ID, PANEL, PANEL_ID, stageOf } from '../engine/column';
import { rowButton, starOf } from '../engine/dom';
import { ROW } from '../screen/list';
import { PICKER_ID } from '../screen/picker';
import type { TestPage } from './testPage';
import type { PageWorld } from './world';

/** The user clicks something on a row that makes this change to its conversation: `clicks` does it. */
export type Change = (op: Op, id: ThreadId, clicks: () => void) => void;

/** One key, down and up, with the numbers the browser gives it, and by the clock of the test. A letter that nobody took is typed where the focus is. */
export function press(w: PageWorld, key: string): void {
  const { doc } = w.gmail;
  const win = doc.defaultView!;
  const letter = key.length === 1;
  const focused = (): Element => doc.activeElement?.shadowRoot?.activeElement ?? doc.activeElement ?? doc.body;
  const send = (type: string): boolean => {
    const keyCode = !letter ? 0 : (type === 'keypress' ? key : key.toUpperCase()).charCodeAt(0);
    const e = new win.KeyboardEvent(type, { key, code: key, keyCode, bubbles: true, cancelable: true, composed: true });
    Object.defineProperty(e, 'timeStamp', { value: w.sched.now });
    return focused().dispatchEvent(e as unknown as Event);
  };
  const at = focused();
  if (send('keydown') && letter && send('keypress') && at.tagName === 'INPUT') {
    const input = at as HTMLInputElement;
    const [from, to] = [input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length];
    input.value = input.value.slice(0, from) + key + input.value.slice(to);
    input.dispatchEvent(new win.Event('input', { bubbles: true, composed: true }) as unknown as Event);
  }
  send('keyup');
}

/** The right button goes down and up on the row, and the browser asks whose menu comes. */
export function rightPress(page: TestPage, row: HTMLElement, x: number, y: number): void {
  const view = page.doc.defaultView as unknown as { MouseEvent: typeof MouseEvent };
  page.byUser(() => {
    let own = true;
    for (const type of ['mousedown', 'mouseup', 'contextmenu']) if (row.isConnected) own = row.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, button: 2, clientX: x, clientY: y }));
    if (own) throw new Error("the browser's own menu comes for a row of ours");
  });
}

export function onScreen(w: PageWorld, dice: () => number, pass: (ms: number) => void, change: Change): string | undefined {
  const { doc } = w.gmail;
  const some = <T>(xs: readonly T[]): T => xs[Math.floor(dice() * xs.length)]!;
  const click = (at: Element): void => void at.dispatchEvent(new doc.defaultView!.MouseEvent('click', { bubbles: true, cancelable: true }) as unknown as Event);
  const listed = (): boolean => ['list', 'list-split', 'read-split'].includes(stageOf(doc) ?? '');
  const { core } = w;
  const roll = dice();

  if (roll < 0.5) {
    if (!listed()) return undefined;
    // Rows that are still coming in, or back, cannot be clicked yet: it is one that stood there for a while.
    const { key } = core.view;
    const stood = new Set(core.rows());
    const stop = core.watch(() => {
      const there = new Set(core.view.key === key ? core.rows() : []);
      for (const id of stood) if (!there.has(id)) stood.delete(id);
    });
    pass(1000);
    const did: string[] = [];
    for (let n = 1 + Math.floor(dice() * 3); n > 0 && listed(); n--) {
      const id = some([...core.rows().filter((x) => stood.has(x)), null]);
      const row = id === null ? null : doc.querySelector<HTMLElement>(`#${HOST_ID} [${ROW}="${id}"]`);
      if (id === null || !row) continue;
      const f = core.facts(id)!;
      const what = dice();
      const act = what < 0.45 ? (['archive', 'trash', f.unread ? 'read' : 'unread'] as const)[Math.floor(what / 0.15)]! : null;
      const at = act ? rowButton(row, act) : what < 0.85 ? starOf(row) : row.querySelector('td.oZ-x3');
      // (Mail that a search found has a row without buttons.)
      if (!at) continue;
      const op: Op | null = act === 'read' || act === 'unread' ? { type: 'read', on: f.unread } : act ? { type: act } : what < 0.85 ? { type: 'star', on: !f.starred } : null;
      did.push(`${op ? JSON.stringify(op) : 'the tick'} on ${id}`);
      if (op) change(op, id, () => click(at));
      else click(at);
      pass(some([0, 0, 60, 400]));
    }
    stop();
    return `the mouse on rows: ${did.join(', ') || 'none'}`;
  }

  if (roll < 0.7) {
    const to = some(['i', 's', 't', 'd', 'a']);
    const ours = ['list', 'list-split', 'read', 'read-split'].includes(stageOf(doc) ?? '');
    press(w, 'g');
    press(w, to);
    if (to === 'i' && ours && core.view.key !== INBOX) throw new Error('g i does not bring the whole inbox on screen');
    return `g ${to}${w.gmail.keys ? '' : " (Gmail's keys are turned off)"}`;
  }

  if (roll < 0.85) {
    // (Folded to its rail the panel has no room for either.)
    const root = doc.documentElement.getAttribute(PANEL) === 'wide' ? doc.getElementById(PANEL_ID)?.shadowRoot : null;
    const dots = root?.querySelector('.dots');
    if (!root || !dots) return undefined;
    const up = (): Element | null => root.querySelector('.menu, .sheet');
    const did: string[] = [];
    const key = (name: string): void => (did.push(name), press(w, name));
    if (dice() < 0.3) {
      core.zone('panel');
      key('?');
      // (While Gmail is on its way ? is Gmail's: its own help comes. It covers the page, so nothing is clicked before the user has closed it.)
      if (w.gmail.windows.up) {
        pass(some([300, 2000]));
        key('Escape');
        if (w.gmail.windows.up) throw new Error("Escape does not close Gmail's help");
        return did.join(' ');
      }
    } else {
      did.push('the menu');
      click(dots);
    }
    pass(some([0, 300, 2000]));
    const entries = up()?.querySelectorAll('.mi') ?? [];
    const how = dice();
    if (entries.length && how < 0.35) {
      for (let n = Math.floor(dice() * entries.length); n >= 0; n--) key('ArrowDown');
      key('Enter');
    } else if (entries.length && how < 0.7) {
      const entry = some([...entries]);
      did.push(entry.textContent ?? '');
      click(entry);
    }
    if (up()) {
      pass(some([0, 300, 2000]));
      if (up()) key('Escape');
    }
    if (up()) throw new Error('Escape does not close what is open at the foot of the panel');
    return did.join(' ');
  }

  press(w, 'l');
  const did = ['l'];
  // (It is not there where nothing of ours is on show, and goes when its conversations do.)
  for (const key of ['q', 'x', 'Enter', 'Escape']) {
    if (!doc.getElementById(PICKER_ID)) break;
    did.push(key);
    press(w, key);
    pass(some([0, 0, 20, 400]));
  }
  if (doc.getElementById(PICKER_ID)) throw new Error('Escape does not close the label picker');
  return `${did.join(' ')}, and there is no such label`;
}

/**
 * The label picker's door and its keys, on a page with our list's keys
 * behind it and Gmail behind those: what each key does, and that neither
 * of the two hears of any while it is open.
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { Core } from '../core/core';
import { DEFAULT_PANEL } from '../core/panel';
import { INBOX, labelView, NO_LABEL, type Op } from '../core/types';
import { mail } from '../sim/world';
import { escape } from '../engine/press';
import { LABEL } from '../widgets/picker';
import { installKeys } from './keys';
import { Picker, PICKER_ID, type Area } from './picker';
import type { LabelInfo, LabelSource } from './picking';

/** Gmail's list of labels, read when the test says so. */
class Labels implements LabelSource {
  onLabels: (() => void) | null = null;
  asked = 0;
  private known: LabelInfo[] | null = null;
  labels(): LabelInfo[] | null {
    return this.known;
  }
  checks(): null {
    return null;
  }
  readLabels(ids: readonly string[]): void {
    this.asked++;
    this.ids = ids;
  }
  ids: readonly string[] = [];
  /** Gmail's notices are kept out of sight. */
  quieted = false;
  quiet(on: boolean): void {
    this.quieted = on;
  }
  come(...names: string[]): void {
    this.known = names.map((label) => ({ label, color: '' }));
    this.onLabels?.();
  }
}

/**
 * A page with four conversations in our list: t1 and t2 have A, t1 has B
 * too, t4 has Projects/Atlas. The key l opens the picker, as the screen's
 * keys will have it.
 */
function page(o: { key?: string; area?: Area | null; beside?: boolean } = {}) {
  const win = new Window({ width: 1200, height: 800 });
  const doc = win.document as unknown as Document;
  const core = new Core(() => DEFAULT_PANEL);
  core.observed(INBOX, core.mail.tick(), [mail('t1', ['A', 'B']), mail('t2', ['A']), mail('t3'), mail('t4', ['Projects/Atlas'])], true);
  if (o.key) core.show(o.key);
  const labels = new Labels();
  const screen = { area: o.area === undefined ? { left: 300, top: 200, width: 800 } : o.area, dark: false, beside: !!o.beside };
  const picker = new Picker(doc, core, labels, { area: () => screen.area, dark: () => screen.dark, beside: () => screen.beside, reveal: () => {} });
  /** The l going down that opened the picker, and its going up: both are taken, as the screen's keys take theirs. */
  const l: string[] = [];
  const onL = (e: Event): void => {
    const key = e as KeyboardEvent;
    if (key.key !== 'l' || (key.type === 'keydown' ? key.repeat || !picker.open() : !l.length)) return;
    l.push(key.type);
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  for (const type of ['keydown', 'keyup']) doc.defaultView!.addEventListener(type, onL, true);
  const no = (): void => {};
  const more = { sheet: no, close: no, step: no, to: no, choose: no };
  const never = (): boolean => false;
  const theirs = { here: never, empty: never, move: never, open: never, close: no, remove: no, row: never, forGood: never };
  installKeys(doc, () => 'list', { core, beside: () => false, fold: no, unfold: no, refresh: no, pin: no, label: () => false, unopened: no, toolbar: () => false, gmails: () => false, tick: no, unseen: () => false, reading: { step: (by) => core.move(by), page: () => false, pageStill: () => {}, arrow: () => false, changed: no }, later: no, inbox: no, allMail: no, home: no, theirs, more });
  /** What Gmail got to hear. */
  const heard: string[] = [];
  for (const type of ['keydown', 'keypress', 'keyup']) doc.addEventListener(type, (e) => heard.push(`${type} ${(e as KeyboardEvent).key}`));

  const root = (): ShadowRoot => doc.getElementById(PICKER_ID)!.shadowRoot!;
  const input = (): HTMLInputElement => root().querySelector('input')!;
  const fire = (type: string, key: string, more: Record<string, unknown> = {}): Event => {
    const { on = picker.isOpen ? input() : doc.body, ...rest } = more as { on?: Element };
    const code = key.length === 1 ? 'Key' + key.toUpperCase() : key;
    const e = new win.KeyboardEvent(type, { key, code, bubbles: true, cancelable: true, composed: true, ...rest }) as unknown as Event;
    // (The page's own events know nothing of a syllable being put together.)
    Object.defineProperty(e, 'isComposing', { value: !!(rest as { isComposing?: boolean }).isComposing });
    on.dispatchEvent(e);
    return e;
  };
  /** A key pressed and let go. What was typed into the box is the browser's to write there. */
  const press = (key: string, more: Record<string, unknown> = {}): Event => {
    const e = fire('keydown', key, more);
    fire('keyup', key, more);
    return e;
  };
  /** The box says this now, as the browser tells it after typing. */
  const type = (text: string): void => {
    input().value = text;
    input().dispatchEvent(new win.Event('input', { bubbles: true, composed: true }) as unknown as Event);
  };
  const rows = (): HTMLElement[] => [...root().querySelectorAll<HTMLElement>(`[${LABEL}]`)];
  const said = (op: Op): string => (op.type === 'label' ? `${op.on ? '+' : '-'}${op.label}` : op.type);
  return {
    win,
    doc,
    core,
    labels,
    screen,
    picker,
    heard,
    l,
    root,
    input,
    fire,
    press,
    type,
    /** The labels listed, the one the keys are on in brackets. */
    listed: () => rows().map((r) => (r.getAttribute('aria-selected') === 'true' ? `[${r.getAttribute(LABEL)}]` : r.getAttribute(LABEL))).join(' '),
    click: (el: Element) => el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, composed: true }) as unknown as Event),
    rowOf: (label: string) => rows().find((r) => r.getAttribute(LABEL) === label)!,
    /** What the core was asked to do. */
    told: () => core.commands.open().map((c) => `${said(c.op)} ${c.ids.join(',')}`),
  };
}
const opened = (o: Parameters<typeof page>[0] = {}) => {
  const p = page(o);
  p.press('l');
  return p;
};

describe('opening and closing', () => {
  it('opens over the list with the browser’s focus in its box, and asks for the labels', () => {
    const p = page();
    expect([p.picker.isOpen, p.doc.getElementById(PICKER_ID)]).toEqual([false, null]);
    p.press('l');
    expect(p.picker.isOpen).toBe(true);
    expect(p.doc.activeElement!.id).toBe(PICKER_ID);
    expect(p.root().activeElement).toBe(p.input());
    expect([p.input().value, p.listed(), p.labels.asked]).toEqual(['', '[A] B Projects/Atlas', 1]);
    // Open already: it stays as it is.
    p.type('atl');
    expect(p.picker.open()).toBe(true);
    expect([p.input().value, p.labels.asked]).toEqual(['atl', 1]);
  });

  it('is about the ticked rows, else the email being read, else the row of the cursor, and does not open for nothing', () => {
    const says = (p: ReturnType<typeof page>) => p.root().querySelector('.lp-ctx')!.textContent;
    expect(says(opened())).toBe('Subject t1 · Sender');
    const reading = page();
    reading.core.open('t3');
    reading.press('l');
    expect(says(reading)).toBe('Subject t3');
    const ticked = page();
    for (const id of ['t2', 't3', 't4']) ticked.core.pick(id);
    ticked.press('l');
    expect(says(ticked)).toBe('3 conversations');
    const empty = page({ key: labelView('None') });
    expect([empty.picker.open(), empty.picker.isOpen]).toEqual([false, false]);
  });

  it('stands over the list, in the middle of its width and near its top, and follows the window', () => {
    const p = opened();
    const at = () => [p.root().querySelector<HTMLElement>('.lp')!.style.left, p.root().querySelector<HTMLElement>('.lp')!.style.top];
    expect(at()).toEqual(['470px', '256px']);
    p.screen.area = { left: 300, top: 100, width: 470 };
    p.win.dispatchEvent(new p.win.Event('resize'));
    // (Never less than 16 from the left of a narrow list.)
    expect(at()).toEqual(['316px', '156px']);
    const unknown = opened({ area: null });
    expect(unknown.root().querySelector<HTMLElement>('.lp')!.style.cssText).toContain('left: 370px; top: 120px');
  });

  it('closes with Esc, with a click beside it, and with a press on whatever stands above its dim', () => {
    const ways: ((p: ReturnType<typeof page>) => void)[] = [
      (p) => p.press('Escape'),
      (p) => p.click(p.root().querySelector('.lp-scrim')!),
      (p) => p.doc.body.dispatchEvent(new p.win.Event('pointerdown', { bubbles: true, composed: true }) as unknown as Event),
      (p) => p.picker.close(),
    ];
    for (const way of ways) {
      const p = opened();
      p.type('a');
      way(p);
      expect([p.picker.isOpen, p.doc.getElementById(PICKER_ID)]).toEqual([false, null]);
      // The next one starts afresh.
      p.press('l');
      expect(p.input().value).toBe('');
    }
    // A press in the picker does not.
    const p = opened();
    p.input().dispatchEvent(new p.win.Event('pointerdown', { bubbles: true, composed: true }) as unknown as Event);
    expect(p.picker.isOpen).toBe(true);
  });

  it('gives the browser’s focus back to what had it, wherever Gmail has put it meanwhile', () => {
    const p = page();
    const [email, other] = [p.doc.createElement('button'), p.doc.createElement('button')];
    p.doc.body.append(email, other);
    email.focus();
    p.press('l', { on: email });
    expect(p.doc.activeElement!.id).toBe(PICKER_ID);
    p.press('Escape');
    expect(p.doc.activeElement).toBe(email);
    p.picker.open();
    other.focus();
    p.picker.close();
    expect(p.doc.activeElement).toBe(email);
    // Nothing had it: nothing has it.
    email.blur();
    p.picker.open();
    other.focus();
    p.picker.close();
    expect(p.doc.activeElement).toBe(p.doc.body);
    // What had it is gone.
    email.focus();
    p.picker.open();
    email.remove();
    p.press('Escape');
    expect(p.doc.activeElement).toBe(p.doc.body);
  });

  it('is back in the box a frame after Gmail took the focus by itself, and stays with whom the engine lends it to', async () => {
    const p = page();
    const row = p.doc.createElement('button');
    p.doc.body.append(row);
    const frames = () => new Promise((done) => p.win.requestAnimationFrame(() => p.win.requestAnimationFrame(done)));
    p.press('l');
    row.focus();
    expect(p.doc.activeElement).toBe(row);
    await frames();
    expect(p.doc.activeElement!.id).toBe(PICKER_ID);
    p.press('Escape');
    row.focus();
    await frames();
    expect(p.doc.activeElement).toBe(row);
  });

  it('closes when what it is about leaves the list, and stays when other mail does', () => {
    const p = opened();
    p.core.left(['t2']);
    expect(p.picker.isOpen).toBe(true);
    p.core.left(['t1']);
    expect(p.picker.isOpen).toBe(false);
  });

  it('opened with the keys in the panel it has them in the list, and they are the panel\'s again also where it goes by itself', () => {
    // (Random use, 2828,paged,calm and 2830,tabs: a reading of the inbox takes its mail out of the bundle on screen.)
    const p = page();
    p.core.zone('panel');
    p.press('l');
    expect([p.picker.isOpen, p.core.view.zone]).toEqual([true, 'list']);
    p.core.left(['t1']);
    expect([p.picker.isOpen, p.core.view.zone]).toEqual([false, 'panel']);
  });
});

describe('the keys of the picker', () => {
  it('up and down move, Enter adds or takes off and it stays open, with the text selected for the next name', () => {
    const p = opened();
    p.press('ArrowDown');
    p.press('ArrowDown');
    p.press('ArrowUp');
    expect(p.listed()).toBe('A [B] Projects/Atlas');
    p.type('atl');
    expect(p.listed()).toBe('[Projects/Atlas]');
    expect(p.press('Enter').defaultPrevented).toBe(true);
    expect(p.told()).toEqual(['+Projects/Atlas t1']);
    expect([p.picker.isOpen, p.input().value, p.input().selectionStart, p.input().selectionEnd]).toEqual([true, 'atl', 0, 3]);
    expect(p.rowOf('Projects/Atlas').getAttribute('aria-checked')).toBe('true');
    // Another one, and the first one off again.
    p.type('b');
    p.press('Enter');
    expect(p.told()).toEqual(['+Projects/Atlas t1', '-B t1']);
  });

  it('a click on a label does what Enter does', () => {
    const p = opened();
    p.type('a');
    p.click(p.rowOf('Projects/Atlas').querySelector('.lp-n')!);
    expect(p.told()).toEqual(['+Projects/Atlas t1']);
    expect([p.picker.isOpen, p.root().activeElement === p.input(), p.input().selectionEnd]).toEqual([true, true, 1]);
  });

  it('the pointer takes the keys along to the row it moves over', () => {
    const p = opened();
    p.rowOf('Projects/Atlas').dispatchEvent(new p.win.Event('pointermove', { bubbles: true, composed: true }) as unknown as Event);
    expect(p.listed()).toBe('A B [Projects/Atlas]');
    p.press('Enter');
    expect(p.told()).toEqual(['+Projects/Atlas t1']);
  });

  it('the left arrow goes back one step for each press: from a search to all labels, then out', () => {
    const p = opened();
    p.type('atl');
    p.fire('keydown', 'ArrowLeft');
    // Held down it goes no further.
    p.fire('keydown', 'ArrowLeft', { repeat: true });
    p.fire('keyup', 'ArrowLeft');
    expect([p.picker.isOpen, p.input().value, p.listed()]).toEqual([true, '', '[A] B Projects/Atlas']);
    p.press('ArrowLeft');
    expect(p.picker.isOpen).toBe(false);
  });

  it('Enter does its work once, however long it is held down', () => {
    const p = opened();
    p.fire('keydown', 'Enter');
    for (let i = 0; i < 4; i++) p.fire('keydown', 'Enter', { repeat: true });
    expect(p.told()).toEqual(['-A t1']);
  });

  it('while a syllable is being put together Enter and the arrows are the input method’s', () => {
    const p = opened();
    p.type('ㅎ');
    for (const key of ['Enter', 'ArrowLeft', 'ArrowDown', 'Escape']) expect(p.press(key, { isComposing: true }).defaultPrevented, key).toBe(false);
    expect([p.picker.isOpen, p.input().value, p.told(), p.heard]).toEqual([true, 'ㅎ', [], []]);
    // The syllable done, Enter is a pick again.
    p.type('a');
    p.press('Enter');
    expect(p.told()).toEqual(['-A t1']);
  });

  it('the box types by itself: letters, Backspace, copy and paste are left to the browser', () => {
    const p = opened();
    for (const [key, more] of [['e', {}], ['Backspace', {}], ['Home', {}], ['v', { ctrlKey: true }], ['a', { metaKey: true }]] as const) expect(p.press(key, more).defaultPrevented, key).toBe(false);
    // Tab would take the focus out of the picker.
    expect(p.press('Tab').defaultPrevented).toBe(true);
    expect(p.heard).toEqual([]);
  });
});

describe('no key gets past the picker', () => {
  const KEYS = ['e', 'x', 'j', 'k', 'z', 'l', 'd', '#', '/', 'c', ' ', 'ArrowDown', 'ArrowUp', 'ArrowRight', 'Enter', 'Home', 'Shift', 'Delete'];

  it('neither our list nor Gmail hears of one, wherever the browser’s focus is', () => {
    for (const inside of [true, false]) {
      const p = opened();
      const cursor = p.core.view.cursor;
      for (const key of KEYS) {
        for (const type of ['keydown', 'keypress', 'keyup']) p.fire(type, key, inside ? {} : { on: p.doc.body });
      }
      expect(p.heard).toEqual([]);
      expect([p.core.view.cursor, p.core.view.picked, p.core.view.open, p.core.rows()]).toEqual([cursor, [], null, ['t1', 't2', 't3', 't4']]);
      expect(p.picker.isOpen).toBe(true);
    }
  });

  it('what is typed with the focus somewhere else is written into the box, and the focus comes back', () => {
    const p = opened();
    const other = p.doc.createElement('button');
    p.doc.body.append(other);
    other.focus();
    for (const key of ['a', 't', 'x']) expect(p.press(key, { on: other }).defaultPrevented).toBe(true);
    expect([p.input().value, p.doc.activeElement!.id]).toEqual(['atx', PICKER_ID]);
    p.press('Backspace', { on: other });
    expect([p.input().value, p.listed()]).toEqual(['at', '[Projects/Atlas]']);
    // After a pick the text is selected: the next letter takes its place there too.
    p.press('Enter', { on: other });
    p.press('b', { on: other });
    expect([p.input().value, p.listed()]).toEqual(['b', '[B]']);
    // The browser's own keys stay the browser's.
    expect(p.press('r', { on: other, metaKey: true }).defaultPrevented).toBe(false);
    expect(p.input().value).toBe('b');
  });

  it('the l that opens it types nothing, however long it is held, and its going up is its own', () => {
    const p = page();
    expect(p.fire('keydown', 'l').defaultPrevented).toBe(true);
    for (let i = 0; i < 3; i++) expect(p.fire('keydown', 'l', { repeat: true }).defaultPrevented).toBe(true);
    // Whoever heard it go down hears it go up.
    p.fire('keyup', 'l');
    expect([p.l, p.heard]).toEqual([['keydown', 'keyup'], []]);
    // Pressed anew it is a letter.
    expect(p.fire('keydown', 'l').defaultPrevented).toBe(false);
  });

  it('the key that closes it is not heard by the list any more, held down or going up; pressed anew it is', () => {
    const p = opened();
    p.fire('keydown', 'ArrowLeft');
    expect(p.picker.isOpen).toBe(false);
    p.fire('keydown', 'ArrowLeft', { repeat: true });
    p.fire('keyup', 'ArrowLeft');
    expect([p.core.view.zone, p.heard]).toEqual(['list', []]);
    p.press('ArrowLeft');
    expect(p.core.view.zone).toBe('panel');
  });

  it('closed, it takes nothing', () => {
    const p = opened();
    p.press('Escape');
    p.press('/');
    p.press('j');
    expect([p.heard, p.core.view.cursor]).toEqual([['keydown /', 'keyup /'], 't2']);
  });
});

describe('what is done when it closes', () => {
  it('the label of the bundle on screen goes off then, and the cursor is on the next row', () => {
    const p = opened({ key: labelView('A') });
    p.press('Enter');
    expect([p.rowOf('A').getAttribute('aria-checked'), p.core.rows(), p.told()]).toEqual(['false', ['t1', 't2'], []]);
    p.press('Escape');
    expect([p.core.rows(), p.core.view.cursor, p.told()]).toEqual([['t2'], 't2', ['-A t1']]);
  });

  it('with the last conversation of the bundle the screen goes on to the next one', () => {
    const p = opened({ key: NO_LABEL });
    p.type('b');
    p.press('Enter');
    p.press('ArrowLeft');
    p.press('ArrowLeft');
    expect(p.picker.isOpen).toBe(false);
    expect(p.told()).toEqual(['+B t3']);
    expect(p.core.view.key).not.toBe(NO_LABEL);
  });

  it('an email being read makes way for the next one beside our list, and for the list where it stood alone', () => {
    for (const [beside, open] of [[true, 't2'], [false, null]] as const) {
      const p = page({ key: labelView('A'), beside });
      p.core.open('t1');
      p.press('l');
      p.press('Enter');
      expect(p.core.view.open).toBe('t1');
      p.press('Escape');
      expect(p.core.view.open).toBe(open);
    }
  });

  it('a label entered before the labels were there is put on when they are, though the picker is closed by then', () => {
    const p = opened();
    p.type('rare');
    p.press('Enter');
    p.press('Escape');
    // The next conversation's picker is up already: it is about its own.
    p.core.move(2);
    p.press('l');
    p.labels.come('A', 'Rare');
    expect(p.told()).toEqual(['+Rare t1']);
    expect(p.listed()).toBe('[A] Rare');
  });

  it('entered in the open picker it is put on when they are there, its text selected', () => {
    const p = opened();
    p.type('rare');
    p.press('Enter');
    expect(p.root().querySelector('.lp-list')!.textContent).toBe('');
    p.labels.come('A', 'Rare');
    expect([p.told(), p.listed(), p.input().selectionEnd]).toEqual([['+Rare t1'], '[Rare]', 4]);
  });
});

describe('stopped', () => {
  it('nothing of it stays on the page, nothing waits, and no key is taken', () => {
    const p = opened({ key: labelView('A') });
    p.fire('keydown', 'Enter');
    p.picker.stop();
    expect([p.doc.getElementById(PICKER_ID), p.labels.onLabels, p.told(), p.core.rows()]).toEqual([null, null, [], ['t1', 't2']]);
    p.fire('keyup', 'Enter');
    p.press('/');
    expect(p.heard).toEqual(['keyup Enter', 'keydown /', 'keyup /']);
  });
});

describe('what it asks of the engine', () => {
  it("the labels for its own conversations; Gmail's notices are out of sight for as long as it is up", () => {
    const p = page();
    expect(p.labels.quieted).toBe(false);
    p.core.pick('t2');
    p.core.pick('t3');
    p.press('l');
    expect([p.labels.ids, p.labels.quieted]).toEqual([['t2', 't3'], true]);
    p.press('Escape');
    expect(p.labels.quieted).toBe(false);
    p.press('l');
    p.picker.stop();
    expect(p.labels.quieted).toBe(false);
  });

  it("the Escape the engine presses in Gmail's own menu is no key of the user's: the picker stays, and Gmail hears it", () => {
    const p = opened();
    p.heard.length = 0;
    const box = p.doc.createElement('input');
    p.doc.body.append(box);
    escape(box);
    expect([p.picker.isOpen, p.heard, p.root().activeElement === p.input(), p.doc.activeElement!.id]).toEqual([true, ['keydown Escape'], true, PICKER_ID]);
    p.press('Escape');
    expect(p.picker.isOpen).toBe(false);
  });
});

/**
 * The label picker as it is drawn: the labels under their headings, what
 * each row shows, the box, the words around them, and what a click says.
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { LABEL, PickerBox, type PickerRow, type PickerState } from './picker';

const row = (label: string, more: Partial<PickerRow> = {}): PickerRow => ({ label, color: '', check: 'off', pending: false, failed: false, ...more });
const state = (rows: PickerRow[] | null, more: Partial<PickerState> = {}): PickerState => ({
  about: 'Subject',
  from: 'Sender',
  several: false,
  text: '',
  rows,
  first: 0,
  whole: true,
  lit: 0,
  left: 100,
  top: 50,
  dark: false,
  ...more,
});

function made(s: PickerState) {
  const win = new Window();
  const doc = win.document as unknown as Document;
  const host = doc.createElement('div');
  doc.body.append(host);
  const said: string[] = [];
  const box = new PickerBox(host, {
    typed: (text) => said.push(`typed ${text}`),
    picked: (label) => said.push(`picked ${label}`),
    pointed: (label) => said.push(`pointed ${label}`),
    away: () => said.push('away'),
  });
  box.render(s);
  const root = host.shadowRoot!;
  const rows = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(`[${LABEL}]`)];
  return {
    host,
    box,
    said,
    root,
    rows,
    input: root.querySelector('input')!,
    list: root.querySelector<HTMLElement>('.lp-list')!,
    at: (label: string) => rows().find((r) => r.getAttribute(LABEL) === label)!,
    /** The list top to bottom: a heading in brackets, a row by its label. */
    listed: () => [...root.querySelector('.lp-list')!.children].map((c) => c.getAttribute(LABEL) ?? `(${c.textContent})`).join(' '),
    fire: (on: Element, type: string) => on.dispatchEvent(new win.Event(type, { bubbles: true, composed: true }) as unknown as Event),
  };
}

const OWN = [row('Work', { check: 'on', color: 'rgb(66, 133, 244)' }), row('News', { check: 'some' })];
const REST = [row('Pay'), row('Projects/Atlas')];

describe('the labels', () => {
  it('stand under two headings, what the conversations have first', () => {
    const p = made(state([...OWN, ...REST], { first: 2 }));
    expect(p.listed()).toBe('(On this conversation) Work News (Add) Pay Projects/Atlas');
    p.box.render(state([...OWN, ...REST], { first: 2, several: true }));
    expect(p.listed()).toBe('(On this selection) Work News (Add) Pay Projects/Atlas');
    // Only the headings that have something under them.
    p.box.render(state(REST, { first: 0 }));
    expect(p.listed()).toBe('(Labels) Pay Projects/Atlas');
    p.box.render(state(OWN, { first: 2 }));
    expect(p.listed()).toBe('(On this conversation) Work News');
    expect([p.list.getAttribute('role'), ...p.rows().map((r) => r.getAttribute('role'))]).toEqual(['listbox', 'option', 'option']);
  });

  it('found by a search are one list without a heading', () => {
    const p = made(state([OWN[1]!, REST[1]!], { first: null, text: 's' }));
    expect(p.listed()).toBe('News Projects/Atlas');
  });

  it('a search that finds nothing says so, once all labels are known', () => {
    const p = made(state([], { first: null, text: 'xyz', whole: false }));
    expect(p.listed()).toBe('');
    p.box.render(state([], { first: null, text: 'xyz' }));
    expect(p.listed()).toBe('(No label named “xyz”)');
  });

  it('have a place kept for them while none is known', () => {
    const p = made(state(null));
    expect([...p.list.children].map((c) => c.className)).toEqual(['lp-loading']);
    p.box.render(state(REST));
    expect(p.listed()).toBe('(Labels) Pay Projects/Atlas');
  });
});

describe('a row', () => {
  it('shows a check for a label on all of the conversations, a dash for one on some, and nothing for one on none', () => {
    const p = made(state([...OWN, ...REST], { first: 2 }));
    const mark = (label: string) => p.at(label).querySelector('.lp-chk path')?.getAttribute('d') ?? null;
    expect([mark('Work'), mark('News'), mark('Pay')]).toEqual(['M5 12.5l4.5 4.5L19 7.5', 'M6 12h12', null]);
    expect(['Work', 'News', 'Pay'].map((l) => p.at(l).getAttribute('aria-checked'))).toEqual(['true', 'mixed', 'false']);
    // Taken off, put on by the next pick: the mark goes along.
    p.box.render(state([row('Work'), row('News', { check: 'on' }), ...REST], { first: 2 }));
    expect([mark('Work'), mark('News')]).toEqual([null, 'M5 12.5l4.5 4.5L19 7.5']);
    expect(p.at('News').querySelectorAll('.lp-chk')).toHaveLength(1);
  });

  it('has a square in the label’s colour; a label without one has it in the grey of the style sheet', () => {
    const p = made(state([...OWN, ...REST], { first: 2 }));
    const square = (label: string) => p.at(label).querySelector<HTMLElement>('.lp-sq')!;
    expect(square('Work').style.background).toBe('rgb(66, 133, 244)');
    // (The style sheet shows a square without a style of its own fainter.)
    expect(square('Pay').hasAttribute('style')).toBe(false);
    p.box.render(state([row('Work'), ...REST], { first: 1 }));
    expect(square('Work').hasAttribute('style')).toBe(false);
  });

  it('shows the path of a nested label quietly in front of its name, and in bold where what was typed stands', () => {
    const p = made(state(REST));
    const name = (label: string) => p.at(label).querySelector('.lp-n')!.innerHTML;
    expect(name('Projects/Atlas')).toBe('<span class="lp-p">Projects/</span>Atlas');
    p.box.render(state(REST, { text: 'at', first: null }));
    expect(name('Projects/Atlas')).toBe('<span class="lp-p">Projects/</span><b>At</b>las');
    expect(name('Pay')).toBe('Pay');
    p.box.render(state(REST, { text: 'P', first: null }));
    expect([name('Projects/Atlas'), name('Pay')]).toEqual(['<span class="lp-p"><b>P</b>rojects/</span>Atlas', '<b>P</b>ay']);
    p.box.render(state(REST));
    expect(name('Pay')).toBe('Pay');
  });

  it('says that a change is on its way, and that Gmail did not make it', () => {
    const p = made(state([row('Work', { check: 'on', pending: true }), row('Pay', { failed: true })]));
    expect(p.at('Work').className).toBe('lp-i hi on pending');
    expect([p.at('Pay').className, p.at('Pay').title]).toEqual(['lp-i failed', 'Gmail didn’t take this change. Try again.']);
    // Made: the check comes to its full colour, it is not drawn anew.
    const mark = p.at('Work').querySelector('.lp-chk');
    p.box.render(state([row('Work', { check: 'on' }), row('Pay')]));
    expect([p.at('Work').className, p.at('Work').querySelector('.lp-chk') === mark]).toEqual(['lp-i hi on', true]);
    expect([p.at('Pay').className, p.at('Pay').title]).toEqual(['lp-i', 'Pay']);
  });

  it('keeps its element for as long as the picker is up, wherever it moves to', () => {
    const p = made(state([...OWN, ...REST], { first: 2 }));
    const was = new Map(p.rows().map((r) => [r.getAttribute(LABEL), r]));
    p.box.render(state([row('Pay', { check: 'on' }), row('Work')], { first: null, text: 'a', lit: 1 }));
    p.box.render(state([...REST, ...OWN], { first: 1, lit: 3 }));
    expect(p.listed()).toBe('(On this conversation) Pay (Add) Projects/Atlas Work News');
    for (const r of p.rows()) expect(r, r.title).toBe(was.get(r.getAttribute(LABEL)));
  });

  it('with the keys on it is marked, and comes into sight when they move to it, not with every drawing', () => {
    const p = made(state(REST));
    const seen: unknown[] = [];
    for (const r of p.rows()) r.scrollIntoView = (how) => void seen.push([r.title, how]);
    expect(p.rows().map((r) => [r.classList.contains('hi'), r.getAttribute('aria-selected')])).toEqual([[true, 'true'], [false, 'false']]);
    p.box.render(state([row('Pay', { check: 'on' }), REST[1]!]));
    expect(seen).toEqual([]);
    p.box.render(state(REST, { lit: 1 }));
    p.box.render(state(REST, { lit: 1 }));
    expect(p.rows().map((r) => r.getAttribute('aria-selected'))).toEqual(['false', 'true']);
    expect(seen).toEqual([['Projects/Atlas', { block: 'nearest' }]]);
  });
});

describe('around the labels', () => {
  it('stands what it is about and who that is from', () => {
    const p = made(state(REST));
    const context = () => p.root.querySelector('.lp-ctx')?.outerHTML ?? null;
    expect(context()).toBe('<div class="lp-ctx">Subject<span> · Sender</span></div>');
    p.box.render(state(REST, { about: '3 conversations', from: '' }));
    expect(context()).toBe('<div class="lp-ctx">3 conversations</div>');
    // Nothing known of it: no empty line.
    p.box.render(state(REST, { about: '', from: '' }));
    expect(context()).toBe(null);
    p.box.render(state(REST));
    expect([...p.root.querySelector('.lp')!.children].map((c) => c.className)).toEqual(['lp-h', 'lp-ctx', 'lp-list', 'lp-f']);
  });

  it('the box says what it is for, and the line under the labels what the keys do', () => {
    const p = made(state(REST));
    expect([p.input.placeholder, p.input.getAttribute('aria-label'), p.input.spellcheck, p.input.autocomplete]).toEqual(['Add or remove labels', 'Find a label', false, 'off']);
    expect([...p.root.querySelectorAll('.lp-f > span')].map((s) => s.innerHTML)).toEqual([
      '<kbd>↑</kbd><kbd>↓</kbd> move',
      '<kbd>Enter</kbd> add / remove',
      '<kbd>←</kbd> back',
      '<kbd>Esc</kbd> done',
    ]);
  });

  it('it stands where it is told, in the colours of Gmail’s theme', () => {
    const p = made(state(REST));
    const box = p.root.querySelector<HTMLElement>('.lp')!;
    expect([box.style.left, box.style.top, p.host.getAttribute('data-theme')]).toEqual(['100px', '50px', 'light']);
    p.box.render(state(REST, { left: 316, top: 156, dark: true }));
    expect([box.style.left, box.style.top, p.host.getAttribute('data-theme')]).toEqual(['316px', '156px', 'dark']);
  });
});

describe('what it says', () => {
  it('names the label clicked, wherever on its row, and nothing for a heading', () => {
    const p = made(state([...OWN, ...REST], { first: 2 }));
    p.fire(p.at('Pay').querySelector('.lp-sq')!, 'click');
    p.fire(p.at('Projects/Atlas').querySelector('.lp-p')!, 'click');
    p.fire(p.root.querySelector('.lp-sec')!, 'click');
    expect(p.said).toEqual(['picked Pay', 'picked Projects/Atlas']);
  });

  it('names the label the pointer moves over, unless the keys are on it', () => {
    const p = made(state(REST));
    p.fire(p.at('Pay'), 'pointermove');
    p.fire(p.at('Projects/Atlas'), 'pointermove');
    expect(p.said).toEqual(['pointed Projects/Atlas']);
  });

  it('says that the dim was clicked, and nothing for a click in the box itself', () => {
    const p = made(state(REST));
    p.fire(p.input, 'click');
    p.fire(p.root.querySelector('.lp-f')!, 'click');
    expect(p.said).toEqual([]);
    p.fire(p.root.querySelector('.lp-scrim')!, 'click');
    expect(p.said).toEqual(['away']);
  });
});

describe('its box', () => {
  it('says what was typed, and is not written to while it says that already', () => {
    const p = made(state(REST));
    p.input.value = '하';
    p.fire(p.input, 'input');
    expect(p.said).toEqual(['typed 하']);
    let writes = 0;
    let value = '하';
    Object.defineProperty(p.input, 'value', { configurable: true, get: () => value, set: (v: string) => (writes++, (value = v)) });
    p.box.render(state(REST, { text: '하' }));
    expect(writes).toBe(0);
    p.box.render(state(REST, { text: '' }));
    expect([writes, value]).toEqual([1, '']);
  });

  it('takes a letter in the place of the selected text, and one back', () => {
    const p = made(state(REST, { text: 'pay' }));
    p.box.takeFocus(true);
    expect([p.input.selectionStart, p.input.selectionEnd]).toEqual([0, 3]);
    expect(p.box.write('a')).toBe('a');
    expect(p.box.write('t')).toBe('at');
    expect(p.box.write(null)).toBe('a');
    expect([p.box.write(null), p.box.write(null)]).toEqual(['', '']);
  });

  it('stopped, nothing of it stays in the element it was handed', () => {
    const p = made(state(REST));
    p.box.stop();
    expect(p.root.childNodes).toHaveLength(0);
  });
});

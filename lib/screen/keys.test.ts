/**
 * What holds for every key alike, on a page with nothing but a panel of
 * ours: whose a key is while Gmail's own view is on show, and what happens
 * to one pressed on a button of ours.
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import type { Op } from '../core/types';
import { PANEL_ID } from '../engine/column';
import { installKeys } from './keys';
import { KEYS, type Hands, type KeyMode } from './keyTable';

interface Page {
  doc: Document;
  /** The button in our panel. */
  button: HTMLButtonElement;
  /** The mode of the next key. */
  mode: KeyMode;
  /** What the keys of ours did: the moves of the cursor, and 'open'. */
  did: string[];
  /** The user presses a key and lets go of it. Returns what the page got to hear of it, and what the browser did not do by itself. */
  press(key: string, on?: Element, held?: number): { heard: string[]; prevented: string[] };
  stop(): void;
}

function page(): Page {
  const win = new Window();
  const doc = win.document as unknown as Document;
  const host = doc.createElement('div');
  host.id = PANEL_ID;
  const button = doc.createElement('button');
  host.attachShadow({ mode: 'open' }).append(button);
  doc.body.append(host);
  const did: string[] = [];
  const core = { open: () => did.push('open'), act: (op: Op) => did.push(op.type), view: { open: null, cursor: null }, rows: () => ['a'] };
  const reading = { step: (by: number) => void did.push('move ' + by), changed: () => {} };
  const hands = { core, reading, beside: () => false, unseen: () => false } as unknown as Hands;
  const p: Page = {
    doc,
    button,
    mode: 'list',
    did,
    press(key, on = doc.body, held = 0) {
      const heard: string[] = [];
      const prevented: string[] = [];
      const hear = (e: Event) => heard.push(e.type);
      const types = ['keydown', 'keypress', ...Array.from({ length: held }, () => ['keydown', 'keypress']).flat(), 'keyup'];
      for (const type of new Set(types)) doc.body.addEventListener(type, hear);
      types.forEach((type, i) => {
        const code = key.length === 1 && /[a-z]/i.test(key) ? 'Key' + key.toUpperCase() : key;
        const e = new win.KeyboardEvent(type, { key, code, repeat: i > 1 && type !== 'keyup', bubbles: true, cancelable: true, composed: true });
        on.dispatchEvent(e as unknown as Event);
        if (e.defaultPrevented) prevented.push(type);
      });
      for (const type of new Set(types)) doc.body.removeEventListener(type, hear);
      return { heard, prevented };
    },
    stop: () => stop(),
  };
  const stop = installKeys(doc, () => p.mode, hands);
  return p;
}
const ALL = ['keydown', 'keypress', 'keyup'];

describe('the keys', () => {
  it('a letter that is typed somewhere asks nothing of the screen', () => {
    const p = page();
    p.stop();
    let asked = 0;
    const stop = installKeys(p.doc, () => (asked++, 'off'), {} as Hands);
    p.doc.body.insertAdjacentHTML('beforeend', '<div contenteditable="true"></div><input>');
    for (const at of p.doc.querySelectorAll('[contenteditable], input')) expect(p.press('j', at, 2)).toEqual({ heard: ['keydown', 'keypress', 'keydown', 'keypress', 'keydown', 'keypress', 'keyup'], prevented: [] });
    expect(asked).toBe(0);
    p.press('j');
    expect(asked).toBe(1);
    stop();
  });

  it("go on to Gmail, every one of them, while nothing of ours is on show: its list is, and acts on them", () => {
    const p = page();
    p.mode = 'off';
    for (const key of new Set([...KEYS.flatMap((e) => e.keys), '#', 'Delete', 'Backspace', 's', '*'])) expect(p.press(key), key).toEqual({ heard: ALL, prevented: [] });
    expect(p.did).toEqual([]);
    // (The same keys with our list on show.)
    p.mode = 'list';
    for (const key of ['j', '#', 'Delete']) expect(p.press(key), key).toEqual({ heard: [], prevented: ALL });
    expect(p.did).toEqual(['move 1', 'trash']);
    p.stop();
  });

  it('stay ours when something of ours fails over them: Gmail deletes nothing in the list it keeps out of sight', () => {
    const p = page();
    p.stop();
    const failed: string[] = [];
    p.doc.defaultView!.addEventListener('error', (e) => failed.push(e.message));
    const act = () => {
      throw new Error('it failed');
    };
    const stop = installKeys(p.doc, () => 'list', { core: { act }, beside: () => false } as unknown as Hands);
    expect(p.press('#')).toEqual({ heard: [], prevented: ALL });
    expect(failed).toHaveLength(1);
    stop();
  });
});

describe('a button of our panel that Tab went to', () => {
  it('is pressed by Enter and the space bar: the browser does that, and neither Gmail nor our list hears of it', () => {
    for (const mode of ['list', 'panel', 'reading', 'reading-split', 'gmail'] as const) {
      const p = page();
      p.mode = mode;
      for (const key of ['Enter', ' ']) expect(p.press(key, p.button), `${mode}, ${key}`).toEqual({ heard: [], prevented: [] });
      expect(p.did, mode).toEqual([]);
      p.stop();
    }
  });

  it('is pressed once, however long the key is held down', () => {
    const p = page();
    // (Every press but the first is kept from the browser.)
    expect(p.press('Enter', p.button, 2)).toEqual({ heard: [], prevented: ['keydown', 'keypress', 'keydown', 'keypress'] });
    p.stop();
  });

  it('gives Enter back to the list with the next key that is about the list', () => {
    const p = page();
    p.button.focus();
    expect(p.doc.activeElement?.id).toBe(PANEL_ID);
    // A key of the browser's own leaves it where it is.
    expect(p.press('Tab', p.button).prevented).toEqual([]);
    expect(p.doc.activeElement?.id).toBe(PANEL_ID);
    expect(p.press('j', p.button)).toEqual({ heard: [], prevented: ALL });
    expect(p.doc.activeElement).toBe(p.doc.body);
    p.press('Enter');
    expect(p.did).toEqual(['move 1', 'open']);
    p.stop();
  });

  it('leaves Enter to the menu and to the sheet of keys while one of them is open', () => {
    for (const mode of ['menu', 'sheet'] as const) {
      const p = page();
      p.mode = mode;
      const chose: string[] = [];
      p.stop();
      const stop = installKeys(p.doc, () => p.mode, { more: { choose: () => chose.push('choose') } } as unknown as Hands);
      expect(p.press('Enter', p.button), mode).toEqual({ heard: [], prevented: ALL });
      expect(chose).toEqual(mode === 'menu' ? ['choose'] : []);
      stop();
    }
  });

  it('is one of ours: on a button of Gmail\'s a key is what it is anywhere', () => {
    const p = page();
    const theirs = p.doc.createElement('button');
    p.doc.body.append(theirs);
    expect(p.press('Enter', theirs)).toEqual({ heard: [], prevented: ALL });
    expect(p.did).toEqual(['open']);
    p.stop();
  });
});

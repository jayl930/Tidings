/** Where our presses land on Gmail's page, and that the browser's focus stays where it is meanwhile (press.ts). */
import { Window } from 'happy-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { enter, escape, focusOn, isLent, isOurs, keepFocus, pick, press, pressFor, pressKey, pressLate, pressToOpen, tap } from './press';

let doc: Document;
/** What the page hears of the mouse, in order. */
let heard: { type: string; on: string; at: string; screen: string }[];
const el = (id: string): HTMLElement => doc.getElementById(id)!;
/** The points of the presses so far, one for each: `type` says which event of a press is counted. */
const points = (type = 'mousedown'): string[] => heard.filter((h) => h.type === type).map((h) => h.at);
/** An element gets a place in the window. */
const lay = (id: string, left: number, top: number, width: number, height: number): void => {
  el(id).getBoundingClientRect = () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => null });
};

beforeEach(() => {
  doc = new Window({ url: 'https://mail.google.com/mail/u/0/' }).document as unknown as Document;
  doc.body.innerHTML = '<input id="own"><div gh="mtb"><div id="button" tabindex="0"></div><div id="next" tabindex="0"></div></div><div id="item"></div><div id="other" tabindex="0"></div><input id="filter">';
  heard = [];
  for (const type of ['mousedown', 'mouseup', 'click']) {
    doc.addEventListener(type, (e) => {
      const m = e as MouseEvent;
      heard.push({ type, on: (m.target as Element).id, at: `${m.clientX},${m.clientY}`, screen: `${m.screenX},${m.screenY}` });
    });
  }
});

describe('a key typed at the page', () => {
  it('has the number, the name and the Shift the browser gives it, a letter as well as a sign', () => {
    const got: string[] = [];
    for (const type of ['keydown', 'keypress', 'keyup']) {
      doc.addEventListener(type, (e) => {
        const k = e as KeyboardEvent;
        got.push(`${k.key} ${k.code} ${k.keyCode}${k.shiftKey ? ' Shift' : ''}`);
      });
    }
    for (const key of ['s', '=', '-', '_']) pressKey(doc, key);
    expect(got).toEqual([
      ...['s KeyS 83', 's KeyS 115', 's KeyS 83'],
      ...['= Equal 187', '= Equal 61', '= Equal 187'],
      ...['- Minus 189', '- Minus 45', '- Minus 189'],
      ...['_ Minus 189 Shift', '_ Minus 95 Shift', '_ Minus 189 Shift'],
    ]);
  });
});

describe('where a press lands', () => {
  it('in the middle of what is pressed, and all of one press at one point', () => {
    lay('button', 100, 40, 31, 20);
    lay('item', 300, 200, 200, 30);
    press(el('button'));
    pick(el('item'));
    tap(el('other'));
    expect(heard.slice(0, 5).map((h) => `${h.type} ${h.on} ${h.at}`)).toEqual(['mousedown button 116,50', 'mouseup button 116,50', 'mousedown item 400,215', 'mouseup item 400,215', 'click item 400,215']);
    expect(heard[5]).toMatchObject({ type: 'click', on: 'other' });
    // On the screen too: at least as far from its corner.
    const [x, y] = heard[2]!.screen.split(',').map(Number);
    expect([x! >= 400, y! >= 215]).toEqual([true, true]);
  });

  it('never twice at one point, whatever lies where: the menu that comes up under its own button takes the press on its item', () => {
    lay('button', 100, 40, 30, 20);
    lay('item', 100, 40, 30, 20);
    press(el('button'));
    pick(el('item'));
    press(el('button'));
    press(el('next'));
    pick(el('item'));
    expect(new Set(points()).size).toBe(5);
    // Still within what is pressed.
    for (const at of points().filter((p) => p.endsWith(',50'))) expect(Number(at.split(',')[0])).toBeLessThan(130);
  });

  it('what has no size gets a point of its own, outside the window: no two things share one', () => {
    press(el('button'));
    pick(el('item'));
    press(el('next'));
    pick(el('item'));
    press(el('button'));
    expect(new Set(points()).size).toBe(5);
    for (const at of points()) expect(at).toMatch(/^-\d+,-1$/);
    // Nor after any number of others in between.
    const [first] = points();
    for (let i = 0; i < 4; i++) press(el('next'));
    press(el('other'));
    expect(points().at(-1)).not.toBe(first);
    expect(points().slice(0, -1)).not.toContain(points().at(-1));
  });

  it('several at once are looked up before the first is clicked', () => {
    const order: string[] = [];
    for (const id of ['button', 'item', 'other']) {
      const place = el(id);
      place.getBoundingClientRect = () => (order.push(`where is ${id}`), { left: 0, top: 0, width: 9, height: 9 } as DOMRect);
      place.addEventListener('click', () => order.push(`click ${id}`));
    }
    tap(el('button'), el('item'), el('other'));
    expect(order).toEqual(['where is button', 'where is item', 'where is other', 'click button', 'click item', 'click other']);
    tap();
    expect(new Set(points('click')).size).toBe(3);
  });
});

describe('whose a press is', () => {
  it("one the user made a moment ago is theirs, and what Gmail opens by it keeps the focus. Any other made here is ours", () => {
    const theirs: boolean[] = [];
    doc.addEventListener('click', (e) => theirs.push(!isOurs(e)));
    el('other').addEventListener('click', () => el('filter').focus());
    lay('other', 100, 40, 30, 20);
    pressLate(el('other'));
    expect([heard.map((h) => `${h.type} ${h.at}`), theirs, doc.activeElement!.id]).toEqual([['mousedown 115,50', 'mouseup 115,50', 'click 115,50'], [true], 'filter']);
    pick(el('item'));
    pressFor(el('item'));
    expect(theirs).toEqual([true, false, false]);
  });
});

describe("the browser's focus", () => {
  /** Gmail gives the focus to `to` as the mouse goes down on `on`. How often the user's box lost it. */
  const takes = (on: string, to: string) => {
    let blurs = 0;
    el('own').addEventListener('blur', () => blurs++);
    el(on).addEventListener('mousedown', () => el(to).focus());
    el('own').focus();
    return () => blurs;
  };

  it('is not gone from the user for a moment when a button of a toolbar takes it as it is pressed', () => {
    const blurs = takes('button', 'button');
    press(el('button'));
    expect([doc.activeElement?.id, blurs(), doc.querySelector('[inert]')]).toEqual(['own', 0, null]);
    // One that Gmail made so itself is left so.
    doc.querySelector('[gh]')!.setAttribute('inert', '');
    press(el('button'));
    expect(doc.querySelector('[inert]')).not.toBe(null);
  });

  it('is back in the same step when Gmail puts it somewhere else, at a press, a click or an item of a menu', () => {
    for (const does of [() => press(el('button')), () => pick(el('button')), () => tap(el('button'))]) {
      let lent = false;
      const type = heard.length ? 'click' : 'mousedown';
      el('button').addEventListener(type, () => (el('other').focus(), (lent = isLent())), { once: true });
      el('own').focus();
      does();
      expect([doc.activeElement?.id, lent, isLent()]).toEqual(['own', true, false]);
    }
    // Nothing had it: nothing has it.
    el('own').blur();
    takes('button', 'other');
    el('own').blur();
    press(el('button'));
    expect(doc.activeElement).toBe(doc.body);
  });

  it('stays where Gmail puts it for what the user asked to have open', () => {
    takes('button', 'other');
    pressFor(el('button'));
    expect([doc.activeElement?.id, heard.map((h) => h.type)]).toEqual(['other', ['mousedown', 'mouseup', 'click']]);
  });

  it("stays in a menu of Gmail's the user asked for, and is back from anywhere else", () => {
    takes('button', 'filter');
    pressToOpen(el('button'));
    expect(doc.activeElement?.id).toBe('own');
    const menu = doc.body.appendChild(doc.createElement('div'));
    menu.setAttribute('role', 'menu');
    menu.append(el('filter'));
    el('own').focus();
    pressToOpen(el('button'));
    expect([doc.activeElement?.id, isLent(), doc.querySelector('[inert]')]).toEqual(['filter', false, null]);
    el('own').focus();
    press(el('button'));
    expect(doc.activeElement?.id).toBe('own');
  });

  it("is with a button that opened a menu only once it is given it, and not for the length of the press: and whether it took it is said", () => {
    const blurs = takes('button', 'button');
    pressToOpen(el('button'));
    expect([doc.activeElement?.id, blurs()]).toEqual(['own', 0]);
    expect([enter(el('button')), doc.activeElement?.id]).toEqual([true, 'button']);
    el('item').focus = () => {};
    expect([enter(el('item')), doc.activeElement?.id]).toEqual([false, 'button']);
  });

  it('is not left with what it was lent to where the box it came from takes none any more: a menu of Gmail\'s that closed meanwhile', () => {
    el('own').focus();
    const back = keepFocus(doc);
    focusOn(el('filter'));
    el('own').focus = () => {};
    back();
    expect(doc.activeElement).toBe(doc.body);
  });

  it('a box hears Escape only while it can have the focus, and that is said', () => {
    const keys: string[] = [];
    el('filter').addEventListener('keydown', (e) => keys.push(e.key + (doc.activeElement === el('filter') ? ' with the focus' : '')));
    el('own').focus();
    expect([escape(el('filter')), keys, doc.activeElement?.id]).toEqual([true, ['Escape with the focus'], 'own']);
    el('filter').remove();
    const gone = doc.createElement('div');
    gone.focus = () => {};
    doc.body.append(gone);
    expect([escape(gone), keys.length]).toEqual([false, 1]);
  });
});

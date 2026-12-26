/**
 * Labelling as the user does it, with everything behind it on Gmail's page
 * (lib/fakepage): l, some letters, Enter, Esc, and on with e and z, fast and
 * slow. What Gmail has in the end is what was asked, on the mail it was
 * asked for, and nothing of how it is done is ever seen.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { AWAY, labelMenu, readerLabels } from '../engine/dom';
import { QUIET, VEIL } from '../engine/menu';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { PICKER_ID } from './picker';

const t = (n: number): ThreadId => 'thread-f:' + n;
const m = (n: number, labels: string[] = [], more: Partial<Facts> = {}): Facts => mail(t(n), labels, more);
/** 5 and 1 have Alpha, 4 has Beta, 3 and 2 nothing. */
const MAIL = (): Facts[] => [m(5, ['Alpha']), m(4, ['Beta']), m(3), m(2), m(1, ['Alpha'])];

let looks = 0;
/** What an element's sight depends on, and what came of it: working it out anew is slow here. */
const sights = new WeakMap<Element, { of: string; is: string }>();
/** (The document of these tests keeps what it worked out about an element until that itself changes: so it does.) */
const sightOf = (el: Element): string => {
  const root = el.ownerDocument.documentElement;
  const of = [el.className, el.getAttribute('style'), el.hasAttribute(AWAY), root.getAttribute(VEIL), root.hasAttribute(QUIET), root.querySelectorAll('style').length].join();
  const known = sights.get(el);
  if (known?.of === of) return known.is;
  el.setAttribute('data-looked-at', String(++looks));
  const is = el.ownerDocument.defaultView!.getComputedStyle(el).visibility;
  sights.set(el, { of, is });
  return is;
};
/** Every label menu of Gmail's that stands on the page, open or not. */
const standing = (doc: Document): HTMLElement[] => [...doc.querySelectorAll<HTMLElement>('body > div.J-M.aX1')].filter((menu) => menu.style.display !== 'none');

/** The user at the keyboard of the app, on an inbox that was read. */
function user(mails: readonly Facts[], o: AppWorldOptions = {}) {
  const w = appWorld(mails, { ...o, quirks: { bySelf: 0, ...o.quirks } });
  w.sched.advance(10_000);
  const { doc } = w.gmail;
  const win = doc.defaultView!;
  const wrong: string[] = [];
  const focused = (): Element => {
    const el = doc.activeElement ?? doc.body;
    return el.shadowRoot?.activeElement ?? el;
  };
  const u = {
    w,
    doc,
    wrong,
    /** Time passes, and Gmail's label menu is not seen in any of it, nor its notice while the picker is up. */
    pass(ms: number) {
      for (let i = 0; i < ms; i += 5) {
        w.sched.advance(5);
        if (standing(doc).some((menu) => sightOf(menu) !== 'hidden')) wrong.push("Gmail's label menu is seen");
        const notice = doc.querySelector('div.b8.UC.bAp:not([data-tidings-notice])');
        if (u.picker() && notice && sightOf(notice) !== 'hidden') wrong.push("Gmail's notice is seen over the picker");
      }
    },
    picker: () => doc.getElementById(PICKER_ID),
    /** One key after the other, `gap` ms apart. A letter that nobody took is typed where the focus is. True for each: Gmail heard it. */
    keys(gap: number, ...keys: string[]) {
      return keys.map((k) => {
        const shift = k.startsWith('Shift+');
        const key = k.replace('Shift+', '');
        const at = focused();
        const heard: string[] = [];
        const gmail = () => heard.push(key);
        doc.addEventListener('keydown', gmail);
        const e = new win.KeyboardEvent('keydown', { key, code: key.length === 1 ? 'Key' + key.toUpperCase() : key, shiftKey: shift, bubbles: true, cancelable: true, composed: true });
        at.dispatchEvent(e as unknown as Event);
        if (key.length === 1 && !e.defaultPrevented && at.tagName === 'INPUT') {
          const input = at as HTMLInputElement;
          const [from, to] = [input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length];
          input.value = input.value.slice(0, from) + key + input.value.slice(to);
          input.dispatchEvent(new win.Event('input', { bubbles: true, composed: true }) as unknown as Event);
        }
        focused().dispatchEvent(new win.KeyboardEvent('keyup', { key, code: key.length === 1 ? 'Key' + key.toUpperCase() : key, shiftKey: shift, bubbles: true, cancelable: true, composed: true }) as unknown as Event);
        doc.removeEventListener('keydown', gmail);
        u.pass(gap);
        return heard.length > 0;
      });
    },
    rest() {
      u.pass(12_000);
      w.sched.advance(20_000);
    },
    /** The mailbox: each conversation with its labels, one that is out of the inbox in brackets. */
    box: () =>
      w.gmail.order
        .map((id) => w.gmail.box.get(id)!)
        .map((f) => (f.inbox ? '' : '(') + f.id.slice(9) + (f.labels.length ? ' ' + f.labels.join('+') : '') + (f.inbox ? '' : ')'))
        .join(', '),
    cursor: () => w.app.core.view.cursor?.slice(9),
    did: () => w.gmail.did.map((d) => `${d.op.type === 'label' ? (d.op.on ? '+' : '-') + d.op.label : d.op.type} ${d.ids.map((id) => id.slice(9)).join(' ')}`),
    told: () => w.app.notice.told.map((n) => n.words),
    /** Nothing was seen or pressed that should not have been, and no tick or menu is left. */
    clean() {
      expect([wrong, w.gmail.outOfSight, w.gmail.ticks(), labelMenu(doc)]).toEqual([[], [], [], null]);
      w.dispose();
    },
  };
  return u;
}

afterEach(() => new Promise<void>((done) => setTimeout(done, 0)));

/** How fast the user is: ms from one key to the next. */
const GAPS = [0, 5, 20, 60, 120, 300, 900];

describe('l, letters, Enter, Esc', () => {
  it.each(GAPS)('on the cursor\'s row, %ims from key to key, and e right behind: that mail has its label and is archived; z takes back the archive, z again the label', (gap) => {
    for (const quick of [true, false]) {
      const u = user(MAIL());
      u.keys(gap, 'j', 'j');
      expect(u.cursor()).toBe('3');
      u.keys(gap, 'l', 'b', 'e', 'Enter', 'Escape', 'e');
      u.pass(quick ? 0 : 9_000);
      expect(u.w.app.core.rows().includes(t(3))).toBe(false);
      u.keys(gap, 'z');
      if (!quick) u.pass(9_000);
      expect([u.w.app.core.rows().includes(t(3)), u.w.app.core.facts(t(3))!.labels]).toEqual([true, ['Beta']]);
      u.keys(gap, 'z');
      expect(u.w.app.core.facts(t(3))!.labels).toEqual([]);
      u.rest();
      expect([gap, quick, u.box(), u.told()]).toEqual([gap, quick, '5 Alpha, 4 Beta, 3, 2, 1 Alpha', []]);
      u.clean();
    }
  });

  it.each(GAPS)('the label and the archive stand, %ims from key to key', (gap) => {
    const u = user(MAIL());
    u.keys(gap, 'j', 'j', 'l', 'b', 'e', 'Enter', 'Escape', 'e');
    u.rest();
    expect([u.box(), u.did()]).toEqual(['5 Alpha, 4 Beta, (3 Beta), 2, 1 Alpha', ['+Beta 3', 'archive 3']]);
    u.clean();
  });

  it.each(GAPS)('on ticked rows, %ims from key to key: on these and no other, in one go', (gap) => {
    const u = user(MAIL());
    u.keys(gap, 'x', 'j', 'j', 'x', 'j', 'l', 'b', 'e', 'Enter', 'Escape');
    u.rest();
    expect([u.box(), u.did()]).toEqual(['5 Alpha+Beta, 4 Beta, 3 Beta, 2, 1 Alpha', ['+Beta 5 3']]);
    // One z takes it off both, and 5 keeps the label it had.
    u.keys(gap, 'z');
    u.rest();
    expect(u.box()).toBe('5 Alpha, 4 Beta, 3, 2, 1 Alpha');
    u.clean();
  });

  it.each([false, true])('on the email being read (our list beside it: %s): Gmail does not hear the l, and e after it archives that email', (split) => {
    for (const gap of [0, 40, 400]) {
      for (const back of [false, true]) {
        const at = `${gap}ms, ${back ? 'z z' : 'no z'}`;
        const u = user(MAIL(), { split });
        u.keys(50, 'j', 'j', 'Enter');
        u.pass(3_000);
        expect([at, u.w.gmail.opened, u.keys(gap, 'l', 'b', 'e', 'Enter', 'Escape').includes(true)]).toEqual([at, t(3), false]);
        expect([at, u.w.app.core.view.open]).toEqual([at, t(3)]);
        u.keys(gap, 'e');
        expect([at, u.w.app.core.rows().includes(t(3)), u.w.app.core.view.open]).toEqual([at, false, split ? t(2) : null]);
        if (back) u.keys(gap, 'z', 'z');
        u.pass(4_000);
        // (Beside our list the next email is up by now. What Gmail has yet to be told of the one before waits until that is left.)
        if (split) u.keys(0, 'Escape');
        u.rest();
        expect([at, u.box(), u.told()]).toEqual([at, back ? '5 Alpha, 4 Beta, 3, 2, 1 Alpha' : '5 Alpha, 4 Beta, (3 Beta), 2, 1 Alpha', []]);
        u.clean();
      }
    }
  });

  it('a key that comes while the focus is not in its box is the picker\'s all the same: e is typed there, and archives nothing', () => {
    const u = user(MAIL());
    u.keys(20, 'j', 'j', 'l');
    const box = u.picker()!.shadowRoot!.activeElement as HTMLInputElement;
    box.blur();
    expect(u.keys(20, 'e')).toEqual([false]);
    expect([box.value, u.w.app.core.rows().length, !!u.picker()]).toEqual(['e', 5, true]);
    u.keys(20, 'Escape');
    u.rest();
    expect([u.box(), u.did()]).toEqual(['5 Alpha, 4 Beta, 3, 2, 1 Alpha', []]);
    u.clean();
  });

  it('on, off and on again as fast as it can be typed, and several labels one after the other', () => {
    const u = user(MAIL());
    u.keys(0, 'j', 'j', 'l', 'b', 'e', 'Enter', 'Enter', 'Enter', 'a', 'l', 'p', 'Enter', 'Escape');
    u.rest();
    expect(u.box()).toBe('5 Alpha, 4 Beta, 3 Beta+Alpha, 2, 1 Alpha');
    u.keys(0, 'l', 'a', 'l', 'p', 'Enter', 'Enter', 'Enter', 'Escape', 'j', 'l', 'b', 'e', 'Enter', 'Escape');
    u.rest();
    expect([u.box(), u.told()]).toEqual(['5 Alpha, 4 Beta, 3 Beta, 2 Beta, 1 Alpha', []]);
    u.clean();
  });

  it("a label no mail of the inbox has is known from Gmail's list, also when the picker was closed before that came", () => {
    for (const gap of [0, 200]) {
      const u = user(MAIL());
      u.w.gmail.labels = ['Projects/Atlas'];
      u.keys(gap, 'j', 'j', 'l', 'a', 't', 'l', 'Enter', 'Escape', 'j');
      u.rest();
      expect([gap, u.box()]).toEqual([gap, '5 Alpha, 4 Beta, 3 Projects/Atlas, 2, 1 Alpha']);
      u.clean();
    }
  });

  it('with the keys in the panel it is about the row under the cursor; in a bundle its own label goes last, as the picker closes', () => {
    const u = user(MAIL());
    u.keys(20, 'ArrowLeft', 'j', 'j');
    u.pass(1_000);
    expect(u.w.app.core.view.key).toBe('label:Alpha');
    u.keys(20, 'l', 'a', 'l', 'p', 'Enter');
    u.pass(3_000);
    expect(u.w.app.core.rows()).toEqual([t(5), t(1)]);
    u.keys(20, 'Escape');
    u.rest();
    expect([u.box(), u.w.app.core.rows()]).toEqual(['5, 4 Beta, 3, 2, 1 Alpha', [t(1)]]);
    u.clean();
  });

  it('with the keys in the panel the row it is about is marked for as long as the picker is open, and the keys are the panel\'s again after it', () => {
    const u = user(MAIL());
    const marks = () => [
      u.doc.querySelector('#tidings-list tr.btb')?.getAttribute('data-tidings-row') ?? null,
      !!u.doc.getElementById('tidings-panel')!.shadowRoot!.querySelector('.panel.focused'),
      !!u.picker(),
    ];
    u.keys(20, 'j', 'j', 'ArrowLeft');
    expect(marks()).toEqual([null, true, false]);
    u.keys(20, 'l');
    expect(marks()).toEqual([t(3), false, true]);
    u.keys(20, 'b', 'e', 'Enter');
    expect(marks()).toEqual([t(3), false, true]);
    u.keys(20, 'Escape');
    expect(marks()).toEqual([null, true, false]);
    // (From the whole inbox down to Home, and on.)
    u.keys(20, 'j', 'j');
    expect(u.w.app.core.view.key).toBe('label:Alpha');
    u.rest();
    expect(u.box()).toBe('5 Alpha, 4 Beta, 3 Beta, 2, 1 Alpha');
    u.clean();
  });

  it('with the keys in the panel and no row in our list nothing happens, and Gmail does not hear of it', () => {
    const u = user(MAIL().filter((f) => f.id !== t(4)), { settings: { pinned: ['Beta'] } });
    u.keys(20, 'ArrowLeft');
    for (let i = 0; i < 6 && u.w.app.core.view.key !== 'label:Beta'; i++) u.keys(20, 'j');
    expect([u.w.app.core.view.key, u.w.app.core.rows(), u.keys(20, 'l'), u.picker(), u.w.app.core.view.zone]).toEqual(['label:Beta', [], [false], null, 'panel']);
    u.clean();
  });

  it("one of Gmail's categories: the mail moves there, and no bundle is made of it", () => {
    const u = user(MAIL());
    u.w.gmail.category.set(t(3), 'Forums');
    u.keys(20, 'j', 'j', 'l');
    u.pass(400);
    const on = () => [...u.picker()!.shadowRoot!.querySelectorAll('[aria-checked="true"]')].map((e) => e.getAttribute('data-label'));
    expect(on()).toEqual(['Forums']);
    u.keys(20, 's', 'o', 'c', 'Enter');
    u.keys(20, 'ArrowLeft');
    expect(on()).toEqual(['Social']);
    u.keys(20, 'Escape');
    u.rest();
    expect([u.w.gmail.category.get(t(3)), u.box(), u.w.app.core.bundles().map((b) => b.name), u.told()]).toEqual(['Social', '5 Alpha, 4 Beta, 3, 2, 1 Alpha', ['Home', 'Alpha', 'Beta', 'No label'], []]);
    u.clean();
  });

  it('turned off on the options page, l does nothing in our list, and with an email up it is Gmail\'s', () => {
    const u = user(MAIL(), { prefs: { keysOff: ['label'] } });
    expect([u.keys(20, 'l'), u.picker()]).toEqual([[false], null]);
    u.keys(20, 'Enter');
    u.pass(3_000);
    expect([u.keys(20, 'l'), u.picker()]).toEqual([[true], null]);
    u.clean();
  });

  it('a label that is gone from Gmail: the row is as it was, and the user is told', () => {
    const u = user(MAIL());
    u.keys(20, 'j', 'j', 'l', 'b', 'e');
    for (const [id, f] of u.w.gmail.box) u.w.gmail.box.set(id, { ...f, labels: f.labels.filter((l) => l !== 'Beta') });
    u.w.gmail.labels = ['Alpha'];
    u.keys(0, 'Enter', 'Escape');
    expect(u.w.app.core.facts(t(3))!.labels).toEqual(['Beta']);
    u.rest();
    expect([u.told(), u.w.app.core.facts(t(3))!.labels, u.did()]).toEqual([["Couldn't add the label Beta to the conversation."], [], []]);
    u.clean();
  });

  it("the user's own menu, opened with Gmail's button on the email: seen as ever", () => {
    const u = user(MAIL());
    u.keys(20, 'Enter');
    u.pass(3_000);
    const b = readerLabels(u.doc)!;
    const win = u.doc.defaultView!;
    b.dispatchEvent(new win.Event('pointerdown', { bubbles: true }));
    for (const type of ['mousedown', 'mouseup']) b.dispatchEvent(new win.MouseEvent(type, { bubbles: true }));
    u.w.sched.advance(60);
    expect(sightOf(labelMenu(u.doc)!)).toBe('visible');
    u.w.dispose();
  });

  it('whatever habits Gmail has: what was asked for is what it has in the end, on that mail and no other', () => {
    let ignored = 0;
    for (let seed = 1; seed <= 25; seed++) {
      const u = user(MAIL(), { seed, split: seed % 2 === 0, quirks: { lateMenu: 0.3, oldMenu: 0.5, menuBack: 0.4, stuckMenu: 0.3, losesTicks: 0.6, unticked: 0.1, slowBar: 0.4, noNotice: 0.1, dropped: 0.05 } });
      const gap = GAPS[seed % GAPS.length]!;
      u.keys(gap, 'j', 'j', 'l', 'b', 'e', 'Enter', 'Escape', 'j', 'l', 'a', 'l', 'p', 'Enter', 'Escape', 'e');
      u.rest();
      u.pass(20_000);
      // (What Gmail ignores twice is not asked of it a third time: the user is told.)
      const lost = (what: string) => u.w.gmail.ignored.filter((d) => (d.op.type === 'label' ? d.op.label : d.op.type) === what).length > 1;
      const said = { Beta: "Couldn't add the label Beta to the conversation.", Alpha: "Couldn't add the label Alpha to the conversation.", archive: "Couldn't archive the conversation." };
      const words = Object.entries(said).flatMap(([what, says]) => (lost(what) ? [says] : []));
      ignored += words.length;
      const two = `2${lost('Alpha') ? '' : ' Alpha'}`;
      expect([seed, u.box(), u.told().sort()]).toEqual([seed, `5 Alpha, 4 Beta, 3${lost('Beta') ? '' : ' Beta'}, ${lost('archive') ? two : `(${two})`}, 1 Alpha`, words.sort()]);
      u.clean();
    }
    expect(ignored).toBeLessThan(3);
  }, 60_000);
});

describe('a label Gmail does not take', () => {
  it.each([false, true])('is on in the picker, opened again on that mail, for as long as it is tried, and off from the moment the user is told that nothing came of it (on the email being read: %s)', (reading) => {
    for (const nothing of ['its Labels button', 'the label in its menu']) {
      const u = user(MAIL());
      u.keys(50, 'j', 'j', ...(reading ? ['Enter'] : []));
      u.pass(3_000);
      if (nothing === 'its Labels button') u.doc.addEventListener('mousedown', (e) => void ((e.target as Element).closest('.mw') && e.stopImmediatePropagation()), true);
      else u.w.gmail.quirks.dropped = 1;
      u.keys(20, 'l', 'b', 'e', 'Enter', 'Escape', 'l');
      const beta = () => u.picker()!.shadowRoot!.querySelector('[data-label="Beta"]')!.getAttribute('aria-checked');
      const said: string[] = [];
      for (let ms = 0; ms < 14_000; ms += 20) {
        u.pass(20);
        const now = `${beta()}, told: ${u.told().length}`;
        if (said.at(-1) !== now) said.push(now);
      }
      expect([nothing, said, u.told()]).toEqual([nothing, ['true, told: 0', 'false, told: 1'], ["Couldn't add the label Beta to the conversation."]]);
      u.keys(20, 'Escape');
      u.pass(500);
      u.keys(20, 'l');
      u.pass(300);
      expect([nothing, beta(), u.w.app.core.facts(t(3))!.labels, u.w.gmail.opened]).toEqual([nothing, 'false', [], reading ? t(3) : null]);
      u.keys(20, 'Escape', 'Escape');
      u.rest();
      expect([nothing, u.box()]).toEqual([nothing, '5 Alpha, 4 Beta, 3, 2, 1 Alpha']);
      u.clean();
    }
  }, 30_000);
});

describe('Gmail is told of a label at once, and once. Its menu comes back by itself after the first time it was closed, and that is no hindrance', () => {
  const BETA = ['l', 'b', 'e', 'Enter'];
  const ALPHA = ['l', 'a', 'l', 'p', 'Enter'];
  /** The user picks a label, `gap` ms from key to key. How often Gmail's Labels button was pressed for all of it, and what Gmail was told: within 150 ms of the Enter, or it says how late. */
  const picked = (u: ReturnType<typeof user>, gap: number, ...keys: string[]) => {
    let presses = 0;
    const press = (e: Event): void => void ((e.target as Element).closest('.mw') && presses++);
    u.doc.addEventListener('mousedown', press, true);
    const had = u.did().length;
    u.keys(gap, ...keys.slice(0, -1));
    u.keys(0, keys.at(-1)!);
    let ms = 0;
    for (; u.did().length === had && ms < 5_000; ms += 5) u.pass(5);
    u.pass(1_000);
    u.doc.removeEventListener('mousedown', press, true);
    return [ms <= 150 ? 'at once' : `after ${ms}ms`, presses, ...u.did().slice(had)];
  };
  /** This email comes up, and the user has seen it for a moment. */
  const comesUp = (u: ReturnType<typeof user>, n: number): void => {
    for (let ms = 0; u.w.app.runner.showing() !== t(n) && ms < 5_000; ms += 5) u.pass(5);
    u.pass(200);
  };
  /** Every scene at several paces, and with Gmail quicker and slower over its menu. */
  const each = (paces: number[], scene: (u: ReturnType<typeof user>, gap: number, at: string) => void): void => {
    for (const gap of paces) {
      for (let seed = 1; seed <= 6; seed++) {
        const u = user(MAIL(), { seed });
        // (Its notice comes as soon as on real Gmail. The next change waits for that one: answers.ts.)
        u.w.gmail.noticeMs = [130, 400];
        scene(u, gap, `${gap}ms from key to key, seed ${seed}`);
        u.keys(50, 'Escape', 'Escape');
        u.rest();
        expect(u.told()).toEqual([]);
        u.clean();
      }
    }
  };

  it('the first label after a load, in the list, and the one after it on other mail', () => {
    each([60, 120, 300], (u, gap, at) => {
      u.keys(50, 'j', 'j');
      // (One press to read the labels as the picker opens, one for the label.)
      expect([at, picked(u, gap, ...BETA)]).toEqual([at, ['at once', 2, '+Beta 3']]);
      u.keys(gap, 'Escape', 'j');
      expect([at, picked(u, gap, ...ALPHA)]).toEqual([at, ['at once', 2, '+Alpha 2']]);
    });
  }, 30_000);

  it('the first label in an email just opened, and the first in the next email', () => {
    each([60, 120, 300], (u, gap, at) => {
      u.keys(50, 'j', 'j', 'Enter');
      comesUp(u, 3);
      expect([at, picked(u, gap, ...BETA)]).toEqual([at, ['at once', 2, '+Beta 3']]);
      u.keys(gap, 'Escape', 'j');
      comesUp(u, 2);
      expect([at, u.w.gmail.opened, picked(u, gap, ...ALPHA)]).toEqual([at, t(2), ['at once', 2, '+Alpha 2']]);
    });
  }, 30_000);

  it.each([false, true])('two labels one after the other on the same mail, in one picker (on the email being read: %s)', (reading) => {
    each([60, 300], (u, gap, at) => {
      u.keys(50, 'j', 'j');
      if (reading) {
        u.keys(50, 'Enter');
        comesUp(u, 3);
      }
      expect([at, picked(u, gap, ...BETA)]).toEqual([at, ['at once', 2, '+Beta 3']]);
      expect([at, picked(u, gap, ...ALPHA.slice(1))]).toEqual([at, ['at once', 1, '+Alpha 3']]);
    });
  }, 30_000);

  it('l, Esc, l, Enter: the first label there is', () => {
    each([60, 120, 300], (u, gap, at) => {
      u.keys(50, 'j', 'j');
      u.keys(gap, 'l', 'Escape');
      const [when, presses, ...did] = picked(u, gap, 'l', 'Enter');
      expect([at, when, Number(presses) <= 2, did]).toEqual([at, 'at once', true, ['+Alpha 3']]);
    });
  }, 30_000);

  it('a label right after e of other mail: the row below has it', () => {
    each([120, 300], (u, gap, at) => {
      u.keys(gap, 'j', 'e');
      const had = u.did().length;
      const [when, presses, ...did] = picked(u, gap, ...BETA);
      expect([at, when, presses, [...u.did().slice(0, had), ...did]]).toEqual([at, 'at once', 2, ['archive 4', '+Beta 3']]);
    });
  }, 30_000);
});

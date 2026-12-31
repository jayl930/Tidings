/**
 * Our own notice in Gmail's notice area: how it stands beside Gmail's own,
 * that nobody takes it for Gmail's, and that the engine says when Gmail's
 * own comes.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import type { PortEvent } from '../core/port';
import { INBOX, type ThreadId } from '../core/types';
import { NO_QUIRKS } from '../fakepage/page';
import { TestPage } from '../fakepage/testPage';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { PANEL, RAIL_W } from './column';
import { notice, OUR_NOTICE, undoLink } from './dom';
import { GmailPort, HEARD_MS, LOOK_MS } from './gmailPort';
import { tap } from './press';
import { hideNotice, HUSHED, installNotice, isNewNotice, NOTICED, noticeCss, noticeUp, showNotice } from './notice';

const t = (n: number): ThreadId => 'thread-f:' + n;

/** The engine alone on the page, its inbox read. */
function bare(seed = 1) {
  const sched = new Sched();
  const gmail = new TestPage(sched, rng(seed), { ...NO_QUIRKS, bySelf: 0 }, DEFAULT_GROUPING);
  for (const n of [4, 3, 2, 1]) {
    gmail.box.set(t(n), mail(t(n)));
    gmail.order.push(t(n));
  }
  const said: PortEvent[] = [];
  let stamp = 0;
  const engine = new GmailPort(gmail.env, (ev) => said.push(ev), () => ++stamp);
  gmail.start();
  engine.start();
  engine.read(INBOX, ++stamp);
  sched.drain();
  const until = (is: () => boolean): void => {
    for (let ms = 0; !is(); ms += 5) {
      if (ms > 60_000) throw new Error('it never came to that');
      sched.advance(5);
    }
  };
  return { sched, gmail, doc: gmail.doc, engine, said, until, end: () => (engine.stop(), gmail.dispose()) };
}
const ours = (doc: Document): HTMLElement[] => [...doc.querySelectorAll<HTMLElement>(`[${OUR_NOTICE}]`)];

describe('our notice', () => {
  it("stands right after Gmail's own element, once, a new element each time, and Gmail's is not touched", () => {
    const { doc, end } = bare();
    const gmails = doc.querySelector('div.b8.UC')!;
    const was = gmails.outerHTML;
    showNotice(doc, 'One.');
    const [first] = ours(doc);
    showNotice(doc, 'Two <b>.');
    expect(ours(doc).map((el) => el.textContent)).toEqual(['Two <b>.']);
    expect(ours(doc)[0]).not.toBe(first);
    expect(gmails.nextElementSibling).toBe(ours(doc)[0]);
    expect(doc.documentElement.hasAttribute(NOTICED)).toBe(true);
    hideNotice(doc);
    expect(doc.documentElement.hasAttribute(NOTICED)).toBe(false);
    expect(ours(doc)).toEqual([]);
    expect(gmails.outerHTML).toBe(was);
    end();
  });

  it("is never read as Gmail's notice, nor as an offer of Undo, with Gmail's own up or not", () => {
    const { doc, end } = bare();
    showNotice(doc, 'Ours.');
    expect([notice(doc), noticeUp(doc), undoLink(doc)]).toEqual([null, null, null]);
    // (Whatever a copy of Gmail's may come to hold.)
    const link = doc.createElement('span');
    link.id = 'link_undo';
    ours(doc)[0]!.append(link);
    expect(undoLink(doc)).toBeNull();
    link.remove();
    const gmails = doc.querySelector('div.b8.UC')!;
    gmails.classList.add('bAp');
    expect(notice(doc)).toBe(gmails);
    end();
  });

  it('is said also where Gmail has no notice element yet', () => {
    const { doc, end } = bare();
    doc.querySelector('div.b8.UC')!.remove();
    showNotice(doc, 'Ours.');
    expect(ours(doc).map((el) => [el.textContent, el.getAttribute('role'), el.getAttribute('aria-live')])).toEqual([['Ours.', 'alert', 'assertive']]);
    end();
  });

  it("keeps Gmail's out of sight in its place on the page, which moves up by a line without it, and takes no line for itself", () => {
    const css = noticeCss();
    // (Gmail's element is a line of the page above our list, live round 26. The browser's own word for it: e2e/v2-notice-room.mjs.)
    expect(css).not.toMatch(/[^-]display: none/);
    for (const theirs of [`html[${NOTICED}] div.b8.UC:not([${OUR_NOTICE}])`, `html[${HUSHED}] div.b8.UC:not([${OUR_NOTICE}])`]) expect(css).toContain(`${theirs}, ${theirs} * { visibility: hidden !important; }`);
    expect(css).toContain(`div.b8.UC[${OUR_NOTICE}] { position: absolute !important; }`);
  });

  it("has one style sheet with Gmail's, taken off again, and nothing of an earlier run of ours stays", () => {
    const { doc, end } = bare();
    showNotice(doc, 'Left behind.');
    installNotice(doc, () => {});
    const remove = installNotice(doc, () => {});
    expect(ours(doc)).toEqual([]);
    expect(doc.querySelectorAll('style#tidings-notice')).toHaveLength(1);
    remove();
    expect(doc.getElementById('tidings-notice')).toBeNull();
    // Both notices are moved by the panel's width as it stands, and not at all without a panel.
    const rules = noticeCss().trim().split('\n');
    expect(rules).toHaveLength(6);
    expect(rules[0]).toBe(`html[${PANEL}="wide"] .b8.bAp .vh { translate: var(--tidings-panel-w, 264px) 0; }`);
    expect(rules[1]).toBe(`html[${PANEL}="rail"] .b8.bAp .vh { translate: ${RAIL_W}px 0; }`);
    // Ours alone gets a shade from us under the pointer, the one Gmail's has.
    expect(rules[3]).toMatch(new RegExp(`^div\\.b8\\.UC\\[${OUR_NOTICE}\\] div\\.bBe:hover[^ ]*::before \\{ .*width: 40px; height: 40px; .*border-radius: 50%; background: rgba\\(255, 255, 255, 0\\.08\\);`));
    end();
  });
});

describe("the notice's own button", () => {
  /** Ours is up, its button has the focus, and what the page hears of clicks and keys is noted, as is each time the button says it was pressed. */
  function shown() {
    const b = bare();
    const { doc } = b;
    const heard: string[] = [];
    let closed = 0;
    const remove = installNotice(doc, () => (closed++, hideNotice(doc)));
    // (Listening after ours, on the window: as early as anyone else can.)
    for (const type of ['click', 'keydown', 'keypress', 'keyup']) doc.defaultView!.addEventListener(type, (e) => void heard.push(e.type), true);
    showNotice(doc, 'Ours.');
    const close = (): HTMLElement => ours(doc)[0]!.querySelector<HTMLElement>('div.vh > div.bBe')!;
    const send = (at: Element, type: string, key: string, more: object = {}): boolean => {
      const win = doc.defaultView!;
      return at.dispatchEvent(new win.KeyboardEvent(type, { key, code: key === ' ' ? 'Space' : key, bubbles: true, cancelable: true, ...more }) as unknown as Event);
    };
    return { ...b, heard, closed: () => closed, remove, close, send };
  }

  it("is built as Gmail's, after the words, and showing the notice leaves the focus where it was", () => {
    const { doc, end } = bare();
    const field = doc.createElement('input');
    doc.body.append(field);
    field.focus();
    showNotice(doc, 'Ours.');
    expect(doc.activeElement).toBe(field);
    expect(ours(doc)[0]!.getAttribute('aria-atomic')).toBe('true');
    expect(ours(doc)[0]!.querySelector('div.vh')!.innerHTML).toBe(
      '<span class="aT"><span class="bAq">Ours.</span></span><div class="bBe" tabindex="0" role="button" aria-label="Close"><div class="bBf"></div></div>',
    );
    end();
  });

  it('is pressed by a click, on its cross as well, and nobody else hears of that click', () => {
    const s = shown();
    tap(s.close().firstElementChild!);
    expect([s.closed(), s.heard, ours(s.doc)]).toEqual([1, [], []]);
    // A click on the words is nothing.
    showNotice(s.doc, 'Ours.');
    tap(ours(s.doc)[0]!.querySelector('.bAq')!);
    expect([s.closed(), s.heard]).toEqual([1, ['click']]);
    s.end();
  });

  it('is pressed by Enter and by Space, once however long the key is held, and nothing of that key goes on to the page', () => {
    for (const key of ['Enter', ' ']) {
      const s = shown();
      expect(s.send(s.close(), 'keydown', key), key).toBe(false);
      // (The button is gone with the notice: the rest of the key comes to the page.)
      for (const [type, more] of [['keypress', {}], ['keydown', { repeat: true }], ['keyup', {}]] as const) s.send(s.doc.body, type, key, more);
      expect([s.closed(), s.heard, ours(s.doc)], key).toEqual([1, [], []]);
      // The next time the key goes down it is the page's again.
      for (const type of ['keydown', 'keyup']) s.send(s.doc.body, type, key);
      expect([s.closed(), s.heard], key).toEqual([1, ['keydown', 'keyup']]);
      s.end();
    }
  });

  it('takes no other key, none held with Ctrl, none pressed elsewhere', () => {
    const s = shown();
    s.send(s.close(), 'keydown', 'e');
    s.send(s.close(), 'keydown', 'Enter', { ctrlKey: true });
    s.send(s.doc.body, 'keydown', 'Enter');
    expect([s.closed(), s.heard.length]).toEqual([0, 3]);
    s.end();
  });

  it("is not Gmail's: a click on that one is Gmail's to hear, and nothing is listened for once ours is taken off the page", () => {
    const s = shown();
    s.gmail.cmd = 7;
    s.engine.act(7, { type: 'archive' }, [t(2)], 9);
    s.until(() => !!notice(s.doc));
    tap(notice(s.doc)!.querySelector('div.bBe')!);
    expect([s.closed(), s.heard, notice(s.doc)]).toEqual([0, ['click', 'click'], null]);
    s.remove();
    showNotice(s.doc, 'Ours.');
    tap(s.close());
    s.send(s.close(), 'keydown', 'Enter');
    expect(s.closed()).toBe(0);
    s.end();
  });
});

describe("Gmail's notice in its own markup", () => {
  it('is read with its Undo, then without, each one new, and as gone when it is closed', () => {
    const b = bare();
    const none = noticeUp(b.doc);
    expect(none).toBeNull();
    expect(b.doc.querySelector('div.b8.UC')!.getAttribute('style')).toBe('position: relative; top: -10000px;');
    b.gmail.cmd = 7;
    b.engine.act(7, { type: 'archive' }, [t(2)], 9);
    b.until(() => b.said.some((ev) => ev.type === 'acked' && ev.undo));
    const el = notice(b.doc)!;
    expect(el.outerHTML).toBe(
      '<div class="b8 UC bAp" aria-live="assertive" aria-atomic="true" role="alert" style=""><div class="J-J5-Ji"><div class="UD"></div><div class="vh"><span class="aT"><span class="bAq">Conversation archived.</span><span class="bAo">&nbsp;&nbsp;<span class="ag a8k" id="link_undo" tabindex="0" role="link" idlink="" aria-label="Undo link">Undo</span></span></span><div tabindex="0" role="button" class="bBe" aria-label="Close"><div class="bBf"></div></div></div><div class="UB"></div></div></div>',
    );
    const first = noticeUp(b.doc);
    expect(first).toEqual({ el: el.querySelector('span.aT'), words: 'Conversation archived.\u00a0\u00a0Undo' });
    expect(undoLink(b.doc)).toBe(el.querySelector('span.bAo > span'));
    expect([isNewNotice(none, first), isNewNotice(first, noticeUp(b.doc))]).toEqual([true, false]);
    // Its Undo is pressed: "Action undone.", with the button and no Undo.
    b.gmail.cmd = 8;
    b.engine.undo(8, 7);
    b.until(() => b.said.some((ev) => ev.type === 'acked' && ev.cmd === 8));
    b.until(() => noticeUp(b.doc)!.el !== first!.el);
    const second = noticeUp(b.doc);
    expect([second!.words, isNewNotice(first, second), undoLink(b.doc)]).toEqual(['Action undone.', true, null]);
    expect(el.querySelectorAll('div.vh > div.bBe')).toHaveLength(1);
    tap(el.querySelector('div.bBe')!);
    expect([notice(b.doc), noticeUp(b.doc), isNewNotice(second, noticeUp(b.doc))]).toEqual([null, null, false]);
    b.end();
  });
});

describe('the engine, with our notice up', () => {
  it("does not take ours for Gmail's answer to an Undo it pressed: with Gmail's own gone and nothing done, Gmail said nothing", () => {
    let alone = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const b = bare(seed);
      b.gmail.cmd = 7;
      b.engine.act(7, { type: 'archive' }, [t(2)], 9);
      b.until(() => b.said.some((ev) => ev.type === 'acked' && ev.undo));
      // Near the end of the time Gmail's notice is up, its Undo is pressed, and the press is not taken.
      b.sched.advance(7600);
      b.gmail.quirks = { ...b.gmail.quirks, dropped: 1 };
      b.engine.showNotice('Ours.');
      b.gmail.cmd = 8;
      b.engine.undo(8, 7);
      b.sched.advance(HEARD_MS - LOOK_MS);
      if (!notice(b.doc)) alone++;
      b.sched.advance(2 * LOOK_MS);
      expect(b.said.filter((ev) => 'cmd' in ev && ev.cmd === 8).map((ev) => ev.type), `seed ${seed}`).toEqual(['told', 'slow', 'silent']);
      b.end();
    }
    // (In some of the runs ours stood alone while the answer was waited for.)
    expect(alone).toBeGreaterThan(3);
  });

  it("presses Gmail's own Undo behind it", () => {
    for (let seed = 1; seed <= 6; seed++) {
      const b = bare(seed);
      b.gmail.cmd = 7;
      b.engine.act(7, { type: 'archive' }, [t(2)], 9);
      b.until(() => b.said.some((ev) => ev.type === 'acked' && ev.undo));
      b.engine.showNotice('Ours.');
      b.gmail.cmd = 8;
      b.engine.undo(8, 7);
      b.sched.advance(HEARD_MS);
      expect(b.gmail.did.map((d) => d.op.type), `seed ${seed}`).toEqual(['archive', 'inbox']);
      b.end();
    }
  });

  it("says once when a notice of Gmail's own comes, not for the one that was up before ours, nor for ours", () => {
    for (let seed = 1; seed <= 6; seed++) {
      const b = bare(seed);
      let came = 0;
      b.engine.act(7, { type: 'archive' }, [t(2)], 9);
      b.until(() => !!notice(b.doc));
      b.engine.onNotice = () => void came++;
      b.engine.showNotice('Ours.');
      b.sched.advance(3000);
      expect(came, `seed ${seed}`).toBe(0);
      // Another one of Gmail's in its place, with the very same words.
      const old = notice(b.doc)!.querySelector('.aT');
      b.engine.act(8, { type: 'archive' }, [t(3)], 9);
      b.until(() => !!notice(b.doc) && notice(b.doc)!.querySelector('.aT') !== old);
      b.sched.advance(LOOK_MS);
      expect(came, `seed ${seed}`).toBe(1);
      b.sched.advance(1000);
      expect(came, `seed ${seed}`).toBe(1);
      b.end();
    }
  });

  it('stops looking for it once ours is gone: nothing goes on without end', () => {
    const b = bare();
    b.engine.showNotice('Ours.');
    b.sched.advance(1000);
    expect(b.sched.pending()).toBeGreaterThan(0);
    b.engine.hideNotice();
    b.sched.drain(100);
    expect(ours(b.doc)).toEqual([]);
    b.end();
  });
});

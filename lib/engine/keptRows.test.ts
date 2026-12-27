/**
 * What Gmail's rows say is kept as it was read (keptRows.ts): one mail that
 * changed costs one row read, and nothing that changed is missed for it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ThreadId } from '../core/types';
import { pageWorld } from '../fakepage/world';
import { mail } from '../sim/world';
import { mainView, readRows, systemNames, wordsOf } from './dom';

const t = (n: number): ThreadId => 'thread-f:' + n;
const MANY = 60;
const box = (n = MANY) => Array.from({ length: n }, (_, i) => mail(t(1000 + n - i), i % 3 ? ['A'] : [], { subject: `Mail ${i}` }));

/** A tab whose inbox was read, and nothing is on its way. */
function settled(n = MANY) {
  const w = pageWorld(box(n));
  w.sched.drain();
  return w;
}
type World = ReturnType<typeof settled>;

/** How often a row is read from here on: each reading asks it for its ids, once. */
function reads(w: World): () => number {
  const { prototype } = w.gmail.doc.defaultView!.Element;
  const asked = vi.spyOn(prototype, 'querySelector');
  return () => asked.mock.calls.filter(([what]) => what === '[data-thread-id][data-legacy-thread-id]').length;
}

afterEach(() => vi.restoreAllMocks());

describe('one mail that changes costs the reading of one row', () => {
  /** (Its row is ticked and unticked for some of these, drawn anew, marked: each time it is read again.) */
  const FEW = 10;
  const ways: [string, (w: World) => void, number][] = [
    // (After a label Gmail draws its whole list anew, once: those are other rows.)
    ['a label', (w) => w.core.act({ type: 'label', label: 'A', on: true }), MANY + FEW],
    ['a star', (w) => w.core.act({ type: 'star', on: true }), FEW],
    ['read', (w) => w.core.act({ type: 'read', on: true }), FEW],
    ['archived', (w) => w.core.act({ type: 'archive' }), FEW],
  ];
  it.each(ways)('%s', (_, does, most) => {
    const w = settled();
    // (One without a label.)
    w.core.move(6);
    w.sched.drain();
    const count = reads(w);
    does(w);
    w.sched.drain();
    expect(w.core.failures()).toEqual([]);
    expect(w.gmail.did).toHaveLength(1);
    expect(count()).toBeLessThanOrEqual(most);
    w.dispose();
  });

  it('and one that comes in', () => {
    const w = settled();
    const count = reads(w);
    w.gmail.arrive(mail(t(5000), ['A']));
    w.sched.drain();
    expect(w.core.rows()[0]).toBe(t(5000));
    expect(count()).toBeLessThanOrEqual(FEW);
    w.dispose();
  });
});

describe('what changed is read, also before anyone was told of it', () => {
  const at = (w: World) => {
    const view = mainView(w.gmail.doc)!;
    const rows = () => readRows(view, systemNames(w.gmail.doc));
    return { view, rows, tr: rows()[2]!.el, says: () => rows()[2]!.facts };
  };
  const ways: [string, (tr: HTMLElement) => void, Record<string, unknown>][] = [
    ['its class', (tr) => void tr.classList.replace('zE', 'yO'), { unread: false }],
    ['the class of something in it', (tr) => void (tr.querySelector('td.apU span.T-KT')!.className = 'T-KT T-KT-Jp'), { starred: true }],
    ['its text', (tr) => void (tr.querySelector('.bog > span')!.textContent = 'Another'), { subject: 'Another' }],
    ['the words of a text in it', (tr) => {
      const all = tr.ownerDocument.createTreeWalker(tr.querySelector('.bog')!, 4);
      (all.nextNode() as Text).data = 'In place';
    }, { subject: 'In place' }],
    ['something that went from it', (tr) => tr.querySelectorAll('.at[title]').forEach((c) => c.remove()), { labels: [] }],
  ];
  it.each(ways)('%s', (_, does, is) => {
    const w = settled(6);
    const { tr, says } = at(w);
    const [was, words] = [says(), wordsOf(tr)];
    expect(says()).toBe(was);
    does(tr);
    expect(says()).toMatchObject(is);
    if ('subject' in is) expect(wordsOf(tr)).not.toBe(words);
    w.dispose();
  });

  it('its words, where nothing else of it was asked for since', () => {
    const w = settled(6);
    const { tr } = at(w);
    const words = wordsOf(tr);
    expect(wordsOf(tr)).toBe(words);
    tr.querySelector('.bog > span')!.textContent = 'Another';
    expect(wordsOf(tr)).not.toBe(words);
    w.dispose();
  });

  it('a list that was out of the page, and changed there', () => {
    const w = settled(6);
    const { view, tr, says } = at(w);
    const place = view.parentElement!;
    expect(says().unread).toBe(true);
    view.remove();
    // (Someone reads meanwhile: that it went is told by then.)
    readRows(place, systemNames(w.gmail.doc));
    tr.classList.replace('zE', 'yO');
    place.append(view);
    expect(says().unread).toBe(false);
    w.dispose();
  });

  it("a name of one of Gmail's own folders: a chip with that name is no label", () => {
    const w = settled(6);
    const { says } = at(w);
    expect(says().labels).toEqual(['A']);
    const link = w.gmail.doc.createElement('a');
    link.className = 'J-Ke';
    link.setAttribute('href', 'https://mail.google.com/mail/u/0/#starred');
    link.textContent = 'A';
    w.gmail.doc.body.append(link);
    expect(says().labels).toEqual([]);
    w.dispose();
  });

  it('and whoever watches is told all the same', () => {
    const w = settled(6);
    const { tr, says } = at(w);
    const id = says().id;
    tr.classList.replace('zE', 'yO');
    expect(says().unread).toBe(false);
    w.gmail['touch'](tr);
    w.sched.advance(5);
    expect(w.core.facts(id)?.unread).toBe(false);
    w.dispose();
  });
});

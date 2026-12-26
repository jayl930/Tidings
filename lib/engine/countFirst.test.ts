/**
 * Gmail's count over the inbox goes down a moment before the row it was told
 * to take out goes (`stays`, inbox.ts). The full first page of an inbox with
 * one more on the next adds up to that count then, and was taken for the whole
 * inbox. Random use ("1026,paged,reload"): the user cleared a bundle before
 * the inbox was read, that moment counted as the end of the reading, and the
 * rest of the bundle, a moment later on the page, stayed in the inbox.
 */
import { describe, expect, it } from 'vitest';
import { labelView, type ThreadId } from '../core/types';
import { pageWorld } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const BOX = [mail(t(4), []), mail(t(3), ['A']), mail(t(2), []), mail(t(1), ['A'])];

/** Four in the inbox, three to a page. The bundle A is cleared with one of its two known, and Gmail's count is a moment ahead of its rows. */
function ahead() {
  const w = pageWorld(BOX, { page: 3 });
  w.core.remember(BOX.map(({ id, unread, labels, labelColors }) => ({ id, unread, labels, labelColors })));
  const until = (is: () => boolean): void => {
    for (let ms = 0; !is(); ms++) {
      if (ms > 60_000) throw new Error('it never came to that');
      w.sched.advance(1);
    }
  };
  until(() => w.core.rows().length === 3);
  w.core.show(labelView('A'), 'list');
  w.core.clear({ type: 'archive' });
  const cell = () => w.gmail.doc.querySelectorAll('span.Dj .ts')[2]!;
  until(() => w.gmail.did.length === 1);
  expect(w.gmail.doc.querySelectorAll('tr.zA')).toHaveLength(3);
  cell().textContent = '3';
  // (What a browser tells whoever watches the page.)
  w.gmail['touch'](cell());
  w.sched.advance(5);
  return { w, until };
}

describe("Gmail's count over the inbox, a moment ahead of its rows", () => {
  it('does not make a full first page the whole inbox while a row stands there that is about to go', () => {
    const { w } = ahead();
    expect(w.gmail.doc.querySelectorAll('tr.zA')).toHaveLength(3);
    expect([w.core.readThrough, w.said.some((ev) => ev.type === 'page' && ev.complete)]).toEqual([false, false]);
    w.dispose();
  });

  it('and all of a bundle goes that was cleared before the inbox was read', () => {
    const { w } = ahead();
    w.sched.drain();
    w.runner.refresh();
    w.sched.drain();
    expect(w.gmail.order.filter((id) => w.gmail.box.get(id)!.inbox)).toEqual([t(4), t(2)]);
    expect([w.core.readThrough, w.core.rows(labelView('A')), w.core.failures()]).toEqual([true, [], []]);
    w.dispose();
  });
});

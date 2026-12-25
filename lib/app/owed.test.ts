/**
 * Mail that was archived and is still being read when the tab is closed or
 * loaded anew: the next tab tells Gmail.
 */
import { describe, expect, it } from 'vitest';
import { Core } from '../core/core';
import { DEFAULT_PANEL } from '../core/panel';
import type { Runner } from '../core/runner';
import { byId, type Facts } from '../core/types';
import { STAGE } from '../engine/column';
import { gmailLongId } from '../fakepage/page';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { Owed, OWED_KEY } from './owed';

const t = (n: number): string => 'thread-f:' + n;
const MAILS: Facts[] = [mail(t(3), ['Work'], { starred: true }), mail(t(2), ['Work'], { starred: true }), mail(t(1))];

const tab = (o: AppWorldOptions = {}, mails = MAILS): AppWorld => appWorld(mails, { home: true, split: true, quirks: { bySelf: 0 }, ...o });
const store = (w: AppWorld): Storage => w.gmail.doc.defaultView!.localStorage;
const left = (w: AppWorld): string[] => (JSON.parse(store(w).getItem(`${OWED_KEY}:u0`) ?? '[]') as { id: string }[]).map(({ id }) => id);
const did = (w: AppWorld): string => w.gmail.did.map((d) => `${d.op.type} ${d.ids.join(' ')}`).join(', ');
function key(w: AppWorld, k: string): void {
  const { doc } = w.gmail;
  for (const type of ['keydown', 'keyup']) doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
}
/** 2 is up beside Home, and was archived with e: what the browser holds then. */
function archived(): AppWorld {
  const w = tab();
  w.sched.advance(10_000);
  w.app.core.open(t(2));
  w.sched.advance(3000);
  key(w, 'e');
  w.sched.advance(3000);
  expect([w.app.core.view.open, did(w), left(w)]).toEqual([t(2), '', [t(2)]]);
  return w;
}
/** The tab is gone without a word, and this is what the browser still has. */
function closed(): Record<string, string> {
  const w = archived();
  const kept = { [`${OWED_KEY}:u0`]: store(w).getItem(`${OWED_KEY}:u0`)! };
  w.dispose();
  return kept;
}

describe('mail that was archived while it is being read', () => {
  it('is nothing to be kept once Gmail has done it, or once it was taken back', () => {
    for (const [k, made] of [['Escape', `archive ${t(2)}`], ['z', '']] as const) {
      const w = archived();
      key(w, k);
      w.sched.advance(6000);
      expect([left(w), did(w)]).toEqual([[], made]);
      w.dispose();
    }
  });

  it('is archived by the next tab, once', () => {
    const w = tab({ stored: closed() });
    w.sched.advance(10_000);
    expect([did(w), left(w), w.app.core.rows('inbox')]).toEqual([`archive ${t(2)}`, [], [t(3), t(1)]]);
    w.gmail.arrive(MAILS[1]!);
    w.wake();
    w.sched.advance(20_000);
    expect([did(w), w.app.core.rows('inbox')]).toEqual([`archive ${t(2)}`, [t(2), t(3), t(1)]]);
    w.dispose();
  });

  it('is still written down in the next tab until Gmail has done it: that one may be loaded anew as well', () => {
    const w = tab({ stored: closed() });
    for (let ms = 0; ms < 10_000 && !did(w); ms += 20) {
      expect(left(w), `after ${ms}ms`).toEqual([t(2)]);
      w.sched.advance(20);
    }
    w.sched.advance(10_000);
    expect([did(w), left(w)]).toEqual([`archive ${t(2)}`, []]);
    w.dispose();
  });

  it('stays in the inbox when another message has come into it since', () => {
    const w = tab({ stored: closed() });
    w.gmail.bump(t(2));
    w.sched.advance(10_000);
    expect([did(w), left(w), w.app.core.rows('inbox')]).toEqual(['', [], [t(2), t(3), t(1)]]);
    w.dispose();
  });

  it('archived elsewhere meanwhile, is left alone also when it is in the inbox again later', () => {
    const w = tab({ stored: closed() }, [MAILS[0]!, MAILS[2]!]);
    w.sched.advance(10_000);
    expect([did(w), left(w)]).toEqual(['', []]);
    w.gmail.arrive(MAILS[1]!);
    w.wake();
    w.sched.advance(20_000);
    expect([did(w), w.app.core.rows('inbox')]).toEqual(['', [t(2), t(3), t(1)]]);
    w.dispose();
  });

  describe.each([
    ["on the first page of Gmail's list", 0],
    ['on a further page', 1],
  ])('and the next tab is opened on it, %s', (_, page) => {
    const again = (): AppWorld => {
      const w = tab({ stored: closed(), home: false, page, at: 'inbox/' + gmailLongId(t(2)) });
      w.sched.advance(10_000);
      return w;
    };
    const stage = (w: AppWorld): string | null => w.gmail.doc.documentElement.getAttribute(STAGE);

    it('it goes on being read beside our list, and is archived once it is left', () => {
      const w = again();
      expect([w.app.core.view.open, stage(w), w.gmail.onShow, did(w), left(w)]).toEqual([t(2), 'read-split', 'reader', '', [t(2)]]);
      w.sched.advance(60_000);
      expect([did(w), left(w), stage(w)]).toEqual(['', [t(2)], 'read-split']);
      key(w, 'Escape');
      w.sched.advance(20_000);
      expect([did(w), left(w), w.app.core.rows('inbox'), w.app.core.view.open]).toEqual([`archive ${t(2)}`, [], [t(3), t(1)], null]);
      w.dispose();
    });

    it('what the user does with it there is the later word: archived and brought back, it stays', () => {
      const w = again();
      key(w, 'e');
      w.sched.advance(3000);
      key(w, 'z');
      w.sched.advance(10_000);
      key(w, 'Escape');
      w.sched.advance(20_000);
      expect([w.gmail.box.get(t(2))!.inbox, left(w)]).toEqual([true, []]);
      w.dispose();
    });
  });

  it('is not forgotten while no list has shown it, nor when the inbox was read with it up', () => {
    const items = new Map([[`${OWED_KEY}:u0`, JSON.stringify([{ id: t(2), last: 'm' }])]]);
    const store = { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v), removeItem: (k: string) => void items.delete(k) };
    const core = new Core(() => DEFAULT_PANEL);
    let last: string | null = null;
    const owed = new Owed(core, { keeps: () => false } as unknown as Runner, () => last, () => store, 'u0');
    core.watch(() => owed.look());
    // Its own head has it in the inbox, and it is not the one being read yet: there is no row to tell its last message by.
    core.loaded(byId([t(2)]), 1, [MAILS[1]!], false);
    expect([core.commands.open(), items.size]).toEqual([[], 1]);
    core.entered(t(2));
    last = 'm';
    core.loaded('inbox', core.mail.tick(), MAILS, true);
    owed.known();
    expect([core.commands.open(), items.size]).toEqual([[], 1]);
    core.close();
    expect(core.commands.open().map((c) => [c.op.type, c.ids])).toEqual([['archive', [t(2)]]]);
  });
});

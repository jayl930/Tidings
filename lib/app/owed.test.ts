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
import { ALONE, owedIn, owedNotesIn, storeOf } from '../fakepage/neighbours';
import { gmailLongId } from '../fakepage/page';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { Owed } from './owed';
import { OWED_KEY, OwedNotes, readNote, TOLD_KEY } from './owedNotes';

/** Time stands still. */
const CLOCK = { now: () => 1, after: () => () => {} };
const t = (n: number): string => 'thread-f:' + n;
const MAILS: Facts[] = [mail(t(3), ['Work'], { starred: true }), mail(t(2), ['Work'], { starred: true }), mail(t(1))];

const tab = (o: AppWorldOptions = {}, mails = MAILS): AppWorld => appWorld(mails, { home: true, split: true, quirks: { bySelf: 0 }, ...o });
const store = (w: AppWorld): Storage => w.gmail.doc.defaultView!.localStorage;
const left = (w: AppWorld): string[] => owedIn(store(w)).map(({ id }) => id);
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
  const kept = owedNotesIn(store(w));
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
    const again = (ms = 10_000): AppWorld => {
      const w = tab({ stored: closed(), home: false, page, at: 'inbox/' + gmailLongId(t(2)) });
      w.sched.advance(ms);
      return w;
    };
    const stage = (w: AppWorld): string | null => w.gmail.doc.documentElement.getAttribute(STAGE);
    /** The rows on the page. */
    const drawn = (w: AppWorld): (string | null)[] => [...w.gmail.doc.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => r.getAttribute('data-tidings-row'));
    const work = (w: AppWorld): number | undefined => w.app.core.bundles().find((b) => b.name === 'Work')?.total;
    /** Read to the end, whatever Gmail had on its first page. */
    const rest = (w: AppWorld): void => void w.sched.advance(20_000);

    it('it goes on being read beside our list, with no row there, and is archived once it is left', () => {
      const w = again(0);
      for (let ms = 0; ms < 10_000; ms += 20) {
        w.sched.advance(20);
        expect([drawn(w).includes(t(2)), (work(w) ?? 0) < 2], `after ${ms}ms`).toEqual([false, true]);
      }
      expect([w.app.core.view.open, stage(w), w.gmail.onShow, did(w), left(w)]).toEqual([t(2), 'read-split', 'reader', '', [t(2)]]);
      w.sched.advance(60_000);
      expect([did(w), left(w), stage(w), drawn(w).includes(t(2))]).toEqual(['', [t(2)], 'read-split', false]);
      key(w, 'Escape');
      rest(w);
      expect([did(w), left(w), w.app.core.rows('inbox'), w.app.core.view.open, work(w)]).toEqual([`archive ${t(2)}`, [], [t(3), t(1)], null, 1]);
      w.dispose();
    });

    it.each([
      ['j', t(1)],
      ['k', t(3)],
    ])('%s goes on to the email that stands next to it, and Gmail is told', (k, next) => {
      const w = again();
      key(w, k);
      rest(w);
      expect([w.app.core.view.open, w.gmail.opened, stage(w)]).toEqual([next, next, 'read-split']);
      key(w, 'Escape');
      rest(w);
      expect([did(w), left(w), w.app.core.rows('inbox')]).toEqual([`archive ${t(2)}`, [], [t(3), t(1)]]);
      w.dispose();
    });

    it('another bundle ends the reading, and Gmail is told', () => {
      const w = again();
      w.app.core.show('home');
      rest(w);
      expect([did(w), left(w), w.app.core.view.open]).toEqual([`archive ${t(2)}`, [], null]);
      w.dispose();
    });

    it('e on it once more does nothing, and z brings its row back: Gmail is told of nothing', () => {
      const w = again();
      key(w, 'e');
      w.sched.advance(3000);
      expect([w.app.core.view.open, stage(w), did(w), left(w)]).toEqual([t(2), 'read-split', '', [t(2)]]);
      key(w, 'z');
      w.sched.advance(3000);
      // (No list has shown one of a further page yet: its row is drawn once there is one, as ever.)
      expect([w.app.core.view.open, stage(w), did(w), left(w), w.app.core.rows('inbox').includes(t(2)), drawn(w).includes(t(2))]).toEqual([t(2), 'read-split', '', [], true, !page]);
      key(w, 'Escape');
      rest(w);
      expect([did(w), left(w), w.app.core.rows('inbox')]).toEqual(['', [], [t(3), t(2), t(1)]]);
      w.dispose();
    });

    it('brought back it is like any other: with e it makes way', () => {
      const w = again();
      key(w, 'z');
      w.sched.advance(1000);
      key(w, 'e');
      rest(w);
      expect(w.app.core.view.open).not.toBe(t(2));
      key(w, 'Escape');
      rest(w);
      expect([did(w), left(w)]).toEqual([`archive ${t(2)}`, []]);
      w.dispose();
    });

    it.each([true, false])('a star is for it, and it stays up; deleted, it makes way (split layout: %s)', (split) => {
      const w = tab({ stored: closed(), home: false, page, split, at: 'inbox/' + gmailLongId(t(2)) });
      w.sched.advance(10_000);
      const was = w.app.core.facts(t(2))!.starred;
      key(w, 's');
      w.sched.advance(3000);
      expect([w.app.core.facts(t(2))!.starred, w.app.core.view.open, w.app.core.rows('inbox').includes(t(2))]).toEqual([!was, t(2), false]);
      key(w, '#');
      rest(w);
      expect(w.app.core.view.open).not.toBe(t(2));
      key(w, 'Escape');
      rest(w);
      expect([w.gmail.box.get(t(2))!.trash, w.gmail.box.get(t(2))!.inbox, left(w)]).toEqual([true, false, []]);
      w.dispose();
    });

    it('with another message in it since, it stays in the inbox', () => {
      const w = tab({ stored: closed(), home: false, page, at: 'inbox/' + gmailLongId(t(2)) });
      w.gmail.bump(t(2));
      w.sched.advance(10_000);
      key(w, 'Escape');
      rest(w);
      expect([did(w), left(w), w.app.core.rows('inbox')]).toEqual(['', [], [t(2), t(3), t(1)]]);
      w.dispose();
    });

    it('loaded anew once more, it is as before', () => {
      const w = again();
      const stored = owedNotesIn(store(w));
      expect(Object.values(stored).flatMap(readNote)).toMatchObject([{ id: t(2), last: w.gmail.lastOf(t(2)), op: { type: 'archive' } }]);
      w.dispose();
      const next = tab({ stored, home: false, page, at: 'inbox/' + gmailLongId(t(2)) });
      next.sched.advance(10_000);
      expect([next.app.core.view.open, drawn(next).includes(t(2)), did(next)]).toEqual([t(2), false, '']);
      key(next, 'Escape');
      rest(next);
      expect([did(next), left(next)]).toEqual([`archive ${t(2)}`, []]);
      next.dispose();
    });
  });

  it('the only one of the inbox, it goes on being read beside an empty list, and is archived once it is left', () => {
    const w = tab({ stored: closed(), home: false, at: 'inbox/' + gmailLongId(t(2)) }, [MAILS[1]!]);
    w.sched.advance(10_000);
    expect([w.app.core.view.open, w.gmail.doc.documentElement.getAttribute(STAGE), w.app.core.rows('inbox'), did(w)]).toEqual([t(2), 'read-split', [], '']);
    key(w, 'Escape');
    w.sched.advance(20_000);
    expect([did(w), left(w), w.app.core.view.open]).toEqual([`archive ${t(2)}`, [], null]);
    w.dispose();
  });

  describe('of an email that is up in Gmail, or about to be', () => {
    /** The last message of it, as its row says: null as long as no list has shown one. */
    let last: string | null;
    let items: Map<string, string>;
    const begin = (listed = false, due = true): { core: Core; owed: Owed; runner: Runner; archives: () => string[] } => {
      last = listed ? 'm' : null;
      items = new Map([[`${OWED_KEY}:u0`, JSON.stringify([{ id: t(2), last: 'm' }])]]);
      const core = new Core(() => DEFAULT_PANEL);
      const runner = { keeps: () => false, unsure: () => false } as unknown as Runner;
      const owed = new Owed(core, runner, () => last, new OwedNotes(() => storeOf(items), 'u0', ALONE, () => 1), CLOCK, () => (due ? t(2) : null));
      core.lastMessage = () => last;
      core.watch(() => owed.look());
      // Its own head has it in the inbox, and it is not the one being read yet: there is no row to tell its last message by.
      if (listed) core.loaded('inbox', core.mail.tick(), MAILS, true);
      else core.loaded(byId([t(2)]), 1, [MAILS[1]!], false);
      expect([core.commands.open(), items.size]).toEqual([[], 1]);
      if (!listed && due) core.entered(t(2));
      return { core, owed, runner, archives: () => core.commands.open().map((c) => `${c.op.type} ${c.ids.join(' ')}${runner.unsure(c) ? ', not yet' : ''}`) };
    };

    it('the archive waits for a row of it, and is not forgotten when the inbox was read with it up', () => {
      const { core, owed, archives } = begin();
      expect([core.view.open, core.rows('inbox'), archives(), items.size]).toEqual([t(2), [], [`archive ${t(2)}, not yet`], 1]);
      last = 'm';
      core.loaded('inbox', core.mail.tick(), MAILS, true);
      owed.known();
      expect([core.view.open, core.rows('inbox'), archives(), items.size]).toEqual([t(2), [t(3), t(1)], [`archive ${t(2)}`], 1]);
      core.close();
      // (The cursor is on the row that stood below it.)
      expect([archives(), core.view.cursor]).toEqual([[`archive ${t(2)}`], t(1)]);
    });

    it('known to be in the inbox by its own head alone, and not the one that is read: it is not archived before its row has said that no other message has come', () => {
      for (const [says, archive] of [['m', [`archive ${t(2)}`]], ['n', []]] as const) {
        const { core, owed, archives } = begin(false, false);
        owed.look();
        expect([core.facts(t(2))!.inbox, archives(), items.size]).toEqual([true, [], 1]);
        last = says;
        core.loaded('inbox', core.mail.tick(), MAILS, true);
        expect([says, archives(), items.size]).toEqual([says, archive, archive.length]);
      }
    });

    it('the inbox read in full while Gmail is on its way to it: the archive is not forgotten', () => {
      const { core, owed, archives } = begin(true);
      owed.known();
      expect([archives(), items.size]).toEqual([[], 1]);
      core.entered(t(2));
      expect([core.view.open, core.rows('inbox'), archives()]).toEqual([t(2), [t(3), t(1)], [`archive ${t(2)}`]]);
    });

    it('with no row at the key, its last message is what its row says later, but none that came since; with no message known at all, nothing is done', () => {
      const number = (id: string): string => ({ [t(3)]: '30', [t(1)]: '10' })[id]!;
      for (const [listed, says, wrote, stays] of [
        [true, '20', '20', false],
        [true, '31', '', true],
        [false, '20', '', true],
      ] as const) {
        items = new Map();
        let row: string | null = null;
        const make = (): Core => {
          const core = new Core(() => DEFAULT_PANEL);
          const owed = new Owed(core, { unsure: () => false } as unknown as Runner, (id) => (id === t(2) ? row : number(id)), new OwedNotes(() => storeOf(items), 'u0', ALONE, () => 1), CLOCK);
          core.watch(() => owed.look());
          return core;
        };
        const core = make();
        if (listed) core.loaded('inbox', core.mail.tick(), [MAILS[0]!, MAILS[2]!], false);
        core.loaded(byId([t(2)]), core.mail.tick(), [MAILS[1]!], false);
        core.actOn([t(2)], { type: 'archive' });
        const note = new Map(items);
        row = says;
        core.pickOnly([]);
        expect([...items.values()].flatMap(readNote)).toMatchObject([{ id: t(2), last: wrote }]);
        // The next tab, with what was written at the key, and with what was written last.
        for (const kept of [note, new Map(items)]) {
          // (Of a tab that is gone, so not under the name of this one.)
          items = new Map([...kept.values()].map((text) => [`${OWED_KEY}:u0`, text]));
          const next = make();
          next.loaded('inbox', next.mail.tick(), MAILS, true);
          expect([says, next.rows('inbox').includes(t(2))]).toEqual([says, stays]);
        }
      }
    });

    it('told to Gmail with its last message known by nobody, it is still written down that Gmail may lose it', () => {
      items = new Map();
      const core = new Core(() => DEFAULT_PANEL);
      const owed = new Owed(core, { unsure: () => false } as unknown as Runner, (id) => (id === t(2) ? null : '30'), new OwedNotes(() => storeOf(items), 'u0', ALONE, () => 1), CLOCK);
      core.watch(() => owed.look());
      core.loaded('inbox', core.mail.tick(), [MAILS[0]!, MAILS[2]!], false);
      core.loaded(byId([t(2)]), core.mail.tick(), [MAILS[1]!], false);
      const c = core.actOn([t(2)], { type: 'archive' })!;
      core.update(() => (core.commands.start(c, c.ids), core.commands.told(c)));
      core.update(() => core.commands.acked(c));
      core.loaded('inbox', core.mail.tick(), [MAILS[0]!, MAILS[2]!], true);
      expect([core.commands.open(), [...items].map(([k, v]) => [k, readNote(v)])]).toMatchObject([[], [[`${TOLD_KEY}:u0:alone`, [{ id: t(2), last: '', told: 1 }]]]]);
      expect(readNote([...items.values()][0]!)[0]!.newest).toMatch(/30$/);
      owed.stop();
    });

    it('what the user does with its row meanwhile is the later word: archived and brought back, it stays', () => {
      const { core, archives } = begin(true);
      core.actOn([t(2)], { type: 'archive' });
      core.undo();
      core.entered(t(2));
      expect([core.view.open, core.rows('inbox'), archives(), items.size]).toEqual([t(2), [t(3), t(2), t(1)], [], 0]);
    });

    it('nothing is left to be told when its row says that another message has come, or the inbox has it no more', () => {
      const other = begin();
      last = 'n';
      other.core.loaded('inbox', other.core.mail.tick(), MAILS, true);
      other.owed.known();
      expect([other.archives(), other.core.rows('inbox'), items.size]).toEqual([[], [t(3), t(2), t(1)], 0]);

      const gone = begin();
      gone.core.close();
      expect(gone.archives()).toEqual([`archive ${t(2)}, not yet`]);
      gone.core.loaded('inbox', gone.core.mail.tick(), [MAILS[0]!, MAILS[2]!], true);
      gone.owed.known();
      expect([gone.archives(), gone.core.rows('inbox'), items.size]).toEqual([[], [t(3), t(1)], 0]);
    });
  });
});

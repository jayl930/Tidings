/**
 * The word to the user that a change could not be made: which words, how
 * long, and what it gives way to; first by itself, then with everything
 * behind it on Gmail's page as it was seen live (lib/fakepage).
 */
import { describe, expect, it } from 'vitest';
import { PANEL } from '../engine/column';
import { NOTICED } from '../engine/notice';
import { notice, OUR_NOTICE, rowButton, undoLink } from '../engine/dom';
import { LOOK_MS } from '../engine/gmailPort';
import { tap } from '../engine/press';
import type { Command, Facts, Op, ThreadId } from '../core/types';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { KEPT_NOTICES, Notice, NOTICE_MS, wordsFor, type NoticePlace } from './notice';

const t = (n: number): ThreadId => 'thread-f:' + n;
const box = (n: number, more: Partial<Facts> = {}): Facts[] => Array.from({ length: n }, (_, i) => mail(t(n - i), [], more));

const ARCHIVE: Op = { type: 'archive' };
const cmd = (op: Op, n = 1, more: Partial<Command> = {}): Command => ({ id: 1, op, ids: Array.from({ length: n }, (_, i) => t(i + 1)), state: 'failed', given: 0, tries: 2, told: true, heard: true, asked: [], later: [], proven: [], ...more });

describe('the words', () => {
  it('name the change that could not be made, for one conversation and for several', () => {
    expect(wordsFor(cmd(ARCHIVE))).toBe("Couldn't archive the conversation.");
    expect(wordsFor(cmd({ type: 'trash' }))).toBe("Couldn't delete the conversation.");
    expect(wordsFor(cmd({ type: 'read', on: true }))).toBe("Couldn't mark as read.");
    expect(wordsFor(cmd({ type: 'read', on: false }))).toBe("Couldn't mark as unread.");
    expect(wordsFor(cmd(ARCHIVE, 3))).toBe("Couldn't archive 3 conversations.");
    expect(wordsFor(cmd({ type: 'trash' }, 3))).toBe("Couldn't delete 3 conversations.");
    expect(wordsFor(cmd({ type: 'read', on: true }, 3))).toBe("Couldn't mark 3 conversations as read.");
    expect(wordsFor(cmd({ type: 'read', on: false }, 2))).toBe("Couldn't mark 2 conversations as unread.");
    expect(wordsFor(cmd({ type: 'star', on: true }))).toBe("Couldn't star the conversation.");
    expect(wordsFor(cmd({ type: 'star', on: false }))).toBe("Couldn't unstar the conversation.");
    expect(wordsFor(cmd({ type: 'star', on: true }, 4))).toBe("Couldn't star 4 conversations.");
    expect(wordsFor(cmd({ type: 'star', on: false }, 2))).toBe("Couldn't unstar 2 conversations.");
    const label = (on: boolean, n = 1, name = 'Projects/Atlas') => wordsFor(cmd({ type: 'label', label: name, on }, n));
    expect([label(true), label(true, 2)]).toEqual(["Couldn't add the label Projects/Atlas to the conversation.", "Couldn't add the label Projects/Atlas to 2 conversations."]);
    expect([label(false), label(false, 3)]).toEqual(["Couldn't take the label Projects/Atlas off the conversation.", "Couldn't take the label Projects/Atlas off 3 conversations."]);
    expect([label(true, 1, 'Social'), label(true, 2, 'Social')]).toEqual(["Couldn't move the conversation to Social.", "Couldn't move 2 conversations to Social."]);
  });

  it('say of a z that nothing was undone, whatever it was to take back and for however many', () => {
    for (const op of [{ type: 'inbox', from: 'archive' }, { type: 'inbox', from: 'trash' }, { type: 'read', on: true }, { type: 'read', on: false }, { type: 'star', on: false }, { type: 'label', label: 'A', on: false }] as Op[]) {
      for (const n of [1, 3]) expect(wordsFor(cmd(op, n, { undoes: 7 })), JSON.stringify(op)).toBe("Couldn't undo.");
    }
  });

  it('are the plain ones for every other change', () => {
    for (const op of [{ type: 'inbox', from: 'trash' }] as Op[]) {
      for (const n of [1, 3]) expect(wordsFor(cmd(op, n)), JSON.stringify(op)).toBe("Couldn't make the change.");
    }
  });
});

describe('the notice by itself', () => {
  function made() {
    const sched = new Sched();
    const failed: Command[] = [];
    const log: string[] = [];
    const place: NoticePlace = { showNotice: (words) => void log.push(words), hideNotice: () => void log.push('gone'), onNotice: null };
    const after = (ms: number, fn: () => void) => {
      let on = true;
      sched.after(ms, () => on && fn());
      return () => void (on = false);
    };
    const n = new Notice({ failures: () => failed.splice(0) }, place, after);
    return { sched, failed, log, place, n };
  }

  it('says nothing while nothing was given up, whatever else changes', () => {
    const { n, log, place, sched } = made();
    n.take();
    place.onNotice!();
    sched.advance(60_000);
    expect(log).toEqual([]);
  });

  it('says what the user asked Gmail itself for and did not get, for as long as anything else', () => {
    const { log, place, sched } = made();
    place.onWords!("Couldn't mute the conversation.");
    sched.advance(NOTICE_MS + 1);
    expect(log).toEqual(["Couldn't mute the conversation.", 'gone']);
  });

  it('goes by itself after its time, and not before', () => {
    const { n, log, failed, sched } = made();
    failed.push(cmd(ARCHIVE));
    n.take();
    sched.advance(NOTICE_MS - 1);
    n.take();
    expect(log).toEqual(["Couldn't archive the conversation."]);
    sched.advance(1);
    expect(log).toEqual(["Couldn't archive the conversation.", 'gone']);
    sched.advance(60_000);
    expect(log).toHaveLength(2);
  });

  it('is replaced by a later one, which has the whole time to itself', () => {
    const { n, log, failed, sched } = made();
    failed.push(cmd(ARCHIVE));
    n.take();
    sched.advance(NOTICE_MS - 1000);
    failed.push(cmd({ type: 'read', on: true }));
    n.take();
    sched.advance(NOTICE_MS - 1);
    expect(log).toEqual(["Couldn't archive the conversation.", "Couldn't mark as read."]);
    sched.advance(1);
    expect(log.at(-1)).toBe('gone');
  });

  it('says the newest of several given up at once', () => {
    const { n, log, failed } = made();
    failed.push(cmd(ARCHIVE), cmd({ type: 'read', on: false }));
    n.take();
    expect(log.at(-1)).toBe("Couldn't mark as unread.");
    expect(n.told).toHaveLength(2);
  });

  it("goes at once when Gmail shows one of its own, and a new failure after that has its whole time", () => {
    const { n, log, failed, place, sched } = made();
    failed.push(cmd(ARCHIVE));
    n.take();
    sched.advance(5000);
    place.onNotice!();
    expect(log.at(-1)).toBe('gone');
    failed.push(cmd(ARCHIVE));
    n.take();
    sched.advance(NOTICE_MS - 1);
    expect(log.at(-1)).toBe("Couldn't archive the conversation.");
  });

  it('goes at once when the user closes it, waits for nothing more, and a new failure after that has its whole time', () => {
    const { n, log, failed, sched } = made();
    n.close();
    expect(log).toEqual([]);
    failed.push(cmd(ARCHIVE));
    n.take();
    sched.advance(5000);
    n.close();
    expect(log.at(-1)).toBe('gone');
    sched.advance(60_000);
    n.close();
    expect(log).toEqual(["Couldn't archive the conversation.", 'gone']);
    failed.push(cmd(ARCHIVE));
    n.take();
    sched.advance(NOTICE_MS - 1);
    expect(log.at(-1)).toBe("Couldn't archive the conversation.");
  });

  it('remembers the last ones, and no more than that', () => {
    const { n, failed } = made();
    for (let id = 1; id <= KEPT_NOTICES + 5; id++) {
      failed.push(cmd(ARCHIVE, 1, { id }));
      n.take();
    }
    expect(n.told.map((x) => x.command.id)).toEqual(Array.from({ length: KEPT_NOTICES }, (_, i) => i + 6));
  });

  it('is taken away when everything of ours stops', () => {
    const { n, log, failed, place } = made();
    failed.push(cmd(ARCHIVE));
    n.take();
    n.stop();
    expect(log.at(-1)).toBe('gone');
    expect(place.onNotice).toBeNull();
  });
});

// ---- on Gmail's page ----

function up(mails: readonly Facts[], o: AppWorldOptions = {}): AppWorld {
  const w = appWorld(mails, { ...o, quirks: { bySelf: 0, ...o.quirks } });
  w.sched.advance(10_000);
  return w;
}
const doc = (w: AppWorld): Document => w.gmail.doc;
const ours = (w: AppWorld): HTMLElement | null => doc(w).querySelector<HTMLElement>(`[${OUR_NOTICE}]`);
const says = (w: AppWorld): string | null => ours(w)?.textContent ?? null;
const gmails = (w: AppWorld): HTMLElement => doc(w).querySelector<HTMLElement>('div.b8.UC')!;
/** Gmail does not show an email that is asked for by its id. */
const neverUp = (w: AppWorld): void => void (w.gmail.quirks = { ...w.gmail.quirks, refused: 1 });
const presses = (w: AppWorld, taken: boolean): void => void (w.gmail.quirks = { ...w.gmail.quirks, dropped: taken ? 0 : 1 });
function key(w: AppWorld, k: string, shiftKey = false): void {
  const win = doc(w).defaultView!;
  const init = { key: k, code: 'Key' + k.toUpperCase(), shiftKey, bubbles: true, cancelable: true };
  for (const type of ['keydown', 'keyup']) doc(w).body.dispatchEvent(new win.KeyboardEvent(type, init) as unknown as Event);
}
/** Time passes until `is` holds. */
function until(w: AppWorld, is: () => boolean, limit = 60_000): void {
  for (let ms = 0; !is(); ms += 5) {
    if (ms > limit) throw new Error('it never came to that');
    w.sched.advance(5);
  }
}
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
/** The user presses e, and Gmail takes none of the presses: up to the moment our notice is there. */
function fails(seed: number, o: AppWorldOptions = {}): AppWorld {
  const w = up(box(4), { seed, ...o });
  presses(w, false);
  key(w, 'e');
  until(w, () => !!ours(w));
  return w;
}

describe("the notice on Gmail's page", () => {
  it("comes with the row, right after Gmail's own element, built and announced as Gmail's is, and with no Undo", () => {
    for (const seed of SEEDS) {
      const w = up(box(4), { seed });
      presses(w, false);
      key(w, 'e');
      expect(w.app.core.rows()).not.toContain(t(4));
      // Not a word before the change is given up, and from that moment on the word is there.
      const c = w.app.core.commands.get(1)!;
      while (c.state !== 'failed') {
        expect(ours(w), `seed ${seed}`).toBeNull();
        w.sched.advance(1);
      }
      expect(says(w), `seed ${seed}`).toBe("Couldn't archive the conversation.");
      expect(w.app.core.rows()).toContain(t(4));
      const el = ours(w)!;
      expect(el.previousElementSibling).toBe(gmails(w));
      expect(['class', 'role', 'aria-live', 'aria-atomic'].map((a) => el.getAttribute(a))).toEqual(['b8 UC bAp', 'alert', 'assertive', 'true']);
      expect(el.querySelector('div.J-J5-Ji > div.vh > span.aT > span.bAq')?.textContent).toBe("Couldn't archive the conversation.");
      expect(el.querySelector('[id]')).toBeNull();
      expect([notice(doc(w)), undoLink(doc(w))]).toEqual([null, null]);
      expect(w.app.notice.told.map((n) => n.command)).toEqual([c]);
      w.dispose();
    }
  });

  it('stays its time and goes, also while the user moves to another bundle and opens an email', () => {
    for (const seed of SEEDS) {
      const w = fails(seed);
      const at = w.sched.now;
      w.app.core.show('nolabel');
      w.sched.advance(1000);
      w.app.core.open();
      // (The clock was looked at every 5ms: the notice may be that much older.)
      w.sched.advance(NOTICE_MS - 1000 - 6);
      expect(w.gmail.opened, `seed ${seed}`).not.toBeNull();
      expect(says(w), `seed ${seed}`).toBe("Couldn't archive the conversation.");
      w.sched.advance(at + NOTICE_MS - w.sched.now);
      expect(ours(w), `seed ${seed}`).toBeNull();
      w.dispose();
    }
  });

  it('is closed with its button, by a click or by Enter, which opens no email; the next failure shows it again for its whole time', () => {
    for (const by of ['click', 'Enter', ' ']) {
      const w = fails(1);
      const button = ours(w)!.querySelector<HTMLElement>('[role="button"]')!;
      const { cursor } = w.app.core.view;
      if (by === 'click') tap(button);
      else {
        button.focus();
        const win = doc(w).defaultView!;
        const send = (at: Element, type: string, repeat = false): boolean =>
          at.dispatchEvent(new win.KeyboardEvent(type, { key: by, code: by === ' ' ? 'Space' : by, repeat, bubbles: true, cancelable: true }) as unknown as Event);
        send(button, 'keydown');
        // (Held a little long: the notice is gone, and the key comes to the page.)
        send(doc(w).body, 'keydown', true);
        send(doc(w).body, 'keyup');
      }
      expect(ours(w), by).toBeNull();
      w.sched.advance(5000);
      expect([w.app.core.view.open, w.app.core.view.cursor, w.gmail.opened], by).toEqual([null, cursor, null]);
      key(w, 'e');
      until(w, () => !!ours(w));
      expect(says(w), by).toBe("Couldn't archive the conversation.");
      w.sched.advance(NOTICE_MS - 10);
      expect(ours(w), by).not.toBeNull();
      w.sched.advance(10);
      expect(ours(w), by).toBeNull();
      w.dispose();
    }
  });

  it('says how many, for several ticked conversations', () => {
    const w = up(box(4));
    presses(w, false);
    w.app.core.pick(t(4));
    w.app.core.pick(t(2));
    key(w, 'e');
    until(w, () => !!ours(w));
    expect(says(w)).toBe("Couldn't archive 2 conversations.");
    w.dispose();
  });

  /** The list toolbar's button never comes on show. */
  const noButton = (w: AppWorld): void => {
    for (const b of [...doc(w).querySelectorAll('[role="main"] [act="7"], [role="main"] [act="1"], [role="main"] [act="2"]')]) b.remove();
  };
  /** Gmail takes no click on a tick box. */
  const noTicks = (w: AppWorld): void => void (w.gmail.quirks = { ...w.gmail.quirks, unticked: 1 });
  const unread = (w: AppWorld): number => w.app.core.rows().filter((id) => w.app.core.mail.shown(id)!.unread).length;

  it.each([
    ["the toolbar's button never comes on show", noButton],
    ['the ticks cannot be made to match', noTicks],
  ])('says once, for all of them, that a change to several was given up: %s', (_, breaks) => {
    for (const [k, shift, words] of [['e', false, "Couldn't archive 3 conversations."], ['I', true, "Couldn't mark 3 conversations as read."]] as const) {
      for (const seed of SEEDS.slice(0, 4)) {
        const at = `${k}, seed ${seed}`;
        const w = up(box(5), { seed });
        breaks(w);
        for (const n of [5, 3, 2]) w.app.core.pick(t(n));
        key(w, k, shift);
        expect(k === 'e' ? w.app.core.rows().length : unread(w), at).toBe(2);
        until(w, () => !!ours(w));
        // One command, one notice, and all of it is back in that very moment.
        expect(says(w), at).toBe(words);
        expect([w.app.core.rows(), unread(w)], at).toEqual([[5, 4, 3, 2, 1].map(t), 5]);
        w.sched.advance(30_000);
        expect(w.app.notice.told.map((n) => [n.words, n.command.id]), at).toEqual([[words, 1]]);
        expect(w.app.core.commands.get(2), at).toBeUndefined();
        expect([w.gmail.did, w.gmail.ticks(), w.gmail.outOfSight, ours(w), w.app.runner.idle()], at).toEqual([[], [], [], null, true]);
        w.dispose();
      }
    }
  });

  it('says of a z for several that nothing was undone, once, and they stay archived', () => {
    const w = up(box(5));
    for (const n of [5, 3, 2]) w.app.core.pick(t(n));
    key(w, 'e');
    w.sched.advance(20_000);
    expect(gmails(w).classList.contains('bAp')).toBe(false);
    neverUp(w);
    key(w, 'z');
    expect(w.app.core.rows()).toHaveLength(5);
    until(w, () => !!ours(w));
    expect([says(w), w.app.core.rows()]).toEqual(["Couldn't undo.", [t(4), t(1)]]);
    w.sched.advance(30_000);
    expect(w.app.notice.told.map((n) => n.words)).toEqual(["Couldn't undo."]);
    w.dispose();
  });

  /** A change to several that cannot be made is given up while Gmail's notice for a newer e is still there: ours is up in front of it. */
  function inFront(seed: number): AppWorld | null {
    const w = up(box(6), { seed });
    noButton(w);
    w.app.core.pick(t(3));
    w.app.core.pick(t(2));
    key(w, 'e');
    // (Pressed while the last try is under way: any sooner, the look at the inbox after the first try would have
    // Gmail's Refresh take the notice away again.)
    const c = w.app.core.commands.get(1)!;
    until(w, () => c.state === 'running' && c.tries === 2);
    key(w, 'e');
    until(w, () => !!ours(w));
    if (undoLink(doc(w))) return w;
    w.dispose();
    return null;
  }

  it("hides Gmail's Undo for a newer e, and z still presses it: that mail comes back, and ours gives way to Gmail's answer", () => {
    let n = 0;
    for (const seed of SEEDS) {
      const at = `seed ${seed}`;
      const w = inFront(seed);
      if (!w) continue;
      n++;
      expect([says(w), w.gmail.did.map((d) => [d.op.type, d.ids])], at).toEqual(["Couldn't archive 2 conversations.", [['archive', [t(6)]]]]);
      // (By which a rule of ours hides Gmail's own while ours stands after it.)
      expect(doc(w).documentElement.hasAttribute(NOTICED), at).toBe(true);
      expect(gmails(w).nextElementSibling, at).toBe(ours(w));
      key(w, 'z');
      expect(w.app.core.rows(), at).toEqual([6, 5, 4, 3, 2, 1].map(t));
      until(w, () => gmails(w).textContent!.includes('Action undone.'));
      w.sched.advance(LOOK_MS);
      expect(ours(w), at).toBeNull();
      w.sched.advance(30_000);
      expect(w.gmail.did.map((d) => [d.op.type, d.ids]), at).toEqual([['archive', [t(6)]], ['inbox', [t(6)]]]);
      expect([1, 2, 3].map((id) => w.app.core.commands.get(id)!.state), at).toEqual(['failed', 'done', 'done']);
      expect(w.app.notice.told, at).toHaveLength(1);
      expect(w.app.core.rows(), at).toEqual([6, 5, 4, 3, 2, 1].map(t));
      w.dispose();
    }
    expect(n).toBeGreaterThan(0);
  });

  it("gives way to Gmail's notice for one more e while an older one of Gmail's is hidden behind it", () => {
    let n = 0;
    for (const seed of SEEDS) {
      const w = inFront(seed);
      if (!w) continue;
      n++;
      const was = undoLink(doc(w));
      key(w, 'e');
      until(w, () => undoLink(doc(w)) !== was);
      w.sched.advance(LOOK_MS);
      expect([ours(w), !!notice(doc(w))], `seed ${seed}`).toEqual([null, true]);
      w.dispose();
    }
    expect(n).toBeGreaterThan(0);
  });

  it('says of z that nothing was undone, once Gmail no longer offers its Undo and does not show the mail by its id either', () => {
    const w = up(box(4));
    key(w, 'e');
    // (Its notice is gone by then, and the Undo with it.)
    w.sched.advance(20_000);
    expect(ours(w)).toBeNull();
    neverUp(w);
    key(w, 'z');
    until(w, () => !!ours(w));
    expect(says(w)).toBe("Couldn't undo.");
    w.dispose();
  });

  it('says nothing of a z that brings the mail back by its id, for one or for several', () => {
    for (const picks of [[4], [4, 3, 1]]) {
      const w = up(box(4));
      for (const n of picks) w.app.core.pick(t(n));
      key(w, 'e');
      w.sched.advance(20_000);
      key(w, 'z');
      for (let ms = 0; ms < 30_000; ms += 5) {
        w.sched.advance(5);
        expect(ours(w), `${picks}, ${ms} ms on`).toBeNull();
      }
      expect([w.app.core.rows(), w.app.notice.told, w.app.runner.idle()]).toEqual([[4, 3, 2, 1].map(t), [], true]);
      expect([...w.gmail.box.values()].every((f) => f.inbox && f.unread)).toBe(true);
      w.dispose();
    }
  });

  it("gives way at once to Gmail's own notice for a later change that worked", () => {
    for (const seed of SEEDS) {
      const w = fails(seed);
      presses(w, true);
      key(w, 'e');
      until(w, () => !!notice(doc(w)));
      w.sched.advance(LOOK_MS);
      expect(ours(w), `seed ${seed}`).toBeNull();
      expect(notice(doc(w))?.textContent, `seed ${seed}`).toContain('archived');
      w.dispose();
    }
  });

  it("gives way to Gmail's notice for something the user did in Gmail itself, of which nobody here was asked", () => {
    for (const seed of SEEDS) {
      const w = fails(seed);
      w.sched.advance(2000);
      presses(w, true);
      tap(rowButton(w.gmail.rowEl(t(2))!, 'archive')!);
      expect(says(w), `seed ${seed}`).not.toBeNull();
      until(w, () => !!notice(doc(w)));
      w.sched.advance(LOOK_MS);
      expect(ours(w), `seed ${seed}`).toBeNull();
      w.dispose();
    }
  });

  it("comes in front of a notice Gmail had up before it, which stays in the page as it is", () => {
    let both = 0;
    for (const seed of SEEDS) {
      const w = up(box(4), { seed });
      const c = (presses(w, false), key(w, 'e'), w.app.core.commands.get(1)!);
      until(w, () => c.state === 'checking' && c.tries === 2);
      // The user archives another one in Gmail itself, a moment before ours is given up.
      presses(w, true);
      tap(rowButton(w.gmail.rowEl(t(2))!, 'archive')!);
      let was = '';
      while (c.state !== 'failed') {
        was = gmails(w).outerHTML;
        w.sched.advance(1);
      }
      if (!was.includes('bAp') || !notice(doc(w))) {
        w.dispose();
        continue;
      }
      both++;
      expect(says(w), `seed ${seed}`).toBe("Couldn't archive the conversation.");
      w.sched.advance(1000);
      expect(says(w), `seed ${seed}`).toBe("Couldn't archive the conversation.");
      expect(gmails(w).outerHTML, `seed ${seed}`).toBe(was);
      expect(undoLink(doc(w))?.closest('div.b8')).toBe(gmails(w));
      w.dispose();
    }
    expect(both).toBeGreaterThan(0);
  });

  it('is gone, with the rules for its place, when the app stops', () => {
    const w = fails(1);
    expect(doc(w).getElementById('tidings-notice')).not.toBeNull();
    expect(doc(w).documentElement.getAttribute(PANEL)).toBe('wide');
    w.app.stop();
    expect(ours(w)).toBeNull();
    expect(doc(w).getElementById('tidings-notice')).toBeNull();
    w.dispose();
  });
});

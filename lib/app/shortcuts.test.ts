/**
 * The card at the foot of the panel that says that Gmail's keyboard
 * shortcuts are off (lib/engine/shortcuts.ts, lib/widgets/keysCard.ts): in
 * the whole app, on a page that marks a row with its cursor only while they
 * are on, as Gmail does. It is there after 1.5 s for the cursor to show by
 * itself, 0.6 s more after a j.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { INBOX, type Facts } from '../core/types';
import { appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';

const m = (n: number, more: Partial<Facts> = {}): Facts => mail('thread-f:' + n, [], { unread: false, ...more });
const MAILS = [m(3), m(2), m(1)];

let world: AppWorld | null = null;
afterEach(() => {
  world?.dispose();
  world = null;
});

/** `keys`: they are turned on in Gmail's settings. `bySelf`: Gmail's cursor is on a row then with nobody asking for it. */
function start(keys: boolean, bySelf = false) {
  const w = (world = appWorld(MAILS));
  const { doc } = w.gmail;
  w.gmail.keys = keys;
  w.gmail.marksFirst = bySelf;
  // Every j the page hears.
  const js: string[] = [];
  doc.addEventListener('keydown', (e) => e.key === 'j' && js.push(w.gmail.address));
  const panel = (): ShadowRoot => doc.getElementById('tidings-panel')!.shadowRoot!;
  const card = (): HTMLElement | null => panel().querySelector('.keys-off');
  return {
    w,
    js,
    panel,
    card,
    button: () => card()!.querySelector('button')!,
    /** Our own list is what is on show. */
    ours: (): string | null => doc.documentElement.getAttribute('data-tidings-stage'),
    /** Time passes until there is an inbox behind our list, and Gmail has nothing to do for us. */
    settled(): number {
      for (let at = 0; at < 10_000; at += 50) {
        if (w.app.engine.resting()?.querySelector('tr.zA')) return w.sched.now;
        w.sched.advance(50);
      }
      throw new Error('Gmail never comes to rest');
    },
  };
}

describe('the card that says that the keyboard shortcuts are off', () => {
  it('is there about two seconds after the inbox, over the words at the foot of the panel', () => {
    const s = start(false);
    const from = s.settled();
    s.w.sched.advance(from + 2000 - s.w.sched.now);
    expect(s.card()).toBeNull();
    s.w.sched.advance(800);
    expect([...s.card()!.childNodes].map((x) => x.textContent)).toEqual(['Keyboard shortcuts are off', "Tidings keys (e, d, arrows) need Gmail's shortcuts on.", 'Turn on']);
    expect(s.card()!.nextElementSibling).toBe(s.panel().querySelector('.foot'));
    // One j was all it took, and it opened nothing.
    s.w.sched.advance(60_000);
    expect([s.js, s.w.gmail.opened, s.w.gmail.outOfSight]).toEqual([['inbox'], null, []]);
  });

  it.each([true, false])('is not there with the shortcuts on (the cursor shows by itself: %s)', (bySelf) => {
    const s = start(true, bySelf);
    s.w.sched.advance(20_000);
    expect([s.card(), s.js.length]).toEqual([null, bySelf ? 0 : 1]);
    expect(s.w.app.engine.resting()!.querySelectorAll('tr.btb').length).toBe(1);
  });

  it('g a then says nothing to whoever follows Gmail: should it go to its list of all mail a moment later, that is by itself, and it is brought back', () => {
    for (const keys of [true, false]) {
      const { w } = start(keys);
      w.sched.advance(20_000);
      let said = 0;
      w.app.engine.allMail = () => void said++;
      const win = w.gmail.doc.defaultView!;
      for (const key of ['g', 'a']) w.gmail.doc.body.dispatchEvent(new win.KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true }) as unknown as Event);
      expect(said, String(keys)).toBe(keys ? 1 : 0);
      w.dispose();
    }
  });

  it("! over an email then does nothing, and whoever follows the user's hand knows it: z right after it is about the change before", () => {
    const { w } = start(false);
    w.sched.advance(20_000);
    w.app.core.actOn([MAILS[2]!.id], { type: 'archive' });
    w.sched.advance(4000);
    w.app.core.open(MAILS[1]!.id);
    w.sched.advance(4000);
    const win = w.gmail.doc.defaultView!;
    w.gmail.byUser(() => w.gmail.doc.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: '!', code: 'Digit1', shiftKey: true, bubbles: true, cancelable: true }) as unknown as Event));
    w.app.core.undo();
    expect(w.app.core.rows(INBOX)).toEqual(MAILS.map((f) => f.id));
  });

  it('is not tried while an email is up, where a j would open the next one', () => {
    const s = start(false);
    s.settled();
    s.w.app.core.open(MAILS[1]!.id);
    s.w.sched.advance(20_000);
    expect([s.w.gmail.opened, s.js, s.card()]).toEqual([MAILS[1]!.id, [], null]);
    s.w.app.core.close();
    s.w.sched.advance(5000);
    expect([s.w.gmail.opened, s.js, !!s.card()]).toEqual([null, ['inbox'], true]);
  });

  it('an empty inbox is not looked at while nothing happens in it, and the first mail in it is enough', () => {
    const w = (world = appWorld([]));
    w.sched.advance(20_000);
    const { engine } = w.app;
    const resting = engine.resting.bind(engine);
    let looks = 0;
    engine.resting = () => (looks++, resting());
    w.sched.advance(30_000);
    expect(looks).toBe(0);
    const card = (): Element | null => w.gmail.doc.getElementById('tidings-panel')!.shadowRoot!.querySelector('.keys-off');
    w.gmail.arrive(m(1));
    for (let ms = 0; !resting()?.querySelector('tr.zA'); ms++) {
      expect(ms).toBeLessThan(200_000);
      w.sched.advance(1);
    }
    w.sched.advance(2000);
    expect(card()).toBeNull();
    w.sched.advance(700);
    expect(card()).not.toBeNull();
  });

  it('turns them on in the settings of Gmail when its button is pressed, and is gone', () => {
    const s = start(false);
    s.settled();
    s.w.sched.advance(3000);
    const before = s.ours();
    s.button().click();
    expect([s.button().textContent, s.button().disabled]).toEqual(['Turning on…', true]);
    const seen: string[] = [];
    for (let i = 0; i < 100 && !s.w.gmail.keys; i++) {
      s.w.sched.advance(50);
      if (seen.at(-1) !== s.w.gmail.address) seen.push(s.w.gmail.address);
    }
    expect([s.w.gmail.keys, seen]).toEqual([true, ['settings/general', 'inbox']]);
    s.w.sched.advance(3000);
    expect([s.card(), s.ours(), s.w.gmail.address]).toEqual([null, before, 'inbox']);
  });

  it('is as it was where the settings never come, or cannot be saved', () => {
    for (const saves of [true, false]) {
      const s = start(false);
      s.settled();
      s.w.sched.advance(3000);
      const view = s.w.gmail.settings.view.bind(s.w.gmail.settings);
      s.w.gmail.settings.view = (hash) => {
        const el = view(hash);
        // (Without its buttons, or with a "Save Changes" that stays as it is.)
        if (saves) el.querySelectorAll('input').forEach((x) => x.remove());
        else el.querySelectorAll('input').forEach((x) => x.replaceWith(x.cloneNode(true)));
        return el;
      };
      s.button().click();
      s.w.sched.advance(saves ? 7000 : 2000);
      expect(s.button().textContent).toBe('Turning on…');
      s.w.sched.advance(3000);
      expect([s.button().textContent, s.button().disabled, s.w.gmail.keys]).toEqual(['Turn on', false, false]);
      s.w.dispose();
      world = null;
    }
  });
});

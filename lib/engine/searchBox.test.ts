/**
 * Gmail's search box while Gmail is at a search of ours: it shows what it
 * showed before, and whoever comes into it finds it so. The page is
 * lib/fakepage's, whose box writes the words as Gmail does, and over what is
 * being typed too. How it looks to the pixel is tried in a browser
 * (e2e/v2-search.mjs).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import { NO_QUIRKS } from '../fakepage/page';
import { TestPage } from '../fakepage/testPage';
import { rng, Sched } from '../sim/sched';
import { BOX_MS, SearchBox } from './searchBox';

const HINT = 'Search mail';
const WORDS = 'search/is%3Astarred+-in%3Ainbox';

function scene(seed = 1) {
  const sched = new Sched();
  const gmail = new TestPage(sched, rng(seed), { ...NO_QUIRKS, bySelf: 0 }, DEFAULT_GROUPING);
  let entered = 0;
  const box = new SearchBox(gmail.env, () => entered++);
  gmail.start();
  sched.advance(2000);
  const { doc } = gmail;
  const { input, form } = gmail.search;
  const root = doc.documentElement;
  const clear = form.querySelector<HTMLElement>('[aria-label="Clear search"]')!;
  const held = (): string | null => root.getAttribute('data-tidings-search');
  const s = {
    sched,
    gmail,
    box,
    doc,
    input,
    held,
    entered: () => entered,
    /** What the box shows whoever looks at it: the input's own text or hint, or what is drawn over it. */
    shows: (): string => (held() !== null && doc.activeElement !== input ? JSON.parse(input.parentElement!.style.getPropertyValue('--tidings-search')) : input.value || input.placeholder),
    /** The button that empties the box is there to be seen. */
    clears: (): boolean => clear.style.display !== 'none' && held() !== 'empty',
    /** Everything the box shows from now on, in every frame that is painted: each thing once, as long as it stays. */
    watch(): string[] {
      const seen: string[] = [];
      const look = (): void => {
        const now = s.shows() + (s.clears() ? ' x' : '');
        if (seen.at(-1) !== now) seen.push(now);
        gmail.env.frame(look);
      };
      gmail.env.frame(look);
      return seen;
    },
    /** A key is pressed in the box: the browser puts its letter in where the caret is. */
    type(letters: string) {
      for (const key of letters) {
        const view = doc.defaultView!;
        input.dispatchEvent(new view.KeyboardEvent('keydown', { key, bubbles: true }));
        const [from, to, text] = [input.selectionStart!, input.selectionEnd!, input.value];
        input.value = text.slice(0, from) + key + text.slice(to);
        input.setSelectionRange(from + 1, from + 1);
        input.dispatchEvent(new view.Event('input', { bubbles: true }));
      }
    },
    end() {
      box.stop();
      gmail.dispose();
    },
  };
  return s;
}

afterEach(() => new Promise<void>((done) => setTimeout(done, 0)));

describe("Gmail's search box behind a search of ours", () => {
  it("shows Gmail's own hint all the while, and no button to empty it", () => {
    for (let seed = 1; seed <= 8; seed++) {
      const s = scene(seed);
      s.box.hold();
      const seen = s.watch();
      s.gmail.env.go(WORDS, true);
      s.sched.advance(2500);
      // (Gmail has its words in it.)
      expect(s.input.value).toBe('is:starred -in:inbox');
      s.gmail.env.go('inbox');
      s.box.release();
      s.sched.advance(BOX_MS + 500);
      expect(seen, `seed ${seed}`).toEqual([HINT]);
      expect([s.held(), s.input.value]).toEqual([null, '']);
      s.end();
    }
  });

  it('shows the words the user had left in it, and has them again afterwards', () => {
    const s = scene();
    s.input.focus();
    s.type('say "a\\b"');
    s.input.blur();
    s.box.hold();
    const seen = s.watch();
    s.gmail.env.go(WORDS, true);
    s.sched.advance(2500);
    expect(s.input.value).toBe('is:starred -in:inbox');
    s.gmail.env.go('inbox');
    s.box.release();
    s.sched.advance(BOX_MS + 500);
    // (The button that empties the box is Gmail's to show: with nobody in the box it is not told that there are words in it again.)
    expect(seen.map((x) => x.replace(/ x$/, ''))).toEqual(Array(seen.length).fill('say "a\\b"'));
    expect([s.held(), s.input.value]).toEqual([null, 'say "a\\b"']);
    s.end();
  });

  it('is empty for the user who comes into it, and what they type stays, with the caret where it was', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const s = scene(seed);
      s.box.hold();
      s.gmail.env.go(WORDS, true);
      s.sched.advance(100 + seed * 20);
      expect(s.entered()).toBe(0);
      s.input.focus();
      expect([s.entered(), s.input.value]).toEqual([1, '']);
      const seen = s.watch();
      s.type('ab');
      s.input.setSelectionRange(1, 1);
      s.sched.advance(200);
      s.gmail.env.go('inbox');
      s.box.release();
      // In the very moment Gmail writes over it, before any frame, the next key comes.
      for (let ms = 0; ms < 60 && s.input.value === 'ab'; ms++) s.sched.advance(1);
      s.type('X');
      expect([s.input.value, s.input.selectionStart], `seed ${seed}`).toEqual(['aXb', 2]);
      s.sched.advance(BOX_MS + 2500);
      expect(seen, `seed ${seed}`).toEqual(['ab x', 'aXb x']);
      expect([s.input.value, s.input.selectionStart, s.held()], `seed ${seed}`).toEqual(['aXb', 2, null]);
      s.end();
    }
  });

  it('is let go of at once where the user goes somewhere else in Gmail: what Gmail writes is right then', () => {
    const s = scene();
    s.box.hold();
    s.gmail.env.go(WORDS, true);
    s.sched.advance(300);
    s.input.focus();
    s.type('lunch');
    s.gmail.search.form.dispatchEvent(new s.doc.defaultView!.Event('submit', { bubbles: true, cancelable: true }));
    s.box.drop();
    s.gmail.search.write('lunch today');
    s.sched.advance(100);
    expect([s.held(), s.input.value]).toEqual([null, 'lunch']);
    s.end();
  });

  it('stays as it is when a second search follows the first before it was let go of', () => {
    const s = scene();
    s.box.hold();
    const seen = s.watch();
    s.gmail.env.go(WORDS, true);
    s.sched.advance(2500);
    s.gmail.env.go('inbox');
    s.box.release();
    s.sched.advance(10);
    s.box.hold();
    s.gmail.env.go('search/is%3Aimportant', false);
    // Longer than the first one would have been held.
    s.sched.advance(BOX_MS + 1500);
    expect(s.input.value).toBe('is:important');
    s.gmail.env.go('inbox');
    s.box.release();
    s.sched.advance(BOX_MS + 500);
    expect(seen).toEqual([HINT]);
    s.end();
  });

  it('has nothing of ours on it, nor on the page, once it is let go of: when Gmail has been back for a while, and when it is over in the middle', () => {
    for (const how of ['back', 'elsewhere', 'stopped'] as const) {
      const s = scene();
      const { doc } = s;
      const clean = (): boolean => !/data-tidings|--tidings/.test(doc.documentElement.outerHTML.replace(/<style.*?<\/style>/gs, ''));
      expect(clean()).toBe(true);
      s.box.hold();
      s.gmail.env.go(WORDS, true);
      s.sched.advance(1800);
      expect(clean(), how).toBe(false);
      s.gmail.env.go('inbox');
      if (how === 'elsewhere') s.box.drop();
      else if (how === 'stopped') s.box.stop();
      else {
        s.box.release();
        s.sched.advance(BOX_MS + 100);
      }
      expect([clean(), doc.documentElement.getAttribute('style') ?? '', !!doc.getElementById('tidings-search')], how).toEqual([true, '', how !== 'stopped']);
      // Held again it shows what it is to show.
      if (how !== 'stopped') {
        s.sched.advance(2000);
        s.box.hold();
        expect(s.shows()).toBe(HINT);
      }
      s.end();
    }
  });

  it('is emptied by its own button also while it is held, and stays empty', () => {
    const s = scene();
    s.input.focus();
    s.type('lunch');
    s.box.hold();
    s.gmail.env.go(WORDS, true);
    s.sched.advance(300);
    const button = s.gmail.search.form.querySelector<HTMLElement>('[aria-label="Clear search"]')!;
    button.dispatchEvent(new (s.doc.defaultView!.MouseEvent)('pointerdown', { bubbles: true }));
    s.sched.advance(100);
    button.click();
    s.sched.advance(1);
    const seen = s.watch();
    s.gmail.env.go('inbox');
    s.box.release();
    s.sched.advance(BOX_MS + 500);
    expect([seen, s.input.value, s.held()]).toEqual([[HINT], '', null]);
    s.end();
  });

  it('leaves nothing on the page once it is stopped', () => {
    const s = scene();
    const before = s.doc.head.innerHTML;
    s.box.hold();
    s.sched.advance(100);
    const its = s.input.parentElement!;
    expect(its.getAttribute('style')).toContain('--tidings-search');
    s.box.stop();
    expect([its.getAttribute('style'), s.held(), s.doc.head.innerHTML]).toEqual([null, null, before]);
    s.end();
  });

  it('has the page styled anew once at the most: all is read before anything is written, and nothing is written where every element inherits it', () => {
    const s = scene();
    const did: string[] = [];
    const root = s.doc.documentElement;
    const view = s.doc.defaultView!;
    const { getComputedStyle } = view;
    const { getBoundingClientRect } = s.input;
    const { setAttribute } = root;
    view.getComputedStyle = (...of) => (did.push('read'), getComputedStyle.apply(view, of));
    s.input.getBoundingClientRect = function () { return did.push('read'), getBoundingClientRect.call(this); };
    root.setAttribute = function (...of) { did.push('write'), setAttribute.apply(this, of); };
    s.box.hold();
    view.getComputedStyle = getComputedStyle;
    expect([did.lastIndexOf('read') < did.indexOf('write'), did.includes('read'), root.getAttribute('style')]).toEqual([true, true, null]);
    s.end();
  });

  it('is known to be busy while the caret is in it, or in what belongs to it', () => {
    const s = scene();
    expect(s.box.isBusy()).toBe(false);
    s.input.focus();
    expect(s.box.isBusy()).toBe(true);
    s.input.blur();
    expect(s.box.isBusy()).toBe(false);
    s.gmail.search.form.querySelector<HTMLElement>('[aria-label="Advanced search options"]')!.focus();
    expect(s.box.isBusy()).toBe(true);
    s.end();
  });
});

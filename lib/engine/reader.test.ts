/**
 * Gmail's reader beside our list: which rules it is laid out by and when
 * they hold, and where its buttons and label chips are put for the sizes
 * things have. The page has no layout here: a small one is made of the
 * same rules. In a real browser, against the structure in use:
 * e2e/v2-parity.mjs.
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { setStage, STAGE } from './column';
import { installReader, lineUp, readerCss, ReaderFit, removeReader } from './reader';

const RULES = [...readerCss().replace(/@keyframes[^\n]*\n/, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector!.trim(), body: body!.trim() }));
const body = (part: string): string => RULES.filter((r) => r.selector.includes(part)).map((r) => r.body).join(' ');

const CARD = { left: 500, top: 64, right: 1200 };

/**
 * Gmail's column with an email of `lines` lines of subject and chips as
 * wide as given; `icons`: where Gmail's own icons end; `own`: how far in
 * from the column's edge Gmail's reader itself starts the email; `coming`:
 * how far right of its place it shows, with its buttons, while it comes in;
 * `rising`: how far below it, while it takes the place of another email;
 * `held`: the browser holds the text of the scrolled email in place, and
 * scrolls by as much as the chips above it go down.
 */
function page(o: { lines?: number; chips?: number[]; icons?: number[]; scrolled?: number; buttons?: boolean; own?: number; coming?: number; rising?: number; held?: boolean } = {}) {
  const doc = new Window().document as unknown as Document;
  const { lines = 1, chips = [60], icons = [1130, 1168], buttons = true, own = 46, coming = 0, rising = 0 } = o;
  const email = (n: number) => `<div class="ha"><h2 class="hP" data-thread-perm-id="${n}">Subject ${n}</h2>${chips.length ? `<div>${chips.map(() => '<div class="ahR"><span><i class="hN">Label</i></span></div>').join('')}</div>` : ''}</div>${icons.map(() => '<b aria-label="Icon"></b>').join('')}`;
  doc.body.innerHTML = `<div class="nH bkK"><div class="nH"><div class="aeH"><div class="G-atb"><div gh="mtb"><div class="G-tF"><div class="G-Ni"><div class="T-I" act="19"></div></div><div class="G-Ni acts"><div class="T-I" act="7"></div></div></div></div></div></div><div class="Tm"><div role="main">${email(1)}</div></div></div></div>`;
  const q = (s: string): HTMLElement => doc.querySelector<HTMLElement>(s)!;
  const px = (el: HTMLElement, name: string, or: number): number => parseFloat(el.style.getPropertyValue(name) || String(or));
  const down = (): number => (o.scrolled ?? 0) + (o.held ? px(q('.ha'), '--tidings-chips-dy', 0) : 0);
  const state = { buttons, lines, own, told: null as (() => void) | null };
  const boxOf = (left: number, top: number, width: number, height: number): DOMRect => ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
  if (coming) q('.Tm').style.setProperty('translate', `${coming}px 0`);
  if (rising) q('.Tm > div').style.setProperty('translate', `0 ${rising}px`);
  const proto = doc.defaultView!.HTMLElement.prototype as unknown as HTMLElement;
  proto.getBoundingClientRect = function (this: HTMLElement): DOMRect {
    const bar = q('.aeH');
    /** (All but the card itself shows with the glide in it.) */
    const rect = (left: number, top: number, width: number, height: number): DOMRect => boxOf(left + coming, top + rising, width, height);
    // The buttons: 300 wide, the last one's box ending 20 short of the toolbar's end.
    const right = CARD.right - px(bar, '--tidings-acts-right', 12);
    const top = CARD.top + px(bar, '--tidings-acts-top', 62);
    if (this.matches('.nH.bkK > .nH')) return boxOf(CARD.left, CARD.top, CARD.right - CARD.left, 720);
    if (this === bar) return rect(right - 300, top, state.buttons ? 300 : 0, 20);
    if (this.matches('.acts')) return rect(right - 300, top, state.buttons ? 300 : 0, 20);
    if (this.matches('[act="7"]')) return rect(right - 40, top, state.buttons ? 20 : 0, 20);
    const under = CARD.top + 20 + 28 * state.lines - down();
    const left = CARD.left + state.own + px(q('.nH.bkK > .nH'), '--tidings-inset', 0);
    if (this.matches('h2')) return rect(left, CARD.top + 20 - down(), 200, 28 * state.lines);
    const dy = this.closest('.ha') ? px(this.closest<HTMLElement>('.ha')!, '--tidings-chips-dy', 0) : 0;
    if (this.matches('h2 + div')) return rect(left, under + dy, 400, 20);
    // The head: as high as its subject and its chips, or as the room that is kept for them.
    if (this.matches('.ha')) return rect(left, CARD.top + 20 - down(), 600, Math.max(this.querySelector('.hN') ? 28 * state.lines + dy + 20 : 28 * state.lines, px(this, '--tidings-chips-room', 0)));
    const chip = this.matches('.ahR') ? [...this.parentElement!.children].indexOf(this) : -1;
    if (chip >= 0) return rect(left + chips.slice(0, chip).reduce((a, b) => a + b, 0), under + dy, chips[chip]!, 20);
    const icon = this.matches('[aria-label]') ? [...this.parentElement!.querySelectorAll('[aria-label]')].indexOf(this) : -1;
    if (icon >= 0) return rect(icons[icon]! - 20, CARD.top + 20 - down(), 20, 20);
    return rect(0, 0, 0, 0);
  };
  Object.defineProperty(q('.Tm'), 'scrollTop', { get: down });
  Object.defineProperty(q('.Tm'), 'clientWidth', { value: CARD.right - CARD.left });
  const fit = new ReaderFit({
    doc,
    sizes: (_els, fn) => {
      state.told = fn;
      return () => (state.told = null);
    },
  });
  return {
    doc,
    fit,
    state,
    next: () => (q('[role="main"]').innerHTML = email(2)),
    /** The middle of the buttons, from the card's top, and where the last one ends. */
    acts: () => [q('.acts').getBoundingClientRect().top + 10 - CARD.top, q('[act="7"]').getBoundingClientRect().right],
    /** The middle of the first line of chips, from the card's top as if nothing were scrolled, and the width they are given. */
    chips: () => [q('.ahR').getBoundingClientRect().top + 10 - CARD.top + down(), q('.ha').style.getPropertyValue('--tidings-chips-w')],
    left: () => [q('.aeH'), q('.ha'), q('.nH.bkK > .nH')].map((el) => el.style.cssText),
    /** How far in from the column's edge the subject starts. */
    start: () => q('h2').getBoundingClientRect().left - CARD.left,
  };
}

describe('the rules', () => {
  it('hold beside our list only: for the email that is up, and for a still picture of it, which weighs no more', () => {
    expect(RULES.length).toBeGreaterThan(10);
    for (const { selector } of RULES) for (const one of selector.split(/,\s*(?=html)/)) {
      const dark = '(\\[data-tidings-theme="dark"\\])?';
      expect(one).toMatch(new RegExp(`^(:is\\()?html${dark}\\[${STAGE}="(read-split"\\] div\\.nH\\.bkK|list-split"\\] div\\.nH\\.bkK:has\\(> :where\\(#tidings-email-still\\)\\)\\) )`));
    }
  });

  it("put the email at the top of the card and where the split layout's pane has it, the buttons over it", () => {
    expect(body('div[role="main"]:has(h2.hP)')).toContain('padding-left: var(--tidings-inset, 0px) !important');
    expect(RULES.find((r) => r.selector.endsWith(' div.aeH'))!.body).toContain('position: absolute !important');
    expect(body('.G-Ni:has([act="19"])')).toBe('display: none !important;');
  });

  it('tie the buttons to the scroll of the email', () => {
    expect(body('div.Tm')).toContain('scroll-timeline: --tidings-read block');
    expect(RULES.find((r) => r.selector.endsWith(' div.aeH'))!.body).toContain('animation-timeline: --tidings-read');
    expect(RULES.some((r) => r.body.includes('timeline-scope: --tidings-read'))).toBe(true);
  });

  it('draw the buttons dark in a dark theme: the email under them stays white', () => {
    expect(body('[data-tidings-theme="dark"]')).toBe('filter: brightness(0);');
  });

  it('are on the page once, and go', () => {
    const { doc } = page();
    installReader(doc);
    installReader(doc);
    expect([...doc.querySelectorAll('style')].map((s) => s.textContent)).toEqual([readerCss()]);
    removeReader(doc);
    expect(doc.querySelector('style')).toBeNull();
  });
});

describe('the places', () => {
  it("the email starts where the split layout's pane has it, however far in Gmail's reader has it itself", () => {
    for (const own of [46, 72, 40]) {
      for (const more of [{}, { buttons: false }, { chips: [] }]) {
        const p = page({ own, ...more });
        p.fit.update(true);
        expect(p.start(), `${own}`).toBe(72);
      }
    }
    // Further in already: it is not pulled back.
    const p = page({ own: 80 });
    p.fit.update(true);
    expect(p.start()).toBe(80);
  });

  it('and so does the next one, from its first frame, and one that Gmail starts somewhere else while it is up', () => {
    const p = page();
    p.fit.update(true);
    p.next();
    // (Nothing was measured yet for this one.)
    expect(p.start()).toBe(72);
    for (const own of [72, 46]) {
      p.state.own = own;
      // (However often it is looked at.)
      for (let i = 0; i < 2; i++) p.state.told!();
      expect(p.start()).toBe(72);
      expect(p.chips()).toEqual([72, '304px']);
    }
  });

  it('one line: the lower of the two gives way', () => {
    expect(lineUp(136, 122, false)).toEqual({ drop: 0, push: 14 });
    expect(lineUp(136, 150.4, false)).toEqual({ drop: 14, push: 0 });
    expect(lineUp(136, 150, true)).toEqual({ drop: 14, push: 0 });
  });

  it("under a short subject: on the line of the band, the last button ending where Gmail's last icon does", () => {
    const p = page();
    p.fit.update(true);
    expect(p.acts()).toEqual([72, 1168]);
    expect(p.chips()).toEqual([72, '304px']);
  });

  it('without icons of Gmail there: 32px from the edge; one past the edge does not count', () => {
    for (const icons of [[], [1260]]) {
      const p = page({ icons });
      p.fit.update(true);
      expect(p.acts()).toEqual([72, 1168]);
    }
  });

  it('a long subject pushes the chips and the buttons down together, scrolled or not', () => {
    for (const scrolled of [0, 30]) {
      const p = page({ lines: 3, scrolled });
      p.fit.update(true);
      expect([p.acts()[0], p.chips()[0]]).toEqual([114, 114]);
    }
  });

  it('chips that do not fit beside the buttons go under them, with the whole width', () => {
    const p = page({ chips: [160, 160] });
    p.fit.update(true);
    expect(p.acts()[0]).toBe(72);
    expect(p.chips()).toEqual([72 + 10 + 4 + 10, '604px']);
  });

  it('so too in an email that was scrolled before its chips came, and they stay there', () => {
    const p = page({ chips: [160, 160], scrolled: 240, held: true });
    p.fit.update(true);
    const were = p.left();
    for (let i = 0; i < 3; i++) p.state.told!();
    expect([p.chips(), p.left()]).toEqual([[72 + 10 + 4 + 10, '604px'], were]);
  });

  it('without a chip the buttons stand right under a long subject', () => {
    const p = page({ chips: [], lines: 3 });
    p.fit.update(true);
    expect(p.acts()[0]).toBe(20 + 84 + 8 + 10);
  });

  it('the next email is measured too, and starts with the chips of the last while Gmail has no buttons up', () => {
    const p = page();
    p.fit.update(true);
    p.next();
    p.state.buttons = false;
    p.fit.update(true);
    expect(p.chips()).toEqual([72, '304px']);
  });

  it('the email a tab was opened on has the room its chips will take before they are there: as much as the last ones had', () => {
    const high = (p: ReturnType<typeof page>): number => p.doc.querySelector('.ha')!.getBoundingClientRect().height;
    for (const chips of [[60], [160, 160]]) for (const lines of [1, 3]) {
      const before = page({ chips });
      before.fit.update(true);
      const { foot } = before.fit;
      const then = page({ chips, lines });
      then.fit.update(true);
      // The next tab: it has the number from the one before, and the email without its chips, also scrolled.
      for (const scrolled of [0, 30]) {
        const p = page({ chips: [], lines, scrolled });
        Object.assign(p.fit, { foot, awaits: '1' });
        p.fit.update(true);
        // (Under a subject of several lines chips that stand beside the buttons are up to 8px higher than anyone can say before.)
        expect(high(p) - high(then), `${chips} ${lines}`).toBe(lines > 1 && chips.length === 1 ? 8 : 0);
        // Not the email after it, which has none.
        p.next();
        p.state.told!();
        expect(high(p)).toBe(28 * lines);
      }
    }
  });

  it('where no email ever had chips that is one line of them under the buttons, and the text stays there also where they take less', () => {
    const high = (p: ReturnType<typeof page>): number => p.doc.querySelector('.ha')!.getBoundingClientRect().height;
    const p = page({ chips: [] });
    p.fit.awaits = '1';
    p.fit.update(true);
    // (From the head's top, 20px down the card: 52 to the middle of the buttons, 10 and 4 to the chips, 24 for them.)
    expect(high(p)).toBe(90);
    // Its chips come, beside the buttons.
    p.doc.querySelector('.ha')!.insertAdjacentHTML('beforeend', '<div><div class="ahR"><span><i class="hN">Label</i></span></div></div>');
    p.state.told!();
    expect([high(p), p.chips()[0], p.fit.foot]).toEqual([90, 72, null]);
    // The rule for that room asks nothing of the chips. The next email has none of it, and says how much the chips take.
    expect(RULES.find((r) => r.body.includes('min-height: var(--tidings-chips-room'))!.selector.endsWith('.ha:has(> h2.hP)')).toBe(true);
    p.next();
    p.doc.querySelector('.ha')!.insertAdjacentHTML('beforeend', '<div><div class="ahR"><span><i class="hN">Label</i></span></div></div>');
    p.state.told!();
    expect([high(p) < 90, p.fit.foot]).toEqual([true, 10]);
  });

  it('a size that changes while the email is up is gone by at once, and so is the next email Gmail puts in', () => {
    const p = page();
    p.fit.update(true);
    p.state.lines = 3;
    p.state.told!();
    expect([p.acts()[0], p.chips()[0]]).toEqual([114, 114]);
    p.next();
    p.state.lines = 1;
    p.state.told!();
    expect([p.acts()[0], p.chips()[0]]).toEqual([72, 72]);
    p.fit.update(false);
    expect(p.state.told).toBeNull();
  });

  it('an email that is still coming in, from a little to the right, is measured where it will stand', () => {
    // (One page after the other: they are made of the same elements.)
    const laid = (o: Parameters<typeof page>[0]): string[] => {
      const p = page(o);
      p.fit.update(true);
      return p.left();
    };
    for (const o of [{}, { lines: 3 }, { chips: [300, 300] }, { icons: [] }, { own: 72 }, { icons: [1130, 1195] }]) expect(laid({ ...o, coming: 16 }), JSON.stringify(o)).toEqual(laid(o));
  });

  it('so is one that rises in where another email was, from a little below or above', () => {
    const laid = (o: Parameters<typeof page>[0]): string[] => {
      const p = page(o);
      p.fit.update(true);
      return p.left();
    };
    for (const o of [{}, { lines: 3 }, { chips: [300, 300] }, { chips: [], lines: 3 }, { scrolled: 30 }]) for (const rising of [18, -18]) expect(laid({ ...o, rising }), JSON.stringify([o, rising])).toEqual(laid(o));
  });

  it('nothing is left on it once it does not stand beside our list, and nothing is put on it elsewhere', () => {
    const p = page();
    setStage(p.doc, 'read');
    p.fit.update(false);
    expect(p.left()).toEqual(['', '', '']);
    p.fit.update(true);
    expect(p.left().every((s) => s !== '')).toBe(true);
    p.fit.update(false);
    expect(p.left().map((s) => s.trim())).toEqual(['', '', '']);
  });
});

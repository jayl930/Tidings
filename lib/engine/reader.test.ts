/**
 * Gmail's reader beside our list: which rules it is laid out by and when
 * they hold, where the email starts, and which parts of it move. The page has no layout here: a small one is made of the
 * same rules. In a real browser: e2e/v2-parity.mjs.
 */
import { Window } from 'happy-dom';
import { describe, expect, it, vi } from 'vitest';
import { setStage, STAGE } from './column';
import { emailParts, inScroller, installReader, readerCss, ReaderFit, removeReader, scrollerAt, scrollerOf, shownOff, turningIn, turningParts } from './reader';

const RULES = [...readerCss().replace(/@keyframes[^\n]*\n/, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector!.trim(), body: body!.trim() }));
const body = (part: string): string => RULES.filter((r) => r.selector.includes(part)).map((r) => r.body).join(' ');

const CARD = { left: 500, top: 64 };

/**
 * Gmail's column with an email, as Gmail builds it; `own`: how far in from
 * the column's edge Gmail's reader itself starts the email; `coming`: how
 * far right of its place it shows, with its buttons, while it comes in;
 * `icons`: Gmail's own at the end of the subject's row are there; `tops`: how
 * far down the buttons stand that are on show.
 */
function page(o: { own?: number; coming?: number; aside?: number; icons?: boolean; tops?: number[] } = {}) {
  const doc = new Window().document as unknown as Document;
  const { own = 46, coming = 0, aside = 0, icons = true, tops = [] } = o;
  const email = (n: number) => `<div class="id"><div class="nH a98"><div class="nH"><div class="V8djrc"><div><div class="ha"><h2 class="hP" data-thread-perm-id="${n}">Subject ${n}</h2></div></div>${icons ? '<div class="bHJ"><div aria-label="Print all"></div></div>' : ''}</div></div><div class="bh"><div class="a3s">Text</div></div></div></div>`;
  doc.body.innerHTML = `<div class="nH bkK"><div class="nH"><div><div class="aeH"><div class="G-atb"><div gh="mtb"><div class="G-tF"><div class="G-Ni"><div class="T-I" act="7"></div></div></div></div></div></div><div class="AO"><div class="Tm"><div class="aeF"><div role="main">${email(1)}</div></div></div></div></div></div></div>`;
  const q = (s: string): HTMLElement => doc.querySelector<HTMLElement>(s)!;
  const state = { own, tops, told: null as (() => void) | null };
  if (coming) q('.AO').style.setProperty('translate', `${coming}px 0`);
  const proto = doc.defaultView!.HTMLElement.prototype as unknown as HTMLElement;
  q('.G-Ni').innerHTML = '<div class="T-I" act="7"></div>'.repeat(Math.max(1, tops.length));
  proto.getBoundingClientRect = function (this: HTMLElement): DOMRect {
    const top = this.matches('.T-I') ? state.tops[[...this.parentElement!.children].indexOf(this)] : undefined;
    if (top !== undefined) return { left: CARD.left, top, width: 20, height: 20 } as DOMRect;
    const left = this.matches('h2') ? CARD.left + state.own + (parseFloat(q('.nH.bkK > .nH').style.getPropertyValue('--tidings-inset')) || 0) + coming - aside : CARD.left;
    return { left, top: CARD.top, width: 0, height: 0 } as DOMRect;
  };
  Object.defineProperty(q('.Tm'), 'scrollLeft', { value: aside });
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
    left: () => [q('.aeH'), q('.ha'), q('.nH.bkK > .nH')].map((el) => el.style.cssText.trim()),
    /** How far in from the column's edge the subject stands, once it has come in. */
    start: () => q('h2').getBoundingClientRect().left - CARD.left - coming + aside,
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

  it('have a bar at the top with the buttons in it, and the email under it: what scrolls begins there', () => {
    const [bar, scrolls] = [' div.aeH', ' div.Tm'].map((end) => RULES.find((r) => r.selector.endsWith(end))!.body);
    expect(bar).toMatch(/^position: absolute !important; z-index: 1; top: 0; left: 0; right: 0;.* height: var\(--tidings-bar-high, 60px\) !important; .* padding: 20px .* align-items: flex-start;/);
    // (Gmail's buttons are 20px high, and hear the mouse 10px around that.)
    expect(body('div.aeH .G-tF')).toContain('row-gap: 20px;');
    expect(scrolls).toMatch(/^box-sizing: border-box !important; border-top: var\(--tidings-bar-high, 60px\) solid #fff !important;/);
    expect(body('div[role="main"]:has(h2.hP)')).toContain('padding-left: var(--tidings-inset, 0px) !important');
    // (Back has the room left of them: they begin 8px after it at the least.)
    expect(body('.G-Ni:has(.T-I:is([act="19"], [data-tidings-back]))')).toBe('position: absolute; top: 20px; left: clamp(14px, calc(100% - 455px), 28px); margin: 0 !important; padding: 0 !important;');
    expect(bar).toContain('clamp(42px, ');
  });

  it('nothing in the bar goes by the email: only the line under it comes, by the browser itself, once the email is scrolled', () => {
    // (It is the end of that motion: under an email too short to be scrolled, which has no timeline, there is none.)
    expect(readerCss()).toContain('@keyframes tidings-line { 0% { border-color: transparent; } 0.002%, 100% { border-color: #0000001f; } }');
    expect(RULES.find((r) => r.selector.endsWith(' div.aeH'))!.body).toContain('border-bottom: 1px solid transparent;');
    expect(readerCss().match(/@keyframes/g)).toHaveLength(1);
    expect(body('div.Tm')).toContain('scroll-timeline: --tidings-read block');
    expect(RULES.find((r) => r.selector.endsWith(' div.aeH'))!.body).toContain('animation: tidings-line linear forwards; animation-timeline: --tidings-read;');
    expect(RULES.some((r) => r.body.includes('timeline-scope: --tidings-read'))).toBe(true);
  });

  it("have Gmail's own icons in that bar: placed by what is around the part that scrolls, which nothing of ours in between may be", () => {
    expect(body('div.Tm div.bHJ')).toMatch(/^position: absolute !important; z-index: 2; top: 10px; right: 14px;/);
    for (const { selector, body: its } of RULES.filter((r) => !/div\.(aeH|bHJ)|btDi4d|> div\.nH$|STILL|still/.test(r.selector))) expect(its, selector).not.toMatch(/position:|transform|translate|contain:|filter/);
  });

  it('cut a subject off after two lines, and keep a line for the chips where none are there yet', () => {
    expect(RULES.find((r) => r.selector.endsWith('.ha > h2.hP'))!.body).toContain('-webkit-line-clamp: 2; overflow: hidden;');
    expect(body(' > h2.hP + *')).toContain('min-height: 24px;');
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
      const p = page({ own });
      p.fit.update(true);
      expect(p.start(), `${own}`).toBe(72);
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
    }
    // One that starts elsewhere itself: measured in the step that says it is up, before anything tells of a size.
    p.next();
    p.state.own = 40;
    p.fit.update(true);
    expect(p.start()).toBe(72);
    p.fit.update(false);
    expect(p.state.told).toBeNull();
  });

  it('an email that is still coming in, from a little to the right, is measured where it will stand, and so is one that is scrolled aside', () => {
    for (const o of [{ coming: 16 }, { aside: 30 }]) {
      const p = page(o);
      p.fit.update(true);
      expect(p.start(), JSON.stringify(o)).toBe(72);
    }
  });

  it('the bar is higher by each further line its buttons take in a narrow column, and Gmail has none of that once it does not stand beside our list', () => {
    const p = page({ own: 72, tops: [84, 84, 84] });
    const high = (): string => p.doc.querySelector<HTMLElement>('.nH.bkK > .nH')!.style.getPropertyValue('--tidings-bar-high');
    p.fit.update(true);
    expect(high()).toBe('60px');
    for (const [tops, is] of [[[84, 84, 124], '100px'], [[84, 124, 164], '140px'], [[84, 84, 84], '60px'], [[84, 84, 124], '100px']] as const) {
      p.state.tops = [...tops];
      p.state.told!();
      expect(high()).toBe(is);
    }
    p.fit.update(false);
    expect(high()).toBe('');
  });

  it('nothing is left on it once it does not stand beside our list, and nothing is put on it elsewhere', () => {
    const p = page();
    setStage(p.doc, 'read');
    p.fit.update(false);
    expect(p.left()).toEqual(['', '', '']);
    p.fit.update(true);
    expect(p.left()).toEqual(['', '', '--tidings-inset: 26px;']);
    p.fit.update(false);
    expect(p.left()).toEqual(['', '', '']);
  });
});

describe('what moves', () => {
  const names = (els: HTMLElement[]): string[] => els.map((el) => el.className || el.firstElementChild!.className);

  it("from one email to the next: the subject and the messages, and neither the bar nor a box with Gmail's own icons in it", () => {
    const { doc } = page();
    expect(names(turningParts(doc))).toEqual(['ha', 'bh']);
    for (const part of turningParts(doc)) expect(part.querySelector('.bHJ')).toBeNull();
    // (Without them there all of the email is one part.)
    expect(names(turningParts(page({ icons: false }).doc))).toEqual(['aeF']);
    // Nor a view Gmail keeps beside the email.
    const beside = page().doc;
    beside.querySelector('.id')!.insertAdjacentHTML('afterend', '<div class="kept"></div>');
    expect(names(turningParts(beside))).toEqual(['ha', 'bh']);
    expect(turningIn(new Window().document.createElement('div') as unknown as HTMLElement)).toEqual([]);
  });

  it("with the page, as an email comes up: the box Gmail's own icons are placed by, and the bar", () => {
    expect(names(emailParts(page().doc))).toEqual(['AO', 'aeH']);
  });

  it('and how far off its place it shows is read there', () => {
    const { doc } = page({ coming: 16 });
    turningParts(doc)[0]!.style.setProperty('translate', '0 -10px');
    expect(shownOff(doc.querySelector<HTMLElement>('.Tm')!)).toEqual({ aside: 16, down: -10 });
  });
});

describe('what scrolls the email', () => {
  it('is what a wheel or a scroll is told of, where that is in it or is it, and nothing beside it is', () => {
    const { doc } = page();
    const ours = doc.body.appendChild(doc.createElement('div'));
    ours.innerHTML = '<div class="tf"><table><tbody><tr><td>a row of ours</td></tr></tbody></table></div>';
    const el = scrollerOf(doc)!;
    expect(el.className).toBe('Tm');
    const at = (sel: string): Element => doc.querySelector(sel)!;
    expect([el, at('h2.hP'), at('h2.hP').firstChild, at('.aeF')].map((node) => scrollerAt(doc, node))).toEqual([el, el, el, el]);
    expect([at('.tf'), at('td'), at('td').firstChild, at('.aeH'), doc.body, doc, doc.defaultView, null].map((node) => scrollerAt(doc, node as EventTarget | null))).toEqual(Array(8).fill(null));
  });

  it('beside it the page is not gone through: nothing of an email is asked for a wheel over our list', () => {
    const { doc } = page();
    const ours = doc.body.appendChild(doc.createElement('div'));
    const asked = vi.fn(doc.querySelector.bind(doc));
    Object.defineProperty(doc, 'querySelector', { configurable: true, value: asked });
    expect([inScroller(ours), scrollerAt(doc, ours), asked.mock.calls.length]).toEqual([false, null, 0]);
    expect([inScroller(doc.querySelector('h2.hP')), scrollerAt(doc, scrollerOf(doc))?.className]).toEqual([true, 'Tm']);
  });

  it('with no email up none does, in a list of Gmail\'s own as little as in ours', () => {
    const { doc } = page();
    doc.querySelector('[role="main"]')!.innerHTML = '<table class="F cf zt"><tbody><tr class="zA"><td>a row of Gmail\'s</td></tr></tbody></table>';
    expect([inScroller(doc.querySelector('tr.zA')), scrollerAt(doc, doc.querySelector('tr.zA')), scrollerAt(doc, doc.querySelector('.Tm'))]).toEqual([true, null, null]);
  });
});

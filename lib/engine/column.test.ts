/**
 * Where our list stands on Gmail's page, and how Gmail's column gives way.
 * The page here is Gmail's row as it was looked up live (2026-12-24): its
 * menu, then the one column with everything else, with the split layout's
 * list, divider and pane in it.
 */
import { Window } from 'happy-dom';
import { describe, expect, it, vi } from 'vitest';
import { BEHIND, FIRST, cardColor, DIVIDE_ID, gmailColumn, HOST_ID, inColumn, installStage, isDark, middleOf, mount, OURS_LOADS, PANE_ID, PANEL, PANEL_ID, PANEL_W, panelOf, RAIL_W, setBehind, setDark, setGlide, setLoads, setPanel, setStage, splitOf, STAGE, stageCss, stageOf, THEME, unclaimed, unmount } from './column';

function page(body: string): Document {
  const win = new Window({ url: 'https://mail.google.com/mail/u/0/' });
  win.document.body.innerHTML = body;
  return win.document as unknown as Document;
}

const GMAIL = `<div class="nH"><div class="nH aqk aql bkL" id="row"><div class="aeN">sidebar</div><div class="nH bkK"><div class="aeF"><div class="nH">
  <div class="bGI nH oy8Mbf S4" role="main"><div class="Nr UI vy Nm"><div class="Nu tf aZ6" style="flex-grow: 39.4107; height: 799px;"><table class="F cf zt"><tbody></tbody></table></div><div class="Nt"></div><div class="Nu S3 aZ6" style="flex-grow: 60.5893; height: 799px;"></div></div></div>
</div></div></div></div></div>`;

const ids = (doc: Document): string[] => [...doc.getElementById('row')!.children].map((el) => el.id || el.className);

const OURS = [PANEL_ID, HOST_ID, DIVIDE_ID, PANE_ID];

describe("our places in Gmail's row", () => {
  it("are in front of Gmail's column: the panel's, the list's, the divider, then the empty pane of the split layout", () => {
    const doc = page(GMAIL);
    const places = mount(doc)!;
    expect(ids(doc)).toEqual(['aeN', ...OURS, 'nH bkK']);
    expect(places.panel.id).toBe(PANEL_ID);
    expect(places.host.id).toBe(HOST_ID);
    expect(places.divide.id).toBe(DIVIDE_ID);
    expect(places.pane.id).toBe(PANE_ID);
    // The list's place has, above the rows: the place of the bundle's header, then a band where Gmail's list has its toolbar.
    expect([...places.host.children].map((el) => el.className)).toEqual(['tidings-head', 'tidings-band']);
    expect(places.head).toBe(places.host.firstElementChild);
    // Asked for again: the same ones, where they are.
    const again = mount(doc)!;
    expect(again).toBe(places);
    expect(ids(doc)).toEqual(['aeN', ...OURS, 'nH bkK']);
  });

  it('are not made while Gmail has no column yet', () => {
    const doc = page('<div id="loading">Loading Gmail</div>');
    expect(gmailColumn(doc)).toBeNull();
    expect(mount(doc)).toBeNull();
    expect(doc.getElementById(HOST_ID)).toBeNull();
  });

  it("tell where Gmail's column is while they stand before it: the page is not gone through for that, nor for what is in the column", () => {
    const doc = page(GMAIL);
    const column = doc.querySelector<HTMLElement>('.bkK')!;
    // With none of ours there it is looked for, and with no column what would be in it is asked of the whole page.
    expect([gmailColumn(doc), inColumn(doc)]).toEqual([column, column]);
    expect(inColumn(page('<div id="loading">Loading Gmail</div>')).nodeType).toBe(9);
    const { pane } = mount(doc)!;
    let asked = 0;
    const ask = doc.querySelector.bind(doc) as (sel: string) => unknown;
    Object.defineProperty(doc, 'querySelector', { configurable: true, value: (sel: string) => (asked++, ask(sel)) });
    expect([gmailColumn(doc), inColumn(doc)]).toEqual([column, column]);
    expect(asked).toBe(0);
    // Gmail puts something of its own between: what comes after ours is not its column, and the page says where that is.
    doc.getElementById('row')!.insertBefore(doc.createElement('section'), column);
    expect(pane.nextElementSibling).not.toBe(column);
    expect(gmailColumn(doc)).toBe(column);
    expect(asked).toBe(1);
  });

  it("are put back in front of Gmail's column when Gmail moved them from there", () => {
    const doc = page(GMAIL);
    const { host, pane } = mount(doc)!;
    const row = doc.getElementById('row')!;
    // Gmail puts something of its own between, and its column in front.
    row.insertBefore(doc.createElement('section'), pane);
    row.insertBefore(row.querySelector('.bkK')!, host);
    const places = mount(doc)!;
    expect(places.host).toBe(host);
    expect(ids(doc)).toEqual(['aeN', ...OURS, 'nH bkK', '']);
  });

  it('are made again in the row Gmail built anew without them', () => {
    const doc = page(GMAIL);
    mount(doc);
    // Gmail's row is made anew around its own parts: ours stay behind in the old one, off the page.
    const row = doc.getElementById('row')!;
    const fresh = doc.createElement('div');
    fresh.id = 'row';
    fresh.className = row.className;
    fresh.append(row.querySelector('.aeN')!, row.querySelector('.bkK')!);
    row.replaceWith(fresh);
    expect(ids(doc)).toEqual(['aeN', 'nH bkK']);
    const places = mount(doc)!;
    expect(places.host.isConnected).toBe(true);
    expect(ids(doc)).toEqual(['aeN', ...OURS, 'nH bkK']);
    expect(doc.querySelectorAll('#' + HOST_ID).length).toBe(1);
  });

  it('take the place of ones an earlier run of this code left on the page', () => {
    const doc = page(GMAIL);
    // The extension was reloaded under the tab: what the code before it put there is still in the row.
    const row = doc.getElementById('row')!;
    for (const id of OURS) {
      const old = doc.createElement('div');
      old.id = id;
      old.textContent = 'old';
      row.insertBefore(old, row.querySelector('.bkK'));
    }
    const places = mount(doc)!;
    expect(ids(doc)).toEqual(['aeN', ...OURS, 'nH bkK']);
    expect(places.host.textContent).toBe('');
    for (const id of OURS) expect(doc.querySelectorAll('#' + id).length, id).toBe(1);
  });

  it("are taken off the page with everything of ours: Gmail's page as it is without us", () => {
    const doc = page(GMAIL);
    const before = doc.documentElement.outerHTML;
    installStage(doc);
    mount(doc);
    setStage(doc, 'list');
    setPanel(doc, 'wide');
    setGlide(doc, true);
    setBehind(doc, true);
    setDark(doc, true);
    unmount(doc);
    expect(doc.documentElement.outerHTML).toBe(before);
  });

  it("are taken off with the mark on Gmail's notice that it loads, too", () => {
    const doc = page(`<div class="vY nq"><div class="vh">Loading...</div></div>${GMAIL}`);
    const before = doc.documentElement.outerHTML;
    installStage(doc);
    mount(doc);
    setLoads(doc, true);
    expect(doc.documentElement.outerHTML).not.toBe(before);
    unmount(doc);
    expect(doc.documentElement.outerHTML).toBe(before);
  });

  it("say Gmail's theme by one word on the root of the page: dark, or nothing for a light one", () => {
    const doc = page(GMAIL);
    expect(doc.documentElement.hasAttribute(THEME)).toBe(false);
    setDark(doc, true);
    expect(doc.documentElement.getAttribute(THEME)).toBe('dark');
    setDark(doc, true);
    expect(doc.documentElement.getAttribute(THEME)).toBe('dark');
    setDark(doc, false);
    expect(doc.documentElement.hasAttribute(THEME)).toBe(false);
  });

  it('are put back in their order when one of them was moved', () => {
    const doc = page(GMAIL);
    const places = mount(doc)!;
    // The panel's place ends up behind the list's.
    doc.getElementById('row')!.insertBefore(places.panel, places.divide);
    expect(ids(doc)).toEqual(['aeN', HOST_ID, PANEL_ID, DIVIDE_ID, PANE_ID, 'nH bkK']);
    expect(mount(doc)).toBe(places);
    expect(ids(doc)).toEqual(['aeN', ...OURS, 'nH bkK']);
  });
});

describe('what is on show', () => {
  it('is one word on the root of the page', () => {
    const doc = page(GMAIL);
    expect(stageOf(doc)).toBeNull();
    setStage(doc, 'list');
    expect(doc.documentElement.getAttribute(STAGE)).toBe('list');
    expect(stageOf(doc)).toBe('list');
    setStage(doc, 'read-split');
    expect(stageOf(doc)).toBe('read-split');
    setStage(doc, null);
    expect(doc.documentElement.hasAttribute(STAGE)).toBe(false);
  });

  it("has Gmail's notice that it loads out of sight by a mark on the notice itself, and on nothing else", () => {
    const doc = page(`<div class="vY nq"><div class="vh">Loading...</div></div><div id="in"><div class="vY"></div></div><span class="vY"></span>${GMAIL}`);
    const marked = (): string[] => [...doc.querySelectorAll(`[${OURS_LOADS}]`)].map((el) => `${el.parentElement!.localName} > ${el.localName}.${el.className.replace(/ /g, '.')}`);
    setLoads(doc, true);
    expect(marked()).toEqual(['body > div.vY.nq']);
    // (Gmail shows it, and hides it again: by its class, which is Gmail's own.)
    doc.querySelector('body > div.vY')!.className = 'vY';
    setLoads(doc, true);
    expect(marked()).toEqual(['body > div.vY']);
    setLoads(doc, false);
    expect(marked()).toEqual([]);
  });

  it('has that mark nowhere on the root: by a rule that hangs on the root and ends in any element, every element of the page has its style worked out anew', () => {
    const doc = page(`<div class="vY nq"></div>${GMAIL}`);
    setLoads(doc, true);
    expect(doc.documentElement.hasAttribute(OURS_LOADS)).toBe(false);
    const rules = stageCss().split('}').map((rule) => rule.split('{')[0]!).filter((selector) => selector.includes(OURS_LOADS));
    expect(rules.map((selector) => selector.trim())).toEqual([`body > div.vY[${OURS_LOADS}], body > div.vY[${OURS_LOADS}] *`]);
  });

  it('puts that mark there without going through the page, and says nothing to the page where it stands as it is', async () => {
    const doc = page(`<div class="vY nq"></div>${GMAIL}`);
    let told = 0;
    const seen = new doc.defaultView!.MutationObserver(() => void told++);
    seen.observe(doc.documentElement, { attributes: true, subtree: true });
    const asked = vi.fn();
    for (const name of ['querySelector', 'querySelectorAll'] as const) Object.defineProperty(doc, name, { configurable: true, value: asked });
    for (let i = 0; i < 8; i++) setLoads(doc, true);
    await Promise.resolve();
    expect([asked.mock.calls.length, seen.takeRecords().length + told]).toEqual([0, 1]);
    for (let i = 0; i < 8; i++) setLoads(doc, false);
    await Promise.resolve();
    seen.disconnect();
    expect(asked).not.toHaveBeenCalled();
  });

  it('goes by one style sheet, put on the page once', () => {
    const doc = page(GMAIL);
    installStage(doc);
    installStage(doc);
    const sheets = doc.querySelectorAll('style#tidings-stage');
    expect(sheets.length).toBe(1);
    expect(sheets[0]!.textContent).toBe(stageCss());
  });

  /** The declarations of the rules whose selector has all of `parts`. */
  const rules = (...parts: string[]): string =>
    [...stageCss().matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, selector]) => parts.every((p) => selector!.split(',').some((one) => one.includes(p))))
      .map(([, , body]) => body!.trim())
      .join(' ');

  it("lets Gmail's column give way by its width, never by taking it out of the page", () => {
    for (const stage of ['list', 'list-split']) {
      const css = rules(`[${STAGE}="${stage}"]`, 'div.nH.bkK');
      expect(css, stage).toContain('width: 0 !important');
      expect(css, stage).toContain('flex: 0 0 0px !important');
      expect(css, stage).toContain('overflow: hidden !important');
    }
    expect(stageCss()).not.toMatch(/div\.nH\.bkK[^{]*\{[^}]*display\s*:\s*none/);
  });

  it("gives Gmail's column, alone on show, the margin Gmail gives it when nothing of ours stands before it", () => {
    for (const stage of ['boot', 'native', 'read']) expect(rules(`[${STAGE}="${stage}"]`, 'div.nH.bkK'), stage).toContain('margin-left: 16px');
    for (const stage of ['list', 'list-split', 'read-split']) expect(rules(`[${STAGE}="${stage}"]`, 'div.nH.bkK'), stage).not.toContain('margin-left: 16px');
    // With the panel before it, it starts where the panel ends: the margin is for the page without the panel alone.
    for (const stage of ['boot', 'native', 'read']) {
      expect(rules(`:not([${PANEL}])[${STAGE}="${stage}"]`, 'div.nH.bkK'), stage).toContain('margin-left: 16px');
      expect(stageCss(), stage).not.toMatch(new RegExp(`html\\[${STAGE}="${stage}"\\] div\\.nH\\.bkK[^{]*\\{[^}]*margin-left: 16px`));
    }
  });

  it("keeps Gmail's column out of sight before anything of ours is there, and lets it come back by itself", () => {
    const css = rules(`[${STAGE}="boot"]`, 'div.nH.bkK');
    expect(css).toContain('visibility: hidden');
    expect(css).toMatch(/animation: tidings-boot 0s linear \d+s forwards/);
    expect(stageCss()).toMatch(/@keyframes tidings-boot \{ to \{ visibility: visible; \} \}/);
  });

  it("leaves Gmail's card empty where nothing of ours stands in front of what Gmail has open for us", () => {
    // (All that is in the card, and not the card: its place and its colour stay.)
    expect(rules(`html[${BEHIND}][${STAGE}="native"] div.nH.bkK > div.nH > *`)).toBe('visibility: hidden !important;');
    // Everywhere else our own list is in front of it, or it is the user's.
    expect(stageCss().split(BEHIND).length - 1).toBe(1);
  });

  const STAGES = ['list', 'list-split', 'read', 'read-split', 'native', 'boot'];
  const shown = (stage: string, id: string) => /display: (flex|block)/.test(rules(`[${STAGE}="${stage}"] #${id}`));

  it('shows our list across the page or beside the pane or the email, and not at all with an email alone', () => {
    expect(rules(`#${HOST_ID}`, `#${DIVIDE_ID}`, `#${PANE_ID}`)).toContain('display: none');
    expect(STAGES.filter((s) => shown(s, HOST_ID))).toEqual(['list', 'list-split', 'read-split']);
    expect(STAGES.filter((s) => shown(s, DIVIDE_ID))).toEqual(['list-split', 'read-split']);
    expect(STAGES.filter((s) => shown(s, PANE_ID))).toEqual(['list-split']);
    expect(rules(`[${STAGE}="list"]`, '#' + HOST_ID)).toContain('flex: 1 1 auto');
  });

  it('looks in the first moment of a tab as it is about to, where that is known: as with our list there, or with an empty card of Gmail\'s', () => {
    const all = [...stageCss().matchAll(/([^{}]+)\{/g)].map(([, selector]) => selector!.split(',').map((one) => one.trim()));
    for (const stage of ['list', 'list-split'])
      for (const one of all.flat().filter((x) => x.startsWith(`html[${STAGE}="${stage}"]`))) {
        const first = one.replace(`[${STAGE}="${stage}"]`, `[${STAGE}="boot"][${FIRST}="${stage}"]`);
        expect(all.find((rule) => rule.includes(one)), one).toContain(first);
      }
    const email = `html[${STAGE}="boot"][${FIRST}="email"] div.nH.bkK`;
    expect(rules(`${email} > div.nH > *`)).toMatch(/^visibility: hidden; animation: tidings-boot 0s linear \d+s forwards;$/);
    expect(stageCss()).toContain(`${email} { visibility: visible; animation: none; }`);
  });

  it('keeps rows of ours that are drawn in that first moment out of sight, but not the header and the band over them', () => {
    expect(stageCss()).toContain(`html[${STAGE}="boot"] #${HOST_ID} > :not(.tidings-head):not(.tidings-band) { visibility: hidden; }`);
    expect(rules(`#${HOST_ID} > :not(.tidings-head)`)).toBe('visibility: hidden;');
  });

  it("are put there by the first script once Gmail's menu is in its row, and gone on with by the next one, which shares nothing with it but the page", async () => {
    expect(mount(page(GMAIL), true)).toBeNull();
    const doc = page(GMAIL.replace('sidebar', '<div role="navigation"></div>'));
    const first = mount(doc, true)!;
    first.head.textContent = 'Home';
    vi.resetModules();
    const next = await import('./column');
    expect(next.mount).not.toBe(mount);
    expect(next.unclaimed(doc)).toBe(true);
    const then = next.mount(doc)!;
    for (const name of ['panel', 'host', 'head', 'band', 'divide', 'pane'] as const) expect(then[name] === first[name], name).toBe(true);
    expect([next.unclaimed(doc), unclaimed(doc), then.head.textContent, ids(doc)]).toEqual([false, false, 'Home', ['aeN', ...OURS, 'nH bkK']]);
  });

  it("shares the width beside our list as Gmail's split layout does: by the ratio, with its least widths", () => {
    for (const stage of ['list-split', 'read-split']) {
      const css = rules(`[${STAGE}="${stage}"]`, '#' + HOST_ID);
      expect(css, stage).toContain('flex: var(--tidings-list-grow, 40) 0 0px');
      expect(css, stage).toContain('min-width: 360px');
    }
    const pane = rules(`[${STAGE}="list-split"]`, '#' + PANE_ID);
    expect(pane).toContain('flex: var(--tidings-pane-grow, 60) 0 0px');
    expect(pane).toContain('min-width: 344px');
    // With an email up Gmail's column has the pane's share, and its card no round corners towards our list.
    const column = rules(`[${STAGE}="read-split"]`, 'div.nH.bkK');
    expect(column).toContain('flex: var(--tidings-pane-grow, 60) 0 0px !important');
    expect(column).toContain('min-width: 344px !important');
    expect(column).toContain('margin-left: 0 !important');
    expect(rules(`[${STAGE}="read-split"]`, 'div.nH.bkK > div.nH')).toContain('border-top-left-radius: 0 !important');
  });

  it('draws the divider as it was approved: 3px wide, a 1px line in its middle, in the colour for the theme', () => {
    for (const stage of ['list-split', 'read-split']) {
      const css = rules(`[${STAGE}="${stage}"]`, '#' + DIVIDE_ID);
      expect(css, stage).toContain('flex: 0 0 3px');
      expect(css, stage).toContain('background: linear-gradient(var(--tidings-divide), var(--tidings-divide)) center / 1px 100% no-repeat var(--tidings-card, #fff)');
      expect(css, stage).not.toContain('border');
    }
    const line = (css: string) => /--tidings-divide: ([^;]+);/.exec(css)?.[1];
    const all = [...stageCss().matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => [selector!.trim(), body!] as const);
    expect(line(all.find(([selector]) => selector === `#${DIVIDE_ID}`)![1])).toBe('#e3e6ea');
    expect(line(all.find(([selector]) => selector === `html[${THEME}="dark"] #${DIVIDE_ID}`)![1])).toBe('#ffffff1f');
  });

  it("never lets our elements make Gmail's row higher: their content does not count for their size", () => {
    const css = rules(`#${PANEL_ID}`, `#${HOST_ID}`, `#${DIVIDE_ID}`, `#${PANE_ID}`);
    expect(css).toContain('contain: size');
    expect(css).toContain('align-self: stretch');
    // As Gmail's card: 16px above the window's bottom, nothing at the right.
    expect(css).toContain('margin: 0 0 16px 0');
  });

  it('has above the rows the header of the bundle, at least 60px high, and a band of 38px: that is where the rows start', () => {
    expect(rules(`#${HOST_ID} > .tidings-head`)).toContain('min-height: 60px');
    expect(rules(`#${HOST_ID} > .tidings-head`)).toContain('flex: 0 0 auto');
    expect(rules(`#${HOST_ID} > .tidings-band`)).toContain('flex: 0 0 38px');
  });
});

describe('the panel of bundles', () => {
  /** The declarations of the rules whose selector has all of `parts`. */
  const rules = (...parts: string[]): string =>
    [...stageCss().matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, selector]) => parts.every((p) => selector!.split(',').some((one) => one.includes(p))))
      .map(([, , body]) => body!.trim())
      .join(' ');

  it('stands wide, folded to its rail, or not at all: one word on the root of the page', () => {
    const doc = page(GMAIL);
    expect(panelOf(doc)).toBeNull();
    setPanel(doc, 'wide');
    expect(doc.documentElement.getAttribute(PANEL)).toBe('wide');
    expect(panelOf(doc)).toBe('wide');
    setPanel(doc, 'rail');
    expect(panelOf(doc)).toBe('rail');
    setPanel(doc, null);
    expect(doc.documentElement.hasAttribute(PANEL)).toBe(false);
  });

  it('is out of sight without that word, and takes its width by it: the one the user set, or the rail', () => {
    expect(rules(`#${PANEL_ID}`, `#${HOST_ID}`)).toContain('display: none');
    expect(rules(`html[${PANEL}] #${PANEL_ID}`)).toContain('display: block');
    const wide = rules(`[${PANEL}="wide"]`, '#' + PANEL_ID);
    expect(wide).toContain(`flex: 0 0 var(--tidings-panel-w, ${PANEL_W}px)`);
    expect(wide).toContain(`width: var(--tidings-panel-w, ${PANEL_W}px)`);
    const rail = rules(`[${PANEL}="rail"]`, '#' + PANEL_ID);
    expect(rail).toContain(`flex: 0 0 ${RAIL_W}px`);
    expect(rail).toContain(`width: ${RAIL_W}px`);
    expect([PANEL_W, RAIL_W]).toEqual([264, 64]);
  });

  it("has the card's colour faintly tinted and the card's rounding on its left side", () => {
    const css = rules('#' + PANEL_ID);
    expect(css).toContain('background: color-mix(in srgb, var(--tidings-card, #fff) 96%, #6f8fbf)');
    expect(css).toContain('border-radius: 16px 0 0 16px');
  });

  it('leaves no margin between it and our list: the list has its left margin only without the panel', () => {
    expect(rules(`html:not([${PANEL}]) #${HOST_ID}`)).toContain('margin-left: 16px');
    expect(stageCss()).not.toMatch(new RegExp(`html\\[${STAGE}="[a-z-]+"\\] #${HOST_ID}[^{]*\\{[^}]*margin-left`));
  });

  it('tells a dark card from a light one', () => {
    expect(isDark('rgb(32, 33, 36)')).toBe(true);
    expect(isDark('rgba(31, 31, 31, 1)')).toBe(true);
    expect(isDark('rgb(255, 255, 255)')).toBe(false);
    expect(isDark('rgb(246, 248, 252)')).toBe(false);
    // Green counts most, blue least.
    expect(isDark('rgb(0, 170, 0)')).toBe(true);
    expect(isDark('rgb(0, 190, 0)')).toBe(false);
    expect(isDark('rgb(0, 0, 255)')).toBe(true);
    expect(isDark('')).toBe(false);
    expect(isDark('transparent')).toBe(false);
  });
});

describe("what our list takes from Gmail's view", () => {
  it('the colour of the card it stands on', () => {
    const doc = page(GMAIL);
    const view = doc.querySelector<HTMLElement>('div.bGI')!;
    expect(cardColor(view)).toBeNull();
    doc.querySelector<HTMLElement>('.aeF')!.style.backgroundColor = 'rgb(32, 33, 36)';
    expect(cardColor(view)).toBe('rgb(32, 33, 36)');
    // The nearest one counts.
    view.style.backgroundColor = 'rgb(255, 255, 255)';
    expect(cardColor(view)).toBe('rgb(255, 255, 255)');
  });

  it("how Gmail's split layout shares the width between the list and the pane", () => {
    const doc = page(GMAIL);
    const view = doc.querySelector<HTMLElement>('div.bGI')!;
    expect(splitOf(view)).toEqual({ list: 39.4107, pane: 60.5893 });
    // Gmail has not written its numbers yet: nothing to go by.
    const list = view.querySelector<HTMLElement>('.Nu.tf')!;
    list.style.flexGrow = '';
    expect(splitOf(view)).toBeNull();
    list.style.flexGrow = '50';
    view.querySelector<HTMLElement>('.Nu.S3')!.style.flexGrow = '50';
    expect(splitOf(view)).toEqual({ list: 50, pane: 50 });
    // Not the split layout: nothing to share.
    view.querySelector('.Nr')!.className = 'Nr UI vy S2';
    expect(splitOf(view)).toBeNull();
  });
});

describe('the middle of the page, for what is laid over it', () => {
  /** The page with a box for each part of the row that has one. */
  function laid(boxes: Record<string, [left: number, top: number, width: number, height: number]>): Document {
    const doc = page(GMAIL);
    mount(doc);
    for (const [css, [left, top, width, height]] of Object.entries(boxes)) {
      const el = doc.querySelector(css)!;
      el.getBoundingClientRect = () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => null }) as DOMRect;
    }
    return doc;
  }
  const HOST = '#' + HOST_ID;
  const BAND = `${HOST} > .tidings-band`;

  it('is our list, from the top of the toolbar over it', () => {
    const doc = laid({ [HOST]: [320, 64, 900, 800], [BAND]: [320, 124, 900, 38], 'div.bkK': [1220, 64, 0, 800] });
    setStage(doc, 'list');
    expect(middleOf(doc)).toEqual({ left: 320, top: 64, width: 900 });
  });

  it('is our list with the empty pane beside it, or with the email beside it', () => {
    const doc = laid({ [HOST]: [320, 64, 400, 800], [BAND]: [320, 124, 400, 38], ['#' + PANE_ID]: [723, 64, 600, 800], 'div.bkK': [723, 64, 597, 800] });
    setStage(doc, 'list-split');
    expect(middleOf(doc)).toEqual({ left: 320, top: 64, width: 1003 });
    setStage(doc, 'read-split');
    expect(middleOf(doc)).toEqual({ left: 320, top: 64, width: 1000 });
  });

  it("is what Gmail shows while none of our list is on show: the email, or a place of Gmail's own", () => {
    const doc = laid({ [HOST]: [0, 0, 0, 0], 'div.bkK': [320, 64, 1000, 800], 'div.bGI': [320, 112, 1000, 752] });
    for (const s of ['read', 'native'] as const) {
      setStage(doc, s);
      expect(middleOf(doc), s).toEqual({ left: 320, top: 112, width: 1000 });
    }
  });

  it('is not known while nothing of it has a box', () => {
    const doc = laid({ [HOST]: [0, 0, 0, 0], 'div.bkK': [0, 0, 0, 0], 'div.bGI': [0, 0, 0, 0] });
    for (const s of ['list', 'list-split', 'read-split', 'read', 'native', null] as const) {
      setStage(doc, s);
      expect(middleOf(doc), String(s)).toBeNull();
    }
  });
});

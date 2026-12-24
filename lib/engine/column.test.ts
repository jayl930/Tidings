/**
 * Where our list stands on Gmail's page, and how Gmail's column gives way.
 * The page here is Gmail's row as it was looked up live (2026-12-23): its
 * sidebar, then the one column with everything else.
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { cardColor, gmailColumn, HOST_ID, installStage, mount, PANE_ID, setStage, splitWidth, STAGE, stageCss, stageOf, unmount } from './column';

function page(body: string): Document {
  const win = new Window({ url: 'https://mail.google.com/mail/u/0/' });
  win.document.body.innerHTML = body;
  return win.document as unknown as Document;
}

const GMAIL = `<div class="nH"><div class="nH aqk aql bkL" id="row"><div class="aeN">sidebar</div><div class="nH bkK"><div class="aeF"><div class="nH">
  <div class="bGI nH oy8Mbf S4" role="main"><div class="Nr UI vy Nm"><div class="Nu tf aZ6" style="width: 532px;"><table class="F cf zt"><tbody></tbody></table></div><div class="Nt"></div><div class="Nu S3"></div></div></div>
</div></div></div></div></div>`;

const ids = (doc: Document): string[] => [...doc.getElementById('row')!.children].map((el) => el.id || el.className);

describe("our places in Gmail's row", () => {
  it("are in front of Gmail's column: the list's, then the empty pane of the split layout", () => {
    const doc = page(GMAIL);
    const places = mount(doc)!;
    expect(ids(doc)).toEqual(['aeN', HOST_ID, PANE_ID, 'nH bkK']);
    expect(places.host.id).toBe(HOST_ID);
    expect(places.pane.id).toBe(PANE_ID);
    // The list's place has a band at its top where Gmail's list has its toolbar.
    expect(places.host.firstElementChild!.className).toBe('tidings-head');
    // Asked for again: the same ones, where they are.
    const again = mount(doc)!;
    expect(again.host).toBe(places.host);
    expect(again.pane).toBe(places.pane);
    expect(ids(doc)).toEqual(['aeN', HOST_ID, PANE_ID, 'nH bkK']);
  });

  it('are not made while Gmail has no column yet', () => {
    const doc = page('<div id="loading">Loading Gmail</div>');
    expect(gmailColumn(doc)).toBeNull();
    expect(mount(doc)).toBeNull();
    expect(doc.getElementById(HOST_ID)).toBeNull();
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
    expect(ids(doc)).toEqual(['aeN', HOST_ID, PANE_ID, 'nH bkK', '']);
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
    expect(ids(doc)).toEqual(['aeN', HOST_ID, PANE_ID, 'nH bkK']);
    expect(doc.querySelectorAll('#' + HOST_ID).length).toBe(1);
  });

  it("are taken off the page with everything of ours: Gmail's page as it is without us", () => {
    const doc = page(GMAIL);
    const before = doc.documentElement.outerHTML;
    installStage(doc);
    mount(doc);
    setStage(doc, 'list');
    unmount(doc);
    expect(doc.documentElement.outerHTML).toBe(before);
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
    for (const stage of ['read', 'read-split', 'native']) expect(rules(`[${STAGE}="${stage}"]`, 'div.nH.bkK'), stage).toBe('');
    expect(stageCss()).not.toMatch(/div\.nH\.bkK[^{]*\{[^}]*display\s*:\s*none/);
  });

  it("keeps Gmail's column out of sight before anything of ours is there, and lets it come back by itself", () => {
    const css = rules(`[${STAGE}="boot"]`, 'div.nH.bkK');
    expect(css).toContain('visibility: hidden');
    expect(css).toMatch(/animation: tidings-boot 0s linear \d+s forwards/);
    expect(stageCss()).toMatch(/@keyframes tidings-boot \{ to \{ visibility: visible; \} \}/);
  });

  it('shows our list across the page, at its split width beside the pane or the email, and not at all with an email alone', () => {
    const shown = (stage: string, id: string) => /display: (flex|block)/.test(rules(`[${STAGE}="${stage}"]`, '#' + id));
    expect(rules(`#${HOST_ID}`, `#${PANE_ID}`)).toContain('display: none');
    expect(['list', 'list-split', 'read', 'read-split', 'native', 'boot'].filter((s) => shown(s, HOST_ID))).toEqual(['list', 'list-split', 'read-split']);
    expect(['list', 'list-split', 'read', 'read-split', 'native', 'boot'].filter((s) => shown(s, PANE_ID))).toEqual(['list-split']);
    expect(rules(`[${STAGE}="list"]`, '#' + HOST_ID)).toContain('flex: 1 1 auto');
    for (const stage of ['list-split', 'read-split']) expect(rules(`[${STAGE}="${stage}"]`, '#' + HOST_ID), stage).toContain('flex: 0 0 var(--tidings-split, 40%)');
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

  it("the width of the list in Gmail's split layout", () => {
    const doc = page(GMAIL);
    const view = doc.querySelector<HTMLElement>('div.bGI')!;
    expect(splitWidth(view)).toBe('532px');
    const list = view.querySelector<HTMLElement>('.Nu.tf')!;
    list.style.width = '40%';
    expect(splitWidth(view)).toBeNull();
    list.style.width = '';
    expect(splitWidth(view)).toBeNull();
    // Not a split layout: no width to take.
    view.querySelector('.Nr')!.className = 'Nr UI vy S2';
    list.style.width = '900px';
    expect(splitWidth(view)).toBeNull();
  });
});

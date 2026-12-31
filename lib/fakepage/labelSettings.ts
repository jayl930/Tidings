/**
 * Gmail's Labels settings and the labels' lines in its menu at the left, for
 * the stand-in page (live 2026-12-31): what lib/labels goes to. There are any
 * only where a test says which (`Labels.put`).
 *
 * - #settings/labels: a row for each label, with the last part of its name and
 *   as far in as it is deep, "edit" and "remove", and a button for a new one.
 *   The rows are drawn anew about 0.3 s after a change.
 * - New, edit and remove: one kind of dialog. "OK" cannot be pressed without a
 *   name. A name that is taken leaves the dialog open, which says so. The list
 *   of labels to put it in opens as one of its own and has last parts only.
 *   Removing takes those inside along, and the dialog names them.
 * - The menu of a line at the left has "Label color", which opens under the
 *   mouse: Gmail's colours, the account's own, "Remove color" (in German here:
 *   nothing may go by the words). With labels
 *   inside Gmail asks which are meant.
 */

export interface LabelsPage {
  doc: Document;
  after(ms: number, fn: () => void): void;
  touch(el: Element): void;
  /** The mail goes along: what a label on it is called now. Null: it is gone. */
  relabel(as: (label: string) => string | null): void;
}

interface Its {
  color: string | null;
  /** It has a line at the left. */
  listed: boolean;
}

const last = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const outer = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('/')));
const within = (path: string, of: string): boolean => path === of || path.startsWith(of + '/');
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
/** Gmail shows a path with the names before the last one cut: "zz tidings tes…/zz inner". */
const short = (path: string): string => path.replace(/[^/]{16,}(?=\/)/g, (n) => n.slice(0, 14) + '…');
const TINTS = ['#e7e7e7', '#b6cff5', '#1e53b8', '#16a765', '#ff7537', '#a479e2'];

export class Labels {
  private all = new Map<string, Its>();
  private list: HTMLElement | null = null;
  /** What is odd in Gmail's question about a removal: it says no names, it has one more, the name goes on, all of them stand as far in, or a long name is shortened in the list too. */
  strange: 'words' | 'more' | 'longer' | 'depth' | 'short' | null = null;

  constructor(private page: LabelsPage) {}

  put(labels: readonly (readonly [path: string, color: string | null, listed?: boolean])[]): void {
    for (const [path, color, listed = true] of labels) this.all.set(path, { color, listed });
    this.lines();
  }

  /** What there is, in Gmail's order. */
  get now(): [path: string, color: string | null][] {
    return this.paths().map((p) => [p, this.all.get(p)!.color]);
  }

  private paths(): string[] {
    const key = (p: string): string => p.toLowerCase().split('/').join('\u0001');
    return [...this.all.keys()].sort((a, b) => (key(a) < key(b) ? -1 : 1));
  }

  view(el: HTMLElement): void {
    el.insertAdjacentHTML('beforeend', '<table class="cf alO"><tbody></tbody></table><button class="alZ">Create new label</button>');
    this.list = el;
    this.rows();
    el.addEventListener('click', (e) => {
      const at = e.target as Element;
      const path = at.closest('tr')?.getAttribute('data-path') ?? null;
      if (at.classList.contains('alZ')) this.edit(null);
      else if (path !== null && at.getAttribute('act') === 'ed') this.edit(path);
      else if (path !== null && at.getAttribute('act') === 'lpe') this.remove(path);
    });
  }

  private rows(): void {
    if (!this.list) return;
    this.list.querySelector('tbody')!.innerHTML = this.paths()
      .map((p) => `<tr class="To" data-path="${esc(p)}"><td><div class="Zsjd8d" act="s" style="margin-left: ${12 * (p.split('/').length - 1)}px"><div class="alC">${esc(last(p))}</div></div></td><td><span class="alP" role="link" act="lh">hide</span></td><td><span class="alP" role="link" act="lpe">remove</span> <span class="alP" role="link" act="ed">edit</span></td></tr>`)
      .join('');
    this.page.touch(this.list);
  }

  private lines(): void {
    const menu = this.page.doc.querySelector('.aeN')!;
    for (const old of menu.querySelectorAll('.TO:has(.pM)')) old.remove();
    for (const p of this.paths()) {
      const { color, listed } = this.all.get(p)!;
      if (!listed) continue;
      const line = this.page.doc.createElement('div');
      line.className = 'TO';
      line.innerHTML = `<a class="J-Ke n0" href="https://mail.google.com/mail/u/0/#label/${encodeURIComponent(p).replace(/%20/g, '+')}">${esc(last(p))}</a><div class="pM" role="button" aria-haspopup="menu" style="width: 20px; height: 20px;${color ? ` background-color: ${color};` : ''}"></div>`;
      line.querySelector('.pM')!.addEventListener('click', () => this.menu(p));
      menu.append(line);
    }
    this.page.touch(menu);
  }

  /** Gmail shows what was done, a while later. */
  private drawn(): void {
    this.page.after(300, () => (this.rows(), this.lines()));
  }

  private dialog(title: string, body: string, ok: string): { box: HTMLElement; ok: HTMLButtonElement } {
    const box = this.page.doc.createElement('div');
    box.className = 'uW2Fw-bHo';
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('style', 'position: fixed; top: 80px; left: 200px; z-index: 9; padding: 20px; background: #fff;');
    box.innerHTML = `<h2 class="uW2Fw-bHp">${title}</h2>${body}<button data-mdc-dialog-action="cancel">Cancel</button><button data-mdc-dialog-action="ok">${ok}</button>`;
    box.querySelector('[data-mdc-dialog-action="cancel"]')!.addEventListener('click', () => box.remove());
    this.page.doc.body.append(box);
    return { box, ok: box.querySelector<HTMLButtonElement>('[data-mdc-dialog-action="ok"]')! };
  }

  private edit(from: string | null): void {
    const { doc } = this.page;
    let into = from === null ? '' : outer(from);
    const { box, ok } = this.dialog(
      from === null ? 'New label' : 'Edit label',
      `<label><span id="its-name">Label name:</span><input type="text" class="qdOxv-K0-wGMbrd" aria-labelledby="its-name" value="${from === null ? '' : esc(last(from))}"></label><label><input type="checkbox" class="KGC9Kd-muHVFf-R"${into ? ' checked' : ''}>Nest label under:</label><div class="nest"></div>`,
      from === null ? 'Create' : 'Save',
    );
    const name = box.querySelector<HTMLInputElement>('input[type="text"]')!;
    const tick = box.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    const nest = (): void => {
      box.querySelector('.nest')!.innerHTML = tick.checked ? `<div class="rHGeGc-TkwUic" role="combobox" style="height: 20px">${esc(last(into))}</div>` : '';
      box.querySelector('[role="combobox"]')?.addEventListener('click', () => {
        const may = this.paths().filter((p) => p !== from);
        const list = doc.createElement('ul');
        list.className = 'aqdrmf-Kf';
        list.setAttribute('role', 'listbox');
        list.setAttribute('style', 'position: fixed; top: 120px; left: 260px; z-index: 10; background: #fff;');
        list.innerHTML = `<li role="option" aria-disabled="true">Please select a parent…</li>${may.map((p, i) => `<li role="option" data-i="${i}">${esc(last(p))}</li>`).join('')}`;
        list.addEventListener('click', (e) => {
          const i = (e.target as Element).getAttribute('data-i');
          if (i === null) return;
          into = may[Number(i)]!;
          list.remove();
          box.querySelector('[role="combobox"]')!.textContent = last(into);
        });
        doc.body.append(list);
      });
    };
    const may = (): void => void (ok.disabled = !name.value);
    tick.addEventListener('change', () => ((into = ''), nest()));
    name.addEventListener('input', may);
    nest();
    may();
    ok.addEventListener('click', () => {
      const path = tick.checked && into ? `${into}/${name.value}` : name.value;
      this.page.after(180, () => {
        if (path !== from && this.paths().some((p) => p.toLowerCase() === path.toLowerCase())) {
          name.setAttribute('aria-invalid', 'true');
          box.querySelector('#its-name')!.textContent = 'The label name you have chosen already exists. Please try another name:';
          return;
        }
        box.remove();
        if (from === null) this.all.set(path, { color: null, listed: true });
        else this.became((p) => (within(p, from) ? path + p.slice(from.length) : p));
        this.drawn();
      });
    });
  }

  private became(as: (path: string) => string | null): void {
    const was = [...this.all];
    this.all.clear();
    for (const [p, its] of was) if (as(p) !== null) this.all.set(as(p)!, its);
    this.page.relabel(as);
  }

  private remove(path: string): void {
    const all = this.paths().filter((p) => within(p, path));
    const deep = (p: string): number => (this.strange === 'depth' ? Math.sign(p.length - path.length) : p.split('/').length - path.split('/').length);
    const name = esc(this.strange === 'longer' ? path + ' too' : path);
    const its = [...all.map((p) => [last(p), 12 * deep(p)] as const), ...(this.strange === 'more' ? [['Another', 12] as const] : [])];
    const body =
      this.strange === 'words'
        ? '<div class="uW2Fw-bHk">Delete everything?</div>'
        : its.length > 1
          ? `<div class="xy asN">These labels will be deleted:</div><div class="ajL"><div class="ajQ"><ul class="ajN">${its.map(([n, px]) => `<li class="OpuOab"><span class="ajP" style="margin-left: ${px}px">${this.strange === 'short' ? short(esc(n) + '/').slice(0, -1) : esc(n)}</span><span class="ajO"></span></li>`).join('')}</ul></div></div>`
          : `<div class="uW2Fw-bHk">Delete the label <b>"<span title="${name}">${short(name)}</span>"</b>?</div>`;
    const { box, ok } = this.dialog(all.length > 1 ? 'Remove labels' : 'Remove label', body, 'Delete');
    ok.addEventListener('click', () => {
      this.page.after(200, () => {
        box.remove();
        this.became((p) => (within(p, path) ? null : p));
        this.drawn();
      });
    });
  }

  private menu(path: string): void {
    const { doc } = this.page;
    const box = doc.createElement('div');
    box.className = 'J-M';
    box.setAttribute('role', 'menu');
    box.setAttribute('style', 'position: fixed; top: 300px; left: 80px;');
    box.innerHTML = '<div role="menuitem" aria-haspopup="true">Labelfarbe</div><div role="menuitem">Bearbeiten</div><div role="menuitem">Label entfernen</div>';
    const shut = (): void => (box.remove(), doc.removeEventListener('keydown', esc));
    const esc = (e: KeyboardEvent): void => void (e.key === 'Escape' && shut());
    doc.addEventListener('keydown', esc);
    box.firstElementChild!.addEventListener('mouseover', () => {
      if (box.querySelector('table')) return;
      box.insertAdjacentHTML('beforeend', `<div class="J-M J-M-ayU aka" role="menu"><table role="grid"><tbody><tr>${TINTS.map((c) => `<td role="gridcell" class="JA-Kn-Jr-Kw-Jn"><div class="JA-Kn-Jr-Kw-Jt" style="width: 16px; height: 16px; background-color: ${c};"></div></td>`).join('')}</tr></tbody></table><div role="menuitem">Benutzerdefinierte Farbe</div><div role="menuitem">Farbe entfernen</div></div>`);
      const sub = box.lastElementChild!;
      const pick = (color: string | null): void => {
        shut();
        const set = (paths: string[]): void => {
          for (const p of paths) this.all.get(p)!.color = color;
          this.page.after(260, () => this.lines());
        };
        const all = this.paths().filter((p) => within(p, path));
        if (all.length < 2) return set(all);
        const { box: ask, ok } = this.dialog('Changing color on multiple labels', '<label><input type="radio" name="radio" checked>Only label</label><label><input type="radio" name="radio">and its sublabels</label>', 'Set color');
        ok.addEventListener('click', () => {
          const only = ask.querySelector<HTMLInputElement>('input')!.checked;
          ask.remove();
          set(only ? [path] : all);
        });
      };
      sub.querySelectorAll('td').forEach((td, i) => td.addEventListener('click', () => pick(TINTS[i]!)));
      sub.lastElementChild!.addEventListener('click', () => pick(null));
    });
    doc.body.append(box);
  }
}

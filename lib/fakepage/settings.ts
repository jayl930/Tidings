/**
 * Gmail's settings, for the stand-in page (page.ts): the places of them
 * that anything of ours goes to. (The labels: labelSettings.ts.)
 *
 * - General (live 2026-12-12): "Keyboard shortcuts off" and "on" are radio
 *   buttons (bx_hs, 0 and 1), and "Save Changes" can only be pressed once
 *   something was changed. After it Gmail is on its inbox.
 * - Filters (as lib/sort/filtersDom.ts reads them): a row for each filter with
 *   "Matches: ..." and "Do this: ..." and a link "edit". That opens a box over
 *   the page with the words of the filter and "Continue", then what it does,
 *   with "Also apply filter to 12 matching conversations." to be ticked, and
 *   "Update filter".
 */

import { Labels } from './labelSettings';

/** What this needs of the page. */
export interface SettingsPage {
  doc: Document;
  after(ms: number, fn: () => void): void;
  /** Gmail's keyboard shortcuts are on. */
  keys(): boolean;
  /** "Save Changes" was pressed. */
  save(keys: boolean): void;
  touch(el: Element): void;
  relabel(as: (label: string) => string | null): void;
}

/** A filter: what it matches, what it does, and how much mail it is about. */
export interface Filter {
  match: string;
  does: string;
  mails: number;
}

export class Settings {
  readonly filters: Filter[] = [];
  /** The filters that were saved, by their place, and whether they were applied to the mail that is there. */
  readonly saved: [filter: number, applied: boolean][] = [];

  readonly labels: Labels;

  constructor(private page: SettingsPage) {
    this.labels = new Labels(page);
  }

  /** The view at this address. */
  view(hash: string): HTMLElement {
    const el = this.page.doc.createElement('div');
    el.className = 'nH';
    el.innerHTML = '<div class="other"><a class="f0" tabindex="0">Settings</a></div>';
    if (hash === 'settings/general') this.general(el.firstElementChild as HTMLElement);
    if (hash === 'settings/labels') this.labels.view(el.firstElementChild as HTMLElement);
    if (hash === 'settings/filters') this.rows(el.firstElementChild as HTMLElement);
    return el;
  }

  private general(el: HTMLElement): void {
    const on = this.page.keys();
    el.insertAdjacentHTML('beforeend', `<p>Keyboard shortcuts:</p><label><input type="radio" name="bx_hs" value="0"${on ? '' : ' checked'}>Keyboard shortcuts off</label><label><input type="radio" name="bx_hs" value="1"${on ? ' checked' : ''}>Keyboard shortcuts on</label><p><button guidedhelpid="save_changes_button" disabled>Save Changes</button></p>`);
    const wanted = el.querySelector<HTMLInputElement>('input[value="1"]')!;
    const save = el.querySelector('button')!;
    // (Known by the click: a box of its own is ticked by the browser with it.)
    for (const radio of el.querySelectorAll('input')) {
      radio.addEventListener('click', () => {
        this.page.after(60, () => {
          save.disabled = false;
          this.page.touch(el);
        });
      });
    }
    save.addEventListener('click', () => this.page.save(wanted.checked));
  }

  private rows(el: HTMLElement): void {
    const { doc } = this.page;
    el.insertAdjacentHTML('beforeend', `<table>${this.filters.map((f, i) => `<tr><td><input type="checkbox"></td><td>Matches: <b>${f.match}</b><br>Do this: ${f.does}</td><td><span role="link" data-i="${i}">edit</span> <span role="link">delete</span></td></tr>`).join('')}</table><span role="link">Create a new filter</span>`);
    el.addEventListener('click', (e) => {
      const at = (e.target as Element).getAttribute('data-i');
      if (at === null) return;
      const filter = this.filters[Number(at)]!;
      const box = doc.createElement('div');
      box.setAttribute('role', 'dialog');
      box.setAttribute('style', 'position: fixed; top: 80px; left: 200px; z-index: 9; padding: 20px; background: #fff;');
      box.innerHTML = `<div>${filter.match}</div><div role="button">Continue</div>`;
      doc.body.append(box);
      box.querySelector('[role="button"]')!.addEventListener('click', () => {
        this.page.after(150, () => {
          box.innerHTML = `<label><input type="checkbox"> Also apply filter to ${filter.mails.toLocaleString('en-US')} matching conversations.</label><div role="button">Update filter</div><div role="button">Cancel</div>`;
          const [update, cancel] = [...box.querySelectorAll('[role="button"]')];
          cancel!.addEventListener('click', () => box.remove());
          update!.addEventListener('click', () => {
            this.saved.push([Number(at), box.querySelector('input')!.checked]);
            this.page.after(300, () => box.remove());
          });
        });
      });
    });
  }
}

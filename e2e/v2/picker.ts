/**
 * The label picker of the new structure in a page of its own, for
 * e2e/v2-picker.mjs: a core with the conversations the test names, the
 * labels it hands over, and the key l. No Gmail and no engine: nothing here
 * answers what the core is asked to do.
 */
import { Core } from '../../lib/core/core';
import { DEFAULT_PANEL } from '../../lib/core/panel';
import { INBOX, type Facts } from '../../lib/core/types';
import { Picker, type Area } from '../../lib/screen/picker';
import type { LabelInfo, LabelSource } from '../../lib/screen/picking';

/** What a test asks for when it makes the page. */
export interface PickerSetup {
  /** The inbox, newest first. */
  mails: Facts[];
  /** Gmail's labels, in its order. */
  labels: LabelInfo[];
  area: Area;
}

function make(o: PickerSetup) {
  const core = new Core(() => DEFAULT_PANEL);
  core.observed(INBOX, core.mail.tick(), o.mails, true);
  const source: LabelSource = { labels: () => o.labels, checks: () => null, readLabels: () => source.onLabels?.(), quiet: () => {}, onLabels: null };
  const page = { core, dark: false, picker: null as Picker | null };
  const picker = (page.picker = new Picker(document, core, source, { area: () => o.area, dark: () => page.dark, beside: () => false, reveal: () => {} }));
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyL' && !e.repeat && picker.open()) e.preventDefault();
  });
  return page;
}

declare global {
  interface Window {
    makePicker: typeof make;
  }
}
window.makePicker = make;

/** The button for bundles on and off: it looks and reads as the one of the structure in use (ui/topbar/onOffLook.ts). To the pixel: e2e/v2-onoff.mjs. */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { drawOnOff, makeOnOff, ONOFF_ID } from './onOff';

const page = (): Document => new Window({ url: 'https://mail.google.com/mail/u/0/' }).document as unknown as Document;

describe('the button', () => {
  it('is one for the keys and for whoever cannot see it, with the words of the structure in use', () => {
    const b = makeOnOff(page());
    drawOnOff(b, true, false);
    expect([b.id, b.getAttribute('role'), b.tabIndex]).toEqual([ONOFF_ID, 'button', 0]);
    const says = (): (string | null)[] => ['aria-label', 'aria-pressed', 'data-tooltip', 'data-theme'].map((name) => b.getAttribute(name));
    expect(says()).toEqual(['Turn off bundles', 'true', 'Turn off bundles (⇧\\)', 'light']);
    drawOnOff(b, false, true);
    expect(says()).toEqual(['Turn on bundles', 'false', 'Turn on bundles (⇧\\)', 'dark']);
  });

  it('is filled while bundles are on, an outline while they are off', () => {
    const b = makeOnOff(page());
    const path = (): (string | null)[] => ['fill', 'stroke', 'stroke-width', 'stroke-linejoin'].map((name) => b.shadowRoot!.querySelector('path')!.getAttribute(name));
    drawOnOff(b, true, false);
    const d = b.shadowRoot!.querySelector('path')!.getAttribute('d');
    expect(path()).toEqual(['currentColor', 'none', '0', 'round']);
    drawOnOff(b, false, false);
    expect(path()).toEqual(['none', 'currentColor', '1.9', 'round']);
    expect(b.shadowRoot!.querySelector('path')!.getAttribute('d')).not.toBe(d);
  });

  it("has its icon in the grey of Gmail's own icons while bundles are on, as Gmail's page makes the one of the structure in use", () => {
    const b = makeOnOff(page());
    drawOnOff(b, true, false);
    const css = b.shadowRoot!.querySelector('style')!.textContent!;
    expect(css).toContain('\n:host([aria-pressed="true"]) svg { color: #444746; }\n');
    // In the dark theme it was not looked at yet: there it is as the sheet of the structure in use has it.
    expect(css.indexOf(':host([data-theme="dark"][aria-pressed="true"]) svg { color: inherit; }')).toBeGreaterThan(css.indexOf('svg { color: #444746; }'));
  });

  it('stays the same element whoever draws it next, with nothing in it made anew', () => {
    const b = makeOnOff(page());
    drawOnOff(b, true, false);
    const [style, svg, path] = [b.shadowRoot!.querySelector('style'), b.shadowRoot!.querySelector('svg'), b.shadowRoot!.querySelector('path')];
    drawOnOff(b, false, true);
    drawOnOff(b, true, false);
    expect([b.shadowRoot!.querySelector('style') === style, b.shadowRoot!.querySelector('svg') === svg, b.shadowRoot!.querySelector('path') === path]).toEqual([true, true, true]);
    expect(b.shadowRoot!.childNodes.length).toBe(2);
  });
});

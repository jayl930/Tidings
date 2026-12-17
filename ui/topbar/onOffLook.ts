/**
 * How the bundles on/off button looks, with no state behind it: the boot
 * script (document_start) draws the button with this the moment Gmail's top
 * bar has its Support (?) block, and ui/topbar/onOffButton adopts that same
 * element later. Put in by the main script ~0.3s after the top bar showed,
 * it pushed the bar's buttons 48px in view (QA 2026-12-17).
 */
const STYLE_ID = 'gmail-bundles-onoff-style';
const NS = 'http://www.w3.org/2000/svg';
/** Marks the element the boot script made, for the main script to adopt. */
export const BOOT_BUTTON_ATTR = 'data-gb-boot';

// Three stacked sheets: Gmail's 20px icon size.
const FILLED = 'M12 3 2 8.5l10 5.5 10-5.5zm-7.9 9.3L2 13.5 12 19l10-5.5-2.1-1.2L12 16.7zm0 4L2 17.5 12 23l10-5.5-2.1-1.2L12 20.7z';
const OUTLINE = 'M12 3.5 3.5 8.2 12 13l8.5-4.8zM3.5 12.5 12 17.2l8.5-4.7M3.5 16.8 12 21.5l8.5-4.7';

export function installOnOffStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = `
.gbt-onoff { flex: none; align-self: center; display: flex; align-items: center; justify-content: center; width: 40px; height: 40px; margin: 0 4px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: #444746; cursor: pointer; outline: none; transition: background-color 150ms cubic-bezier(.2,0,0,1); -webkit-tap-highlight-color: transparent; }
.gbt-onoff:hover { background: rgba(68,71,70,.08); }
.gbt-onoff:focus-visible { box-shadow: 0 0 0 2px #0b57d0; }
.gbt-onoff.gbt-on { background: #d3e3fd; color: #041e49; }
.gbt-onoff.gbt-on:hover { background: #c2d7f8; }
.gbt-onoff.gbt-dark { color: #c4c7c5; }
.gbt-onoff.gbt-dark:hover { background: rgba(227,227,227,.08); }
.gbt-onoff.gbt-dark.gbt-on { background: #004a77; color: #c2e7ff; }
.gbt-onoff.gbt-dark.gbt-on:hover { background: #0b5a8c; }
.gbt-onoff svg { display: block; width: 20px; height: 20px; pointer-events: none; }
`;
  (document.head ?? document.documentElement).append(st);
}

/** The button element with its icon, not yet painted (paintOnOff) nor placed. */
export function makeOnOffButton(): HTMLElement {
  const btn = document.createElement('div');
  btn.className = 'gbt-onoff';
  btn.setAttribute('role', 'button');
  btn.tabIndex = 0;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  btn.append(svg);
  return btn;
}

export function paintOnOff(btn: HTMLElement, on: boolean, dark: boolean) {
  const path = btn.querySelector('path');
  btn.classList.toggle('gbt-on', on);
  btn.classList.toggle('gbt-dark', dark);
  const label = on ? 'Turn off bundles' : 'Turn on bundles';
  btn.setAttribute('aria-label', label);
  btn.setAttribute('aria-pressed', String(on));
  btn.dataset.tooltip = `${label} (⇧\\)`;
  if (!path) return;
  path.setAttribute('d', on ? FILLED : OUTLINE);
  path.setAttribute('fill', on ? 'currentColor' : 'none');
  path.setAttribute('stroke', on ? 'none' : 'currentColor');
  path.setAttribute('stroke-width', on ? '0' : '1.9');
}

/** Gmail's Support (?) button block in the top bar: ours goes just before it. */
export function onOffAnchor(): HTMLElement | null {
  const sup = document.querySelector<HTMLElement>('header [aria-label="Support"], [aria-label="Support"][role="button"]');
  // Other languages: the Support block's own class (.gb_v.bGJ, verified 2026-12-12).
  return (sup?.closest('.gb_v') as HTMLElement | null) ?? sup?.parentElement?.parentElement ?? document.querySelector<HTMLElement>('.gb_v.bGJ');
}

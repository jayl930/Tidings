/*
 * Gmail's theme colours are custom properties (--gm3-sys-color-*...) set on
 * containers inside the page, not on the body. A copy we put on the body
 * (toolbar, list, pane, a row going out) took the light fallbacks: in a dark
 * theme the "Showing most recent" pill drew light grey for every bundle
 * switch (~0.6s, live 2026-12-20). The copy takes the values the real one
 * inherits.
 */
let cache: { key: string; vars: [string, string][] } | null = null;

export function keepThemeVars(copy: HTMLElement, from?: Element | null): void {
  const src = from ?? document.querySelector('div[role="main"]:not(#gb-snap):not(#gb-snap-tb)');
  // Gmail's view can be gone for a frame (a bundle switch): the last values seen.
  if (!src) {
    for (const [p, v] of cache?.vars ?? []) copy.style.setProperty(p, v);
    return;
  }
  const cs = getComputedStyle(src);
  // Cheap reads that change with the theme: the whole list again only then.
  const key = `${cs.getPropertyValue('--gm3-sys-color-surface-container')}|${cs.getPropertyValue('--gm3-sys-color-on-surface')}|${cs.color}`;
  if (cache?.key !== key) {
    const bs = getComputedStyle(document.body);
    const vars: [string, string][] = [];
    for (let i = 0; i < cs.length; i++) {
      const p = cs[i]!;
      if (!p.startsWith('--')) continue;
      const v = cs.getPropertyValue(p);
      if (v !== bs.getPropertyValue(p)) vars.push([p, v]);
    }
    cache = { key, vars };
  }
  for (const [p, v] of cache.vars) copy.style.setProperty(p, v);
}

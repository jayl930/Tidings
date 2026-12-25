/**
 * The few things every widget of ours builds its elements with. A widget
 * is handed the element it draws in, and makes everything else from that
 * element's own document: it never reaches for the page.
 */

/** An element with its class (none when empty) and what goes in it. */
export function el<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, cls = '', ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  if (cls) node.className = cls;
  if (kids.length) node.append(...kids);
  return node;
}

const SVG = 'http://www.w3.org/2000/svg';

/** A small drawing: one path, filled with the colour of the text around it. */
export function icon(doc: Document, cls: string, box: string, size: number, d: string): SVGElement {
  const svg = doc.createElementNS(SVG, 'svg') as SVGElement;
  svg.setAttribute('class', cls);
  svg.setAttribute('viewBox', box);
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  const path = doc.createElementNS(SVG, 'path');
  path.setAttribute('d', d);
  path.setAttribute('fill', 'currentColor');
  svg.append(path);
  return svg;
}

/** A small drawing: one line, `width` wide, in the colour of the text around it. */
export function line(doc: Document, box: string, size: number, d: string, width: number): SVGElement {
  const svg = icon(doc, '', box, size, d);
  const path = svg.firstElementChild!;
  for (const [name, value] of [['fill', 'none'], ['stroke', 'currentColor'], ['stroke-width', String(width)], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round']] as const) path.setAttribute(name, value);
  return svg;
}

/** The pin (Lucide "pin", ISC): its outline, or filled. */
export function pin(doc: Document, size: number, filled: boolean): SVGElement {
  const svg = line(doc, '0 0 24 24', size, 'M12 17v5', 2);
  const head = svg.firstElementChild!.cloneNode() as Element;
  head.setAttribute('d', 'M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z');
  if (filled) for (const part of [svg.firstElementChild!, head]) part.setAttribute('fill', 'currentColor');
  svg.append(head);
  return svg;
}

/** The house that stands for the first entry of the panel, and for its screen. */
export const HOUSE = 'M2.5 7.2 8 2.8l5.5 4.4V13a.5.5 0 0 1-.5.5H9.5V10h-3v3.5H3a.5.5 0 0 1-.5-.5z';

/**
 * The place a widget draws in: the shadow root of the element it was
 * handed (made the first time), emptied, with the widget's style sheet in
 * it. Nothing of Gmail's style sheets reaches in there, and nothing of
 * ours leaks out.
 */
export function rootOf(host: HTMLElement, css: string): ShadowRoot {
  const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  root.replaceChildren(el(host.ownerDocument, 'style', '', css));
  return root;
}

/** `parent` holds exactly `wanted`, in that order. An element that stands where it should is left alone. */
export function arrange(parent: Element, wanted: readonly Element[]): void {
  const here = [...parent.children];
  let at = 0;
  for (const node of wanted) {
    if (here[at] === node) {
      at++;
      continue;
    }
    parent.insertBefore(node, here[at] ?? null);
    const was = here.indexOf(node, at);
    if (was >= 0) here.splice(was, 1);
  }
  for (const node of here.slice(at)) node.remove();
}

/** Whether Gmail is in a dark theme, said on the widget's element: its style sheet goes by it. */
export function setTheme(host: HTMLElement, dark: boolean): void {
  const theme = dark ? 'dark' : 'light';
  if (host.getAttribute('data-theme') !== theme) host.setAttribute('data-theme', theme);
}

/** Red, green and blue of a colour as a style attribute has it: rgb(...), #e1e3e1 or #ddd. None: it is written another way. */
function partsOf(color: string): number[] | null {
  const rgb = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(color);
  if (rgb) return rgb.slice(1).map(Number);
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(color.trim())?.[1];
  return hex ? (hex.length === 3 ? [...hex].map((c) => c + c) : hex.match(/../g)!).map((c) => parseInt(c, 16)) : null;
}

/**
 * A label with no colour set comes as Gmail's plain light-grey chip
 * (rgb 231,231,231, seen live 2026-12-16; 225,227,225 on 2026-12-25): as a
 * small square on the panel's near-white it could not be seen, so it gets
 * the panel's own grey. Pastel label colours stay. The colour is taken from
 * the chip's style attribute, however it is written there.
 */
export function plainChip(color: string): boolean {
  const parts = partsOf(color);
  if (!parts) return false;
  const [r, g, b] = parts as [number, number, number];
  return Math.max(r, g, b) - Math.min(r, g, b) < 12 && Math.min(r, g, b) > 200;
}

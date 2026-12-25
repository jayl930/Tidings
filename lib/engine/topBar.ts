/**
 * Gmail's top bar: where the button stands that switches bundles off and on.
 * It is just before Support (the question mark), as in the structure in use.
 *
 * Gmail's block for Support is div.gb_v.bGJ with the button in it (live
 * 2026-12-12). The button is known by its name, the block by its class
 * where Gmail speaks another language. Gmail builds the bar late, and may
 * build it anew: whoever keeps our button there looks again from time to
 * time.
 */

/** Gmail's block for Support. None while its top bar is not there. */
function support(doc: Document): Element | null {
  const button = doc.querySelector('header [aria-label="Support"], [aria-label="Support"][role="button"]');
  return button?.closest('.gb_v') ?? button?.parentElement?.parentElement ?? doc.querySelector('.gb_v.bGJ');
}

/** `el` stands in Gmail's top bar, in its place. False: there is no bar yet. */
export function standInBar(doc: Document, el: HTMLElement): boolean {
  const next = support(doc);
  if (!next?.parentElement) return false;
  if (el.nextElementSibling !== next) next.parentElement.insertBefore(el, next);
  return true;
}

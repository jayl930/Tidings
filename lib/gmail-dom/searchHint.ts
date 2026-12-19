/**
 * Gmail's search box behind a bundle reads empty, like Gmail's own label views:
 * the query text is hidden and Gmail's placeholder ("Ask Gmail") is drawn over
 * the input as the ::after of its parent, until the box is clicked.
 *
 * On a load or reload it flickered (Jay, 2026-12-16; recorded in Dia on 1.0.181):
 * - ~0.8s of Gmail's raw query "(has:yellow-star) OR ..." before our script
 *   opened Home and hid it. Now the boot script (document_start) holds the box
 *   empty-looking from the first frame (html.gb-q-hold) until a bundle shows.
 * - Gmail first says "Search mail", ~3s later "Ask Gmail". The hint shows the
 *   text Gmail settled on last time (localStorage) until Gmail's own changes.
 * - The search box shrinks 46px -> 20px ~3s in; the hint kept the old height
 *   (13px low) and the old text for up to 700ms, until the next periodic check.
 *   Now a ResizeObserver (runs before paint) and an observer on the placeholder
 *   move it in the same frame.
 */

/** On <html> from document_start until the first bundle shows (or bundles are off). */
export const HINT_HOLD = 'gb-q-hold';
/**
 * On <body> while a bundle is shown, also with one of its emails open full
 * view (QA D35, 2026-12-17): Gmail keeps the bundle's search in the box there
 * too ("in:inbox label:..."), and its own label views show an empty box.
 */
export const HINT_BUNDLE = 'gb-q-bundle';
/** Bundles were off at the last start: the boot script then holds nothing. */
export const OFF_KEY = 'gb-off';
const TEXT_KEY = 'gb-q-hint';
const STYLE_ID = 'gmail-bundles-search-hint';
/** Gmail's first placeholder is replaced within a few seconds; past this, the one shown is final. */
const SETTLE_MS = 8000;

const on = (sel: string) => `html.${HINT_HOLD} ${sel}, body.${HINT_BUNDLE} ${sel}`;
const FORM = 'form:has(input[name="q"]):not(:focus-within)';

export const HINT_CSS = `
${on(`${FORM} input[name="q"]`)} { color: transparent !important; -webkit-text-fill-color: transparent !important; } /* the query and Gmail's own placeholder: ours is drawn over them */
${on(`${FORM} > button:nth-last-of-type(2)`)} { visibility: hidden !important; } /* the clear button (localized label, matched by place) */
${on('form:not(:focus-within) div:has(> input[name="q"])')} { position: relative; }
body.${HINT_BUNDLE} tr.zA span.il { background: none !important; color: inherit !important; font-weight: inherit !important; } /* Gmail marks a search's words in its rows (span.il, yellow): a bundle searching by subject (conversations added that way) is still a plain list */
${on('form:not(:focus-within) div:has(> input[name="q"])::after')} { content: var(--gb-q-hint); position: absolute; top: var(--gb-q-hint-y, 0px); left: 0; right: 0; height: var(--gb-q-hint-h); line-height: var(--gb-q-hint-h); font: inherit; font-size: 16px; color: var(--gb-q-hint-c, #5e5e5e); pointer-events: none; white-space: nowrap; overflow: hidden; } /* Gmail's input is absolute in a 0px-high box: the hint takes the input's own top and height, and shows only once they are measured */
`;

/*
 * Refresh on Gmail's own search reads the inbox pages under a copy of the
 * list: Gmail empties its search box for each page, and the search the user
 * typed went from the box for about a second (live 2026-12-19). The box
 * shows that search until the list is back, drawn the way the hint is.
 */
const KEEP = 'gb-q-keep';
const KEEP_CSS = `
body.${KEEP} ${FORM} input[name="q"] { color: transparent !important; -webkit-text-fill-color: transparent !important; }
body.${KEEP} form:not(:focus-within) div:has(> input[name="q"]) { position: relative; }
body.${KEEP} form:not(:focus-within) div:has(> input[name="q"])::after { content: var(--gb-q-keep); position: absolute; top: var(--gb-q-hint-y, 0px); left: 0; right: 0; height: var(--gb-q-hint-h); line-height: var(--gb-q-hint-h); font: inherit; font-size: 16px; color: var(--gb-q-keep-c, inherit); pointer-events: none; white-space: nowrap; overflow: hidden; }
`;
/** Keep the search box showing what it holds now (on), or let Gmail's own show again. */
export function keepSearchText(on: boolean) {
  const body = document.body;
  if (!on) {
    if (body.classList.contains(KEEP)) body.classList.remove(KEEP);
    return;
  }
  const q = [...document.querySelectorAll<HTMLInputElement>('input[name="q"]')].find((i) => i.offsetParent !== null);
  if (!q?.value || body.classList.contains(HINT_BUNDLE)) return;
  installHintStyle();
  syncSearchHint();
  const root = document.documentElement.style;
  root.setProperty('--gb-q-keep', JSON.stringify(q.value));
  root.setProperty('--gb-q-keep-c', getComputedStyle(q).color);
  body.classList.add(KEEP);
}

export function installHintStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = HINT_CSS + KEEP_CSS;
  (document.head ?? document.documentElement).append(st);
}

const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

const t0 = performance.now();
let firstSeen: string | null = null;
let changed = false;

/**
 * The text to draw. Gmail's placeholder until it is known to be final; before
 * that, the one Gmail settled on last time, so "Search mail" never shows only
 * to turn into "Ask Gmail" a few seconds later.
 */
export function hintText(live: string, saved: string | null, sinceStart: number, liveChanged: boolean): string {
  return !saved || liveChanged || sinceStart > SETTLE_MS ? live : saved;
}

/**
 * Gmail's own placeholder text and colour, at the input's own top and height.
 * The hint has no height, and shows nothing, until the input is measured.
 */
export function syncSearchHint(colour = false) {
  const q = [...document.querySelectorAll<HTMLInputElement>('input[name="q"]')].find((i) => i.offsetParent !== null);
  if (!q?.placeholder || q.offsetHeight < 10) return;
  const root = document.documentElement.style;
  const set = (k: string, v: string) => { if (root.getPropertyValue(k) !== v) root.setProperty(k, v); };
  set('--gb-q-hint-h', `${q.offsetHeight}px`);
  // The hint hangs on the input's parent box: its top relative to that box.
  const box = q.parentElement;
  if (box) set('--gb-q-hint-y', `${Math.round(q.getBoundingClientRect().top - box.getBoundingClientRect().top)}px`);
  const live = q.placeholder;
  if (firstSeen === null) firstSeen = live;
  else if (live !== firstSeen) changed = true;
  const since = performance.now() - t0;
  const text = hintText(live, store.get(TEXT_KEY), since, changed);
  if ((changed || since > SETTLE_MS) && store.get(TEXT_KEY) !== live) store.set(TEXT_KEY, live);
  const css = JSON.stringify(text);
  if (colour || root.getPropertyValue('--gb-q-hint-c') === '') {
    // The input hides its placeholder with text-fill-color, so its colour still reads true.
    const c = getComputedStyle(q, '::placeholder').color;
    if (c) set('--gb-q-hint-c', c);
  }
  set('--gb-q-hint', css);
}

const watched = new WeakSet<HTMLInputElement>();
let ro: ResizeObserver | null = null;
let mo: MutationObserver | null = null;

/**
 * Follow every search input Gmail makes: its size (ResizeObserver: called after
 * layout and before paint, so the hint moves in the same frame) and its
 * placeholder. Neither sees Gmail's hover classes (lib/gmail-dom/hover).
 * Cheap to call again: only new inputs are added.
 */
export function watchSearchHint() {
  ro ??= new ResizeObserver(() => syncSearchHint());
  mo ??= new MutationObserver(() => syncSearchHint());
  for (const q of document.querySelectorAll<HTMLInputElement>('input[name="q"]')) {
    if (watched.has(q)) continue;
    watched.add(q);
    ro.observe(q);
    mo.observe(q, { attributes: true, attributeFilter: ['placeholder'] });
  }
}

/** The first bundle shows (its own rules take over), or bundles are off. */
export function releaseHintHold() {
  // Only when it is there: classList.remove rewrites the class attribute even when
  // the class is absent, and page observers would wake on every bundle change.
  const html = document.documentElement;
  if (html.classList.contains(HINT_HOLD)) html.classList.remove(HINT_HOLD);
}

/**
 * document_start: hold the box empty-looking, with the hint, from Gmail's first
 * frame. Bundles off at the last start: nothing. Our script never coming: the
 * hold goes by itself after a few seconds, never a stuck box.
 */
export function bootSearchHint() {
  if (store.get(OFF_KEY) === '1') return;
  installHintStyle();
  document.documentElement.classList.add(HINT_HOLD);
  // Gmail builds its top bar late: watch for the input until it is there.
  const find = new MutationObserver(() => {
    if (!document.querySelector('input[name="q"]')) return;
    watchSearchHint();
    find.disconnect();
  });
  find.observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(() => { find.disconnect(); releaseHintHold(); }, 10000);
}

/*
 * Clicked (or /) behind a bundle or Home, the box showed the bundle's own
 * query, which the user never typed, with the caret where they clicked: what
 * they typed went into the middle of it ("(has:yellow-star) OR (hasinvoice:
 * red-bang) ...", live 12-17; Gmail's recent searches held bundle queries
 * with words typed into them). Like Gmail's own label views, the box is empty
 * when it takes focus; left untouched, the query goes back when it loses it.
 */
const WAS = 'gbWas';
export function watchSearchFocus(): () => void {
  const isBox = (t: EventTarget | null): t is HTMLInputElement => t instanceof HTMLInputElement && t.name === 'q';
  const onIn = (e: FocusEvent) => {
    const i = e.target;
    if (!isBox(i) || !i.value) return;
    if (!document.body.classList.contains(HINT_BUNDLE) && !document.documentElement.classList.contains(HINT_HOLD)) return;
    i.dataset[WAS] = i.value;
    i.value = '';
  };
  const onOut = (e: FocusEvent) => {
    const i = e.target;
    if (!isBox(i) || i.dataset[WAS] === undefined) return;
    if (!i.value) i.value = i.dataset[WAS]!;
    delete i.dataset[WAS];
  };
  document.addEventListener('focusin', onIn, true);
  document.addEventListener('focusout', onOut, true);
  return () => {
    document.removeEventListener('focusin', onIn, true);
    document.removeEventListener('focusout', onOut, true);
  };
}

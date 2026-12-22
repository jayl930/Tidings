/*
 * Undo while reading in the right split searches the bundle again, and Gmail
 * empties the pane and rebuilds the split while it searches (~1.5s live). The
 * split then closed and opened again around the email coming back: two big
 * jumps (QA 2026-12-17, E1 re-measure). A still copy of the email on screen
 * stands in for the pane until the email that came back is in it.
 */
import { dbg } from '../debug';
import { shownEmailPane, splitPane } from './reader';
import { keepThemeVars } from './themeVars';

const ID = 'gb-pane-freeze';
let cover: HTMLElement | null = null;
let coverNo = 0;
/** The email it is a copy of. */
let coverOf: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

/*
 * z after e on an open email: the pane kept the next email, under the cursor
 * of the one that came back, until Gmail had searched and opened it (3.6s
 * live 2026-12-22, Q207). The email that left is kept as a still copy, and
 * stands there at once.
 */
let kept: { id: string; copy: Still; at: number } | null = null;
const KEEP_MS = 30_000;
let leaving: string | null = null;
const keep = (id: string, copy: Still) => (kept = { id, copy: { ...copy, scrolled: 0 }, at: Date.now() }); // Gmail opens it at its top
/** Call when the open email is about to leave: the copy its motion puts up, or one made right after the frame that shows it going. */
export function keepForUndo() {
  const id = (leaving = openId());
  kept = null;
  if (id) requestAnimationFrame(() => setTimeout(() => {
    const copy = openId() === id && !cover ? stillCopy() : null;
    if (copy) keep(id, copy);
  }, 0));
}

/** Put a still copy of the open email over the split pane, or of the one coming `back` (its id). False if there is none to copy. */
export function freezePane(maxMs = 4000, back?: string): boolean {
  unfreezePane();
  const same = !!kept && kept.id === back && keptFits();
  const still = same ? kept!.copy : stillCopy();
  if (!still) return false;
  const { wrap, copy, scrolled } = still;
  const of = same ? back! : openId(); // read before the copy goes in (Q200)
  if (same) kept = null;
  document.body.append(wrap);
  if (scrolled) copy.scrollTop = scrolled; // the pane is its own scroller
  cover = wrap;
  coverNo++;
  coverOf = of;
  timer = setTimeout(unfreezePane, maxMs);
  dbg('pane frozen', same ? 'on the email coming back' : '');
  return true;
}

/** The copy is of the pane as it stands now. */
function fits(wrap: HTMLElement): boolean {
  const r = splitPane()?.getBoundingClientRect();
  if (!r) return false;
  const s = wrap.style;
  return ([['left', r.left], ['top', r.top], ['width', r.width], ['height', r.height]] as const).every(([k, v]) => Math.abs(parseFloat(s[k]) - v) < 0.5);
}
const keptFits = () => !!kept && Date.now() - kept.at < KEEP_MS && fits(kept.copy.wrap);
/** Whether this email was the open one until a moment ago (its motion may still be on): Gmail may have none in the pane yet. */
export function justLeftPane(id: string): boolean {
  const of = id.replace(/^#/, '');
  return (!!cover && coverOf === of && leaving === of && fits(cover)) || (kept?.id === of && keptFits());
}

type Still = { wrap: HTMLElement; copy: HTMLElement; scrolled: number };
function stillCopy(): Still | null {
  const pane = shownEmailPane();
  const main = pane?.closest<HTMLElement>('div[role="main"]');
  if (!pane || !main) return null;
  const r = pane.getBoundingClientRect();
  if (r.width < 50 || r.height < 50) return null;
  // The pane is see-through: the white behind it is an ancestor's, not the
  // page's grey (the copy's right edge showed a grey strip, QA Q78).
  let bg = 'rgba(0, 0, 0, 0)';
  for (let n: HTMLElement | null = pane; n && /^rgba\(0, 0, 0, 0\)$|^transparent$/.test(bg); n = n.parentElement) bg = getComputedStyle(n).backgroundColor;
  // Gmail's styles for the email hang off its containers: copy their classes, not their contents.
  const wrap = document.createElement('div');
  wrap.id = ID;
  wrap.className = main.className;
  // No role=main and no thread id: nothing that looks for the open email may find the copy.
  wrap.setAttribute('aria-hidden', 'true');
  wrap.inert = true;
  Object.assign(wrap.style, {
    position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
    overflow: 'hidden', zIndex: '3', pointerEvents: 'none', margin: '0', padding: '0',
    background: /^rgba\(0, 0, 0, 0\)$|^transparent$/.test(bg) ? getComputedStyle(document.body).backgroundColor || '#fff' : bg,
  });
  const row = document.createElement('div');
  row.className = pane.parentElement?.className ?? '';
  row.style.cssText = 'display:block;width:100%;height:100%;margin:0;padding:0';
  const copy = pane.cloneNode(true) as HTMLElement;
  for (const el of [copy, ...copy.querySelectorAll<HTMLElement>('*')]) {
    el.removeAttribute('id'); // Gmail looks things up by id: never two
    el.removeAttribute('tabindex');
    el.removeAttribute('data-thread-perm-id');
  }
  keepSubjectLook(pane, copy);
  // Read before the copy goes in: after it, the browser lays the whole email
  // out a second time to answer, on every ↓ while reading (Q200).
  const scrolled = pane.scrollTop;
  copy.style.width = `${r.width}px`;
  copy.style.height = `${r.height}px`;
  row.append(copy);
  wrap.append(row);
  keepThemeVars(wrap, main);
  return { wrap, copy, scrolled };
}

/*
 * Our rules for the subject and its label chips (lib/gmail-dom/readTop: the
 * chips on their own line) hang off div[role="main"], which the copy has
 * not. The copy put the chips beside the subject and the email 38px higher,
 * and it came down again when the email was back: during a Refresh while
 * reading, two jumps (QA Q76, live 2026-12-19). The copy takes their look.
 */
function keepSubjectLook(pane: HTMLElement, copy: HTMLElement) {
  const h = pane.querySelector('h2.hP');
  const hc = copy.querySelector('h2.hP');
  if (!h || !hc) return;
  const pairs: [Element | null, Element | null, string[]][] = [
    [h.parentElement, hc.parentElement, ['display']],
    [h.nextElementSibling, hc.nextElementSibling, ['display', 'flex-wrap', 'width', 'max-width', 'margin-top']],
  ];
  for (const [real, c, props] of pairs) {
    if (!(c instanceof HTMLElement) || !real) continue;
    const cs = getComputedStyle(real);
    for (const p of props) c.style.setProperty(p, cs.getPropertyValue(p), 'important');
  }
}

/** Take the copy away; with `only`, not one another motion has put up since. */
export function unfreezePane(only?: number) {
  if (only && only !== coverNo) return;
  clearTimeout(timer);
  if (!cover) return;
  const copy = coverOf && coverOf === leaving ? cover.querySelector<HTMLElement>(':scope > div > *') : null;
  if (copy) {
    for (const a of cover.getAnimations({ subtree: true })) a.cancel();
    keep(coverOf!, { wrap: cover, copy, scrolled: 0 });
    leaving = null;
  }
  cover.remove();
  cover = null;
  dbg('pane unfrozen');
}

export const paneFrozen = () => !!cover;
/** Which copy is up (the same one can be put up again, by another motion). */
export const paneCover = () => coverNo;
/** The still copy's content, to move it as the email it stands for. */
export const frozenContent = (): HTMLElement | null => (cover?.firstElementChild as HTMLElement | null) ?? null;

/*
 * A click on another row while an email is open in the split pane: Gmail
 * empties the pane first and shows the clicked email ~65ms later, so the
 * pane flashed white for a frame or more (QA 2026-12-18, Q17). ↓ never shows
 * it. The email on screen stays, as a still copy, until the clicked one is in.
 */
const threadOf = (row: Element) => row.querySelector('[data-thread-id]')?.getAttribute('data-thread-id')?.replace(/^#/, '') ?? null;
const openId = () => shownEmailPane()?.querySelector<HTMLElement>('h2.hP')?.dataset.threadPermId ?? null;

/*
 * e or d on the open email: Gmail carries it out ~50-100ms later, on the
 * email its cursor is on by then. ↓ 40ms after e, and the next email was
 * archived instead, the one meant stayed (live 2026-12-22, Q213). Until
 * another email is in the pane, Gmail may not have taken it.
 */
let archived: { id: string; at: number } | null = null;
export function noteArchiving() {
  const id = openId();
  archived = id ? { id, at: performance.now() } : null;
}
export function archivingOpen(): boolean {
  if (archived && (performance.now() - archived.at > 1500 || (openId() ?? archived.id) !== archived.id)) archived = null;
  return !!archived;
}

/** When a row was clicked whose email is not in the pane yet. */
let clickedAt = -Infinity;
export const clickedOnItsWay = () => performance.now() - clickedAt < 2500;

export function watchRowSwitch(): () => void {
  let mo: MutationObserver | null = null;
  const stop = () => {
    mo?.disconnect();
    mo = null;
    clickedAt = -Infinity;
    unfreezePane();
  };
  const onDown = (e: MouseEvent) => {
    const t = e.target as Element | null;
    if (!e.isTrusted || e.button !== 0 || e.shiftKey || e.metaKey || e.ctrlKey) return;
    const row = t?.closest?.('div[role="main"] tr.zA');
    // Ticks, stars and the row's own buttons open nothing.
    if (!row || t!.closest('[role="checkbox"], [role="button"], [data-tooltip], .T-KT, .aXw, li.bqX')) return;
    const from = openId();
    const to = threadOf(row);
    if (!from || !to || from === to) return;
    stop();
    if (!freezePane(1500)) return;
    clickedAt = performance.now();
    waits = false;
    mo = new MutationObserver(() => {
      const id = openId();
      if (id && id !== from) stop();
    });
    mo.observe(document.body, { childList: true, subtree: true });
  };
  // Anything else the user does next: the real pane, at once.
  const onOther = () => { if (mo) stop(); };
  // e, d and l wait for the clicked email (Q212): it stays covered till then.
  // ↓ ↑ behind one of them wait too: they ended the wait, and e went out with no email open (Q215).
  let waits = false;
  const onKey = (e: KeyboardEvent) => {
    if (!mo) return;
    if (['e', 'd', 'l'].includes(e.key)) waits = true;
    else if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key) && !(waits && ['ArrowDown', 'ArrowUp', 'j', 'k'].includes(e.key))) stop();
  };
  window.addEventListener('mousedown', onDown, true);
  window.addEventListener('wheel', onOther, { capture: true, passive: true });
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('hashchange', onOther);
  return () => {
    stop();
    window.removeEventListener('mousedown', onDown, true);
    window.removeEventListener('wheel', onOther, true);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('hashchange', onOther);
  };
}

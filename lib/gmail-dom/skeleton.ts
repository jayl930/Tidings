/**
 * First load: while Gmail runs Home's first
 * search (3s and more after a fresh load) Home's place shows a skeleton of
 * its section cards: the "Home" heading, each card with its real name and
 * soft grey bars where the rows go, pulsing gently. When Home's rows are in
 * and laid out, the list shows under it and the skeleton fades out.
 *
 * Geometry is the sectioned Home's (lib/home/view: cards inset 16px, 44px
 * heading, 40px rows, 8px under the last row, 16px between cards), and the
 * cards are those Home showed last time (section names and row counts only,
 * kept in the page's localStorage), so nothing moves when the real rows come.
 */
import { planSections } from '../home/query';
import { settings } from '../state';

const ID = 'gb-skel';
const SHAPE_KEY = 'gb-home-shape';
const FADE_MS = 200;
const TOP = 98; // header 60 + Gmail's toolbar 38, from the top of Gmail's main area
const MAX_ROWS = 6;

interface Shape {
  n: string;
  c: number;
}

/** Called when Home's sections change: their names and row counts, for the next load. */
export function rememberHomeShape(groups: { name: string; count: number }[]) {
  try {
    localStorage.setItem(SHAPE_KEY, JSON.stringify(groups.map((g) => ({ n: g.name, c: g.count }))));
  } catch {
    /* storage full or blocked: the next load uses the section list */
  }
}

function shape(): Shape[] {
  try {
    const v = JSON.parse(localStorage.getItem(SHAPE_KEY) ?? 'null');
    if (Array.isArray(v) && v.length && v.every((s) => typeof s?.n === 'string' && typeof s?.c === 'number')) return v;
  } catch {
    /* fall through */
  }
  const plan = planSections(settings.peek().home);
  return plan.length ? plan.map((s) => ({ n: s.name, c: 2 })) : [{ n: '', c: 3 }];
}

/** Material icons (Apache 2.0), drawn as masks so the theme picks their colour. */
const svg = (d: string) =>
  `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='${d}'/%3E%3C/svg%3E")`;
const ICON = {
  box: svg('M19 5v14H5V5h14m0-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z'),
  caret: svg('M7 10l5 5 5-5z'),
  refresh: svg('M17.65 6.35A7.958 7.958 0 0 0 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0 1 12 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z'),
  more: svg('M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z'),
  star: svg('M22 9.24l-7.19-.62L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.63-7.03L22 9.24zM12 15.4l-3.76 2.27 1-4.28-3.32-2.88 4.38-.38L12 6.1l1.71 4.04 4.38.38-3.32 2.88 1 4.28L12 15.4z'),
};
/** Gmail's toolbar above the list (select, its menu, refresh, more), x from the list's left edge. */
const TOOLBAR: [keyof typeof ICON, number][] = [['box', 24], ['caret', 44], ['refresh', 84], ['more', 124]];

/*
 * So nothing moves when the rows arrive: Gmail's own row parts (checkbox, star, the
 * toolbar) in light grey where Gmail draws them, soft bars only where text
 * will be, nothing pulsing. Measured on real Gmail (default density), x from
 * the list's left edge: toolbar icons at y 62; row checkbox 40, star 70,
 * sender text 114, subject cell 314, date ends 16px before the card's edge.
 * Cards sit 16px in, so inside a card those are 24, 54, 98, 298.
 */
const CSS = `
.gb-skel { position: fixed; z-index: 3; pointer-events: none; overflow: hidden; transition: opacity ${FADE_MS}ms ease-out; color: #c4c7c5; }
.gb-skel .s-h { position: absolute; left: 26px; top: 16px; display: flex; align-items: center; gap: 12px; color: #1f1f1f;
  font: 600 20px/24px 'Google Sans Text', 'Google Sans', Roboto, Arial, sans-serif; -webkit-font-smoothing: antialiased; }
.gb-skel .s-h svg { color: #444746; }
.gb-skel .s-i { position: absolute; width: 20px; height: 20px; background: currentColor;
  -webkit-mask: var(--i) center / 20px no-repeat; mask: var(--i) center / 20px no-repeat; }
.gb-skel .s-cards { position: absolute; left: 16px; right: 16px; top: ${TOP}px; display: flex; flex-direction: column; gap: 16px; }
.gb-skel .s-card { background: #f6f8fc; border-radius: 16px; padding-bottom: 8px; }
.gb-skel .s-name { height: 44px; line-height: 44px; padding-left: 11px; color: #1f1f1f;
  font: 500 16px/44px 'Google Sans', Roboto, Arial, sans-serif; letter-spacing: .1px; -webkit-font-smoothing: antialiased; }
.gb-skel .s-name span { margin-left: 8px; color: #444746; font-weight: 400; font-size: 14px; }
.gb-skel .s-row { height: 40px; position: relative; }
.gb-skel .s-row > * { position: absolute; top: 50%; margin-top: -10px; }
.gb-skel .s-bar { height: 10px; margin-top: -5px; border-radius: 5px; background: #e1e5ea; }
/* Gmail's dark themes: the last theme seen on this account (localStorage gb-dark). */
.gb-skel.dark { color: #ffffff3d; }
.gb-skel.dark .s-h { color: #e3e3e3; }
.gb-skel.dark .s-h svg { color: #c4c7c5; }
.gb-skel.dark .s-card { background: #ffffff0f; }
.gb-skel.dark .s-name { color: #e3e3e3; }
.gb-skel.dark .s-name span { color: #c4c7c5; }
.gb-skel.dark .s-bar { background: #ffffff1f; }
@media (prefers-reduced-motion: reduce) { .gb-skel { transition: none; } }
`;

const SUBJECT_W = ['46%', '38%', '52%', '34%', '44%', '40%'];

function place(el: HTMLElement) {
  const main = [...document.querySelectorAll<HTMLElement>('div[role="main"]')].find((m) => m.id !== 'gb-snap');
  if (!main) return false;
  const r = main.getBoundingClientRect();
  if (!r.width) return false;
  Object.assign(el.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${Math.max(0, innerHeight - r.top)}px` });
  return true;
}

let follow = 0;

export function showSkeleton(): void {
  if (document.getElementById(ID)) return;
  if (!document.getElementById(`${ID}-style`)) {
    const st = document.createElement('style');
    st.id = `${ID}-style`;
    st.textContent = CSS;
    document.head.append(st);
  }
  const el = document.createElement('div');
  el.id = ID;
  el.className = localStorage.getItem('gb-dark') === '1' ? 'gb-skel dark' : 'gb-skel';
  el.setAttribute('aria-hidden', 'true');
  if (!place(el)) return;
  const head = document.createElement('div');
  head.className = 's-h';
  head.innerHTML =
    '<svg viewBox="0 0 16 16" width="17" height="17"><path d="M2.5 7.2 8 2.8l5.5 4.4V13a.5.5 0 0 1-.5.5H9.5V10h-3v3.5H3a.5.5 0 0 1-.5-.5z" fill="currentColor"/></svg>';
  const title = document.createElement('span');
  title.textContent = 'Home';
  head.append(title);
  const icon = (name: keyof typeof ICON, x: number, y?: number) => {
    const i = document.createElement('div');
    i.className = 's-i';
    i.style.setProperty('--i', ICON[name]);
    i.style.left = `${x}px`;
    if (y !== undefined) i.style.top = `${y}px`;
    return i;
  };
  const toolbar = TOOLBAR.map(([n, x]) => icon(n, x, 62));
  const cards = document.createElement('div');
  cards.className = 's-cards';
  let k = 0;
  for (const s of shape()) {
    const card = document.createElement('div');
    card.className = 's-card';
    const name = document.createElement('div');
    name.className = 's-name';
    name.textContent = s.n;
    const count = document.createElement('span');
    count.textContent = String(s.c);
    name.append(count);
    card.append(name);
    for (let i = 0; i < Math.max(1, Math.min(MAX_ROWS, s.c)); i++, k++) {
      const row = document.createElement('div');
      row.className = 's-row';
      const bar = (css: Partial<CSSStyleDeclaration>) => {
        const b = document.createElement('div');
        b.className = 's-bar';
        Object.assign(b.style, css);
        return b;
      };
      row.append(
        icon('box', 24),
        icon('star', 54),
        bar({ left: '98px', width: '120px' }),
        // Clear of the date bar however narrow the list is.
        bar({ left: '298px', width: `min(${SUBJECT_W[k % SUBJECT_W.length]}, calc(100% - 382px))` }),
        bar({ right: '24px', width: '36px' }),
      );
      card.append(row);
    }
    cards.append(card);
  }
  el.append(head, ...toolbar, cards);
  document.body.append(el);
  // Follow Gmail's main area every frame, not only on resize: turning
  // bundles on slides the panel in, which moves the list 200px right while
  // the skeleton shows (it was left behind under the panel, QA 2026-12-13).
  const tick = () => {
    if (el.id !== ID) return;
    place(el);
    follow = requestAnimationFrame(tick);
  };
  follow = requestAnimationFrame(tick);
}

/** Fade the skeleton out over the list that is now showing (or at once). */
export function hideSkeleton(fade = true): void {
  const el = document.getElementById(ID);
  cancelAnimationFrame(follow);
  if (!el) return;
  el.id = `${ID}-out`;
  if (!fade || matchMedia('(prefers-reduced-motion: reduce)').matches) return el.remove();
  el.style.transition = `opacity ${FADE_MS}ms ease-out`;
  requestAnimationFrame(() => {
    el.style.opacity = '0';
    setTimeout(() => el.remove(), FADE_MS + 50);
  });
}

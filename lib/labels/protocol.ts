/**
 * The user's labels in the options page: it asks, and a tab of Gmail of that
 * account does it in Gmail's own settings (runner.ts). They talk through the
 * browser's storage only, as lib/sort does:
 *   labelReq:<a>  options page -> Gmail tab: list them, save one, remove one
 *   labels:<a>    Gmail tab -> options page: what came of it, and the labels as they are then
 *
 * A label goes by its whole path, as Gmail has it: "Projects/On-site/Acme".
 */

/** One label of the user's, in Gmail's order: what is inside another follows it. */
export interface Label {
  path: string;
  /** Its colour in Gmail's menu at the left, as #rrggbb. Null: it has none, or it is not known. */
  color: string | null;
  /** It has a line in that menu: only there can its colour be set. */
  listed: boolean;
}

/** `until`: so long the page waits for it. */
export type LabelReq = { at: number; until: number } & (
  | { kind: 'list' }
  /** `from`: the label that is changed, null for a new one. `path`: what it is to be. `color`: left out, it stays as it is. */
  | { kind: 'save'; from: string | null; path: string; color?: string | null }
  /** `all`: the label and every one inside it, as the user was told that they go. */
  | { kind: 'remove'; all: string[] }
);

export interface LabelAnswer {
  /** The request it is for (its `at`). */
  to: number;
  at: number;
  /** The tab that says so (runner.ts). It knows of what it did itself, and another may not yet: it gets the next request too. */
  by?: string;
  /** Null: they could not be read, or the tab does not know how they are now, also after something that was done. */
  labels: Label[] | null;
  /** What was not done, in words for the page. */
  error?: string;
  /** The label was made, renamed or moved, whatever came of its colour. */
  saved?: boolean;
}

/** So long the other tabs leave a request to the one that did the last. (A tab out of sight has its clock looked at once a second.) */
export const ELSE_MS = 2_000;
/** After this long every tab has heard of that. */
export const HEARD_MS = 600_000;

export const labelReqKey = (a: string) => `local:labelReq:${a}` as const;
export const labelsKey = (a: string) => `local:labels:${a}` as const;

/** Gmail's own colours for labels, as its menu has them (live 2026-12-31). */
export const COLORS = [
  '#e7e7e7', '#b6cff5', '#98d7e4', '#e3d7ff', '#fbd3e0', '#f2b2a8', '#757575', '#1e53b8', '#007286', '#7858c3', '#c2185b', '#d93025',
  '#ffc8af', '#ffdeb5', '#fbe983', '#fdedc1', '#b3efd3', '#a2dcc1', '#ff7537', '#ffad46', '#ebdbde', '#cca6ac', '#42d692', '#16a765',
];

/** "Projects/On-site/Acme" -> "Acme" */
export const leafOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
/** "Projects/On-site/Acme" -> "Projects/On-site"; '' at the top. */
export const outerOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('/')));
export const within = (path: string, outer: string): boolean => path === outer || path.startsWith(outer + '/');
/** What a label is called once `from` is called `to`: it goes along where it is that one or inside it. */
export const renamed = (path: string, from: string, to: string): string => (within(path, from) ? to + path.slice(from.length) : path);

/** The paths of Gmail's rows: each says its own name only, and stands further in than the one it is inside of. */
export function pathsOf(rows: readonly { name: string; indent: number }[]): string[] {
  const above: { indent: number; path: string }[] = [];
  return rows.map(({ name, indent }) => {
    while (above.length && above.at(-1)!.indent >= indent) above.pop();
    const path = above.length ? `${above.at(-1)!.path}/${name}` : name;
    above.push({ indent, path });
    return path;
  });
}

/** "rgb(22, 167, 101)" -> "#16a765". Null: no colour, or none to be seen. */
export function hexOf(css: string): string | null {
  const m = css.match(/^rgba?\((\d+), *(\d+), *(\d+)(?:, *([\d.]+))?\)$/);
  if (!m) return /^#[0-9a-f]{6}$/i.test(css) ? css.toLowerCase() : null;
  return m[4] === '0' ? null : '#' + m.slice(1, 4).map((n) => Number(n).toString(16).padStart(2, '0')).join('');
}

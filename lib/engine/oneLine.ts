/**
 * The buttons over an email beside our list stay on one line in a column
 * that is a little too narrow for them: they stand closer together: the space
 * at either side of each icon goes from Gmail's 12px down to 4px, then the one
 * between two groups from 20px down to 4px. Only where that is not enough do
 * they go on a second line, with Gmail's own spaces.
 *
 * (In a window of 1024px one button, More, stood alone on a second line, and
 * the text of the email 24px further down for it. Over the list they cannot go:
 * that has a toolbar of its own.)
 *
 * Gmail has the buttons in groups. Each icon has its space on both sides,
 * and a group begins with as much taken back. Its markup varies, so the
 * line is looked at once more in the end: where the buttons are on two
 * lines all the same, they get Gmail's spaces back.
 */

/** In the style of the bar while its buttons stand closer than Gmail has them. (No attribute says so: a picture of the email keeps none of ours: emailStill.ts.) */
const SIDE_VAR = '--tidings-acts-side';
const GAP_VAR = '--tidings-acts-gap';

/** The space at either side of an icon and between two groups, px: Gmail's own, and the least. */
const SIDE = 12;
const GAP = 20;
const LEAST = 4;

/** The rules for them. `bar`: the selector of the bar beside our list. */
export const oneLineCss = (bar: string): string => {
  const close = `${bar}[style*="${SIDE_VAR}"] .G-tF`;
  return `
${close} .G-Ni { margin-left: calc(-1 * var(${SIDE_VAR})) !important; }
${close} .G-Ni.G-aE { margin-right: var(${GAP_VAR}) !important; }
${close} .T-I { margin-left: var(${SIDE_VAR}) !important; margin-right: var(${SIDE_VAR}) !important; }`;
};

/** How close buttons have to stand that are `over` px too wide with Gmail's own spaces, `sides` of them beside icons and `gaps` between groups. Null: as Gmail has them, for they fit, or would not fit however close. */
export function closer(over: number, sides: number, gaps: number): { side: number; gap: number } | null {
  if (over <= 0 || sides <= 0 || over > (SIDE - LEAST) * sides + (GAP - LEAST) * gaps) return null;
  const side = Math.max(LEAST, SIDE - over / sides);
  const rest = over - (SIDE - side) * sides;
  // (Rounded down: never a part of a pixel too wide.)
  const down = (px: number): number => Math.max(LEAST, Math.floor(px * 10 + 1e-6) / 10);
  return { side: down(side), gap: gaps ? down(GAP - rest / gaps) : GAP };
}

const px = (el: HTMLElement, name: string, none: number): number => parseFloat(el.style.getPropertyValue(name)) || none;

/**
 * The `buttons` of `bar` that are on show get no more than `room` px, from
 * the bar's left edge to the end of the last icon.
 */
export function keepOneLine(bar: HTMLElement, buttons: readonly HTMLElement[], room: number): void {
  const view = bar.ownerDocument.defaultView!;
  const groups = [...new Set(buttons.map((b) => b.closest<HTMLElement>('.G-Ni')))].filter((g) => g !== null);
  const styled = (el: HTMLElement, name: 'marginLeft' | 'marginRight' | 'paddingLeft'): number => parseFloat(view.getComputedStyle(el)[name]) || 0;
  const [first, last] = [groups[0], groups[groups.length - 1]];
  const line = first?.parentElement;
  if (!first || !last || !line) return apartAgain(bar);
  // From the bar's left edge to where the first group begins. (Not where it stands: on two lines each is put to the
  // right.) The rest of the last group, after its icon, takes no room.
  const before = line.getBoundingClientRect().left + styled(line, 'paddingLeft') - bar.getBoundingClientRect().left;
  const after = last.getBoundingClientRect().right + styled(last, 'marginRight') - buttons[buttons.length - 1]!.getBoundingClientRect().right;
  const wide = before + groups.reduce((sum, g) => sum + g.getBoundingClientRect().width + styled(g, 'marginLeft') + styled(g, 'marginRight'), 0) - after;
  // What there is of either space. (The last icon's right one lies past the end.)
  const sides = 2 * buttons.length - groups.length - 1;
  const gaps = groups.filter((g) => g.matches('.G-aE')).length;
  const [side, gap] = [px(bar, SIDE_VAR, SIDE), px(bar, GAP_VAR, GAP)];
  const over = wide + (SIDE - side) * sides + (GAP - gap) * gaps - room;
  // (Half a pixel to spare: the browser reckons in parts of one.)
  const to = over > 0 ? closer(over + 0.5, sides, gaps) : null;
  if (to) {
    for (const [name, v] of [[SIDE_VAR, `${to.side}px`], [GAP_VAR, `${to.gap}px`]] as const) if (bar.style.getPropertyValue(name) !== v) bar.style.setProperty(name, v);
  } else apartAgain(bar);
  const top = (b: HTMLElement): number => b.getBoundingClientRect().top;
  if (!to || Math.abs(top(buttons[0]!) - top(buttons[buttons.length - 1]!)) <= 1) return;
  apartAgain(bar);
}

/** They stand as Gmail has them. */
export function apartAgain(bar: HTMLElement): void {
  for (const name of [SIDE_VAR, GAP_VAR]) if (bar.style.getPropertyValue(name)) bar.style.removeProperty(name);
}

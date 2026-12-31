import { describe, expect, it } from 'vitest';
import { COLORS, hexOf, leafOf, outerOf, pathsOf, renamed, within } from './protocol';

describe("the user's labels", () => {
  it('have their paths by how far in their rows stand', () => {
    const rows = (all: [string, number][]) => pathsOf(all.map(([name, indent]) => ({ name, indent })));
    expect(rows([['Finance', 0], ['Projects', 0], ['Cloud', 12], ['Umbrella', 24], ['On-site', 12], ['Acme', 24], ['Travel', 0]])).toEqual(['Finance', 'Projects', 'Projects/Cloud', 'Projects/Cloud/Umbrella', 'Projects/On-site', 'Projects/On-site/Acme', 'Travel']);
    // The same name in two places, and steps of another width.
    expect(rows([['A', 4], ['x', 20], ['B', 4], ['x', 20]])).toEqual(['A', 'A/x', 'B', 'B/x']);
  });

  it('go along with the one they are inside of, and not with one that only begins alike', () => {
    expect(['Work', 'Work/Acme', 'Workshop'].map((p) => renamed(p, 'Work', 'Old/Job'))).toEqual(['Old/Job', 'Old/Job/Acme', 'Workshop']);
    expect([within('Workshop', 'Work'), leafOf('a/b/c'), leafOf('a'), outerOf('a/b/c'), outerOf('a')]).toEqual([false, 'c', 'a', 'a/b', '']);
  });

  it('have the colour the page says, or none', () => {
    expect(['rgb(22, 167, 101)', '#16A765', 'rgba(0, 0, 0, 0)', '', 'transparent'].map(hexOf)).toEqual(['#16a765', '#16a765', null, null, null]);
    expect([COLORS.length, new Set(COLORS).size]).toEqual([24, 24]);
  });
});

/**
 * A label with no colour set comes back as Gmail's plain light-grey chip
 * (rgb 231,231,231 live, 2026-12-16): as a square on the panel's near-white
 * it vanished, so it takes the panel's grey instead. Pastel label colours stay.
 */
export function plainChip(color: string): boolean {
  const m = color.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/);
  if (!m) return false;
  const [r, g, b] = [+m[1]!, +m[2]!, +m[3]!];
  return Math.max(r, g, b) - Math.min(r, g, b) < 12 && Math.min(r, g, b) > 200;
}

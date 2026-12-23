/*
 * The label chips on our copies of Gmail's rows (lib/gmail-dom/snapshot).
 *
 * A bundle opens with copies of its rows as they last were, until Gmail's
 * search is in. Mail with two labels, one taken off in its bundle, then ↑ to
 * the other bundle: its copy still had the old chip, which went once Gmail's
 * rows came (Jay 2026-12-23). A label change goes on the copies at once.
 *
 * Gmail's chip is div.ar.as > div.at[title="<label path>"], one box per label.
 */
const chips = (row: Element) => [...row.querySelectorAll<HTMLElement>('.at[title]')].filter((c) => c.closest('.ar.as'));
const chipOf = (row: Element, label: string) => chips(row).find((c) => c.getAttribute('title') === label);
/** What stands for one label: its own box, or the chip alone when a box holds several. */
function boxOf(chip: HTMLElement): HTMLElement {
  const box = chip.closest<HTMLElement>('.ar.as')!;
  return box.querySelectorAll('.at[title]').length === 1 ? box : chip;
}
const subjectOf = (row: Element) => row.querySelector('.y6, .bog');

/** A label's chip as Gmail drew it last, with the box around the chips (rows without labels may have none). */
export type ChipLook = { box: HTMLElement; around: HTMLElement };
export function chipLook(row: Element, label: string): ChipLook | null {
  const chip = chipOf(row, label);
  const subject = subjectOf(row);
  if (!chip || !subject) return null;
  const box = boxOf(chip);
  // Up to what stands beside the subject.
  let around: HTMLElement = box;
  while (around.parentElement && !around.parentElement.contains(subject)) around = around.parentElement;
  const alone = around.cloneNode(true) as HTMLElement;
  for (const c of chips(alone)) if (c.getAttribute('title') !== label) boxOf(c).remove();
  return { box: box.cloneNode(true) as HTMLElement, around: alone };
}

export function takeChipOff(row: Element, label: string): void {
  const chip = chipOf(row, label);
  if (!chip) return;
  const subject = subjectOf(row);
  let gone = boxOf(chip);
  // The last one: the box around the chips goes too, as in a row without labels.
  while (gone.parentElement && gone.parentElement !== row && !gone.parentElement.contains(subject) && gone.parentElement.childElementCount === 1) gone = gone.parentElement;
  gone.remove();
}

export function putChipOn(row: Element, label: string, look: ChipLook): void {
  if (chipOf(row, label)) return;
  const there = chips(row);
  if (there.length) {
    const next = there.find((c) => (c.getAttribute('title') ?? '').localeCompare(label) > 0);
    const box = look.box.cloneNode(true) as HTMLElement;
    if (next) boxOf(next).before(box);
    else boxOf(there[there.length - 1]!).after(box);
    return;
  }
  subjectOf(row)?.before(look.around.cloneNode(true));
}

/**
 * The first moment of a tab that runs the new structure, before Gmail has
 * drawn anything: Gmail's column is kept out of sight from the start, so
 * that its own list never shows before ours stands in its place. Should
 * nothing of ours ever get going, the column comes into sight by itself
 * (lib/engine/column.ts).
 *
 * Kept apart from app.ts: the script that runs this is the first thing in
 * the tab and carries nothing it does not need.
 */
import { installStage, setStage } from '../engine/column';

export function bootStage(doc: Document): void {
  installStage(doc);
  setStage(doc, 'boot');
}

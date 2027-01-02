// @vitest-environment happy-dom
/** What is done to the labels in Gmail's own settings (labelsDom.ts), on the stand-in's (lib/fakepage/labelSettings.ts): above all what is not done. In a browser: e2e/v2-labels.mjs. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Labels } from '../fakepage/labelSettings';
import { Behind, closeAll, LABELS, labels, openLabels, paint, Refused, remove, save } from './labelsDom';

let gmail: Labels;
beforeEach(() => {
  vi.useFakeTimers();
  // (There is no layout here: what is in the page is to be seen.)
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', { configurable: true, get(this: HTMLElement) { return this.isConnected ? document.body : null; } });
  document.execCommand = () => false;
  document.body.innerHTML = '<div class="aeN"></div><div id="settings"></div>';
  location.hash = LABELS;
  gmail = new Labels({ doc: document, after: (ms, fn) => void setTimeout(fn, ms), touch: () => {}, relabel: () => {} });
  gmail.put([['Finance', '#1e53b8'], ['Finance/Acme', null], ['Projects', null], ['Projects/Acme', null], ['Projects/Acme/Old', '#16a765'], ['Projects/Cloud', null]]);
  gmail.view(document.getElementById('settings')!);
});
afterEach(() => vi.useRealTimers());

/** Gmail has more labels, and draws its settings anew. */
function more(...paths: string[]): void {
  gmail.put(paths.map((p) => [p, null]));
  const el = document.createElement('div');
  document.getElementById('settings')!.replaceWith(el);
  el.id = 'settings';
  gmail.view(el);
}
/** Waits for it as long as it takes. Gives what stopped it, or null. */
async function done(work: Promise<unknown>): Promise<Error | null> {
  let came: Error | null | undefined;
  work.then(() => (came = null), (e: Error) => (came = e));
  for (let ms = 0; came === undefined && ms < 60_000; ms += 50) await vi.advanceTimersByTimeAsync(50);
  return came!;
}
/** The user goes somewhere else in Gmail. */
function leaves(): void {
  location.hash = 'inbox';
  document.getElementById('settings')!.remove();
}
const paths = () => gmail.now.map(([p]) => p);
const open = () => document.querySelectorAll('[role="alertdialog"], [role="menu"]').length;

it('deletes a label, and one with others inside, where Gmail asks about just those', async () => {
  expect(await done(remove(['Finance/Acme']))).toBeNull();
  expect(paths()).toEqual(['Finance', 'Projects', 'Projects/Acme', 'Projects/Acme/Old', 'Projects/Cloud']);
  expect(await done(remove(['Projects/Acme', 'Projects/Acme/Old']))).toBeNull();
  expect(paths()).toEqual(['Finance', 'Projects', 'Projects/Cloud']);
});

it('deletes one whose path Gmail shows shortened, and does not take another for it', async () => {
  more('Projects that are on the way', 'Projects that are on the way/Acme', 'Projects that are on the way/Acme/Old');
  gmail.strange = 'longer';
  expect((await done(remove(['Projects that are on the way/Acme/Old'])))?.message).toMatch(/Nothing was deleted/);
  await done(closeAll());
  gmail.strange = null;
  expect(await done(remove(['Projects that are on the way/Acme/Old']))).toBeNull();
  expect(await done(remove(['Projects that are on the way', 'Projects that are on the way/Acme']))).toBeNull();
  expect(paths()).toEqual(['Finance', 'Finance/Acme', 'Projects', 'Projects/Acme', 'Projects/Acme/Old', 'Projects/Cloud']);
});

it.each([
  ['one name more than the user was told of', 'more', ['Projects/Acme', 'Projects/Acme/Old']],
  ['a name more, where the user was told of one only', 'more', ['Projects/Cloud']],
  ['a name that only begins like it', 'longer', ['Projects/Cloud']],
  ['no name at all', 'words', ['Projects', 'Projects/Acme', 'Projects/Acme/Old', 'Projects/Cloud']],
] as const)('deletes nothing where Gmail asks about %s', async (_what, strange, all) => {
  const was = paths();
  gmail.strange = strange;
  expect((await done(remove(all)))?.message).toMatch(/Nothing was deleted/);
  await done(closeAll());
  await vi.advanceTimersByTimeAsync(2000);
  expect([paths(), open()]).toEqual([was, 0]);
});

it('deletes nothing where Gmail has the same names inside one another otherwise', async () => {
  const was = paths();
  gmail.strange = 'depth';
  expect((await done(remove(['Projects', 'Projects/Acme', 'Projects/Acme/Old', 'Projects/Cloud'])))?.message).toMatch(/Nothing was deleted/);
  expect(paths()).toEqual(was);
});

it('leaves the address alone where a new message is open beside the labels, and goes there from anywhere else', async () => {
  location.hash = LABELS + '?compose=new';
  expect(await done(openLabels())).toBeNull();
  expect(location.hash).toBe(`#${LABELS}?compose=new`);
  location.hash = 'inbox';
  expect(await done(openLabels())).toBeNull();
  expect(location.hash).toBe('#' + LABELS);
});

it('sets a color and takes it off, whatever the words of the menu are', async () => {
  expect(await done(paint('Projects/Cloud', '#1e53b8'))).toBeNull();
  expect(await done(paint('Projects/Acme/Old', null))).toBeNull();
  expect(labels()!.filter((l) => /Cloud|Old/.test(l.path)).map((l) => l.color)).toEqual([null, '#1e53b8']);
});

it('says so where this tab does not have the label, whatever is asked for it, and waits a moment for it', async () => {
  const was = paths();
  for (const work of [() => save('Projects/New', 'Projects/Newer'), () => save('Projects/New', 'Projects/New'), () => save(null, 'New/Acme'), () => remove(['Projects/New'])]) expect(await done(work())).toBeInstanceOf(Behind);
  expect([paths(), open()]).toEqual([was, 0]);
  const late = done(save('Projects/New', 'Projects/Newer'));
  await vi.advanceTimersByTimeAsync(1000);
  more('Projects/New');
  expect([await late, paths().includes('Projects/Newer')]).toEqual([null, true]);
});

it('knows of no label once the user has left the settings, and that is no word on what this tab has', async () => {
  const opening = done(openLabels());
  leaves();
  expect([(await opening)?.message, labels()]).toEqual(['Gmail did not answer. Try again.', null]);
  const came = await done(save('Projects/Cloud', 'Projects/Sky'));
  expect([came instanceof Refused, came instanceof Behind]).toEqual([true, false]);
});

it.each([
  ['a label renamed', () => save('Projects/Cloud', 'Projects/Sky'), 'Projects/Sky', true],
  ['a label deleted', () => remove(['Projects/Cloud']), 'Projects/Cloud', false],
] as const)('has %s, and says that it is not to be seen, where the user leaves as soon as Gmail has closed its question', async (_what, work, path, there) => {
  let came: boolean | undefined;
  void work().then((seen) => (came = seen));
  while (!open()) await vi.advanceTimersByTimeAsync(5);
  while (open()) await vi.advanceTimersByTimeAsync(5);
  leaves();
  await vi.advanceTimersByTimeAsync(1000);
  expect([came, paths().includes(path)]).toEqual([false, there]);
});

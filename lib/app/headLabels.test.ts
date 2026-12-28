/**
 * l, a label, Enter, and z right behind it, on the email that is up: what the
 * user sees of that label beside its subject. It is gone from the z on, though
 * Gmail draws it there once more when its server has answered (labelEcho in
 * lib/fakepage/page.ts).
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { GONE_MS } from '../engine/headLabels';
import { appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
afterEach(() => new Promise<void>((done) => setTimeout(done, 0)));

function key(w: AppWorld, k: string): void {
  const { doc } = w.gmail;
  const win = doc.defaultView!;
  let at: Element = doc.activeElement ?? doc.body;
  at = at.shadowRoot?.activeElement ?? at;
  const e = new win.KeyboardEvent('keydown', { key: k, code: k.length === 1 ? 'Key' + k.toUpperCase() : k, bubbles: true, cancelable: true, composed: true });
  at.dispatchEvent(e as unknown as Event);
  if (k.length > 1 || e.defaultPrevented || at.tagName !== 'INPUT') return;
  (at as HTMLInputElement).value += k;
  at.dispatchEvent(new win.Event('input', { bubbles: true, composed: true }) as unknown as Event);
}

/** Email 3 is up, with the label Alpha, and the times of real Gmail. */
function reading(seed: number, echo: number | null): AppWorld {
  const w = appWorld([mail(t(5), ['Beta']), mail(t(4)), mail(t(3), ['Alpha'], { unread: false }), mail(t(2))], { seed, quirks: { bySelf: 0 } });
  Object.assign(w.gmail, { noticeMs: [36, 120], chipMs: [24, 44], labelEcho: echo });
  w.sched.advance(10_000);
  w.app.core.open(t(3));
  w.sched.advance(4000);
  expect(w.gmail.opened).toBe(t(3));
  return w;
}
/** The labels beside the subject: those Gmail has there, and those that are seen. */
function heads({ gmail: { doc } }: AppWorld): [gmails: string, seen: string] {
  const all = [...doc.querySelectorAll<HTMLElement>('div[role="main"] .ha .ahR')];
  const names = (chips: HTMLElement[]): string => chips.map((c) => c.querySelector('.hN')!.getAttribute('data-name')).filter((n) => n !== 'Inbox').join(' ');
  // (By the one rule that hides any: a whole page's style worked out at every ms takes a minute here.)
  const rule = doc.getElementById('tidings-head-labels')?.textContent?.replace(/ \{.*/, '');
  return [names(all), names(all.filter((c) => !rule || !c.matches(rule)))];
}
/** Those that are seen, as the document works it out. */
function displayed({ gmail: { doc } }: AppWorld): string {
  const all = [...doc.querySelectorAll<HTMLElement>('div[role="main"] .ha .ahR')];
  // (It keeps what it worked out about an element until that itself changes.)
  all.forEach((c) => c.setAttribute('data-looked-at', String(Math.random())));
  return all.filter((c) => doc.defaultView!.getComputedStyle(c).display !== 'none').map((c) => c.querySelector('.hN')!.getAttribute('data-name')).filter((n) => n !== 'Inbox').join(' ');
}
/** What there was to be seen in these ms, each time it was something else. */
function film(w: AppWorld, ms: number): { gmails: string[]; seen: string[] } {
  const log = { gmails: [] as string[], seen: [] as string[] };
  for (let i = 0; i < ms; i++) {
    const [gmails, seen] = heads(w);
    if (log.gmails.at(-1) !== gmails) log.gmails.push(gmails);
    if (log.seen.at(-1) !== seen) log.seen.push(seen);
    w.sched.advance(1);
  }
  return log;
}
function labelled(w: AppWorld): void {
  key(w, 'l');
  w.sched.advance(200);
  for (const k of ['b', 'e']) key(w, k);
  w.sched.advance(100);
  key(w, 'Enter');
}

describe('a label taken off again right after it was put on, beside the subject of the email', () => {
  it('z 169ms after Enter: it is gone from the key on and does not come back, though Gmail draws it there once more', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const w = reading(seed, 260);
      labelled(w);
      expect(film(w, 169).seen.at(-1)).toBe('Alpha Beta');
      expect(displayed(w)).toBe('Alpha Beta');
      key(w, 'Escape');
      key(w, 'z');
      expect([heads(w)[0], displayed(w)]).toEqual(['Alpha Beta', 'Alpha']);
      const { gmails, seen } = film(w, 6000);
      expect([seed, gmails, seen]).toEqual([seed, ['Alpha Beta', 'Alpha', 'Alpha Beta', 'Alpha'], ['Alpha']]);
      expect([w.gmail.box.get(t(3))!.labels, w.gmail.doc.getElementById('tidings-head-labels')]).toEqual([['Alpha'], null]);
      w.dispose();
    }
  });

  it('put on again after that it is seen as soon as Gmail has it there', () => {
    const w = reading(1, null);
    labelled(w);
    w.sched.advance(169);
    key(w, 'Escape');
    key(w, 'z');
    w.sched.advance(600);
    labelled(w);
    const { gmails, seen } = film(w, 1000);
    expect([gmails, seen]).toEqual([['Alpha', 'Alpha Beta'], ['Alpha', 'Alpha Beta']]);
    w.dispose();
  });

  it('what Gmail has there for good is seen once the time for that is over, and at once where bundles are switched off or another email is up', () => {
    for (const how of ['time', 'off', 'another']) {
      const w = reading(1, null);
      labelled(w);
      w.sched.advance(169);
      key(w, 'Escape');
      key(w, 'z');
      w.sched.advance(600);
      const sheet = (): boolean => !!w.gmail.doc.getElementById('tidings-head-labels');
      expect(sheet()).toBe(true);
      if (how === 'time') w.sched.advance(GONE_MS);
      if (how === 'off') w.app.stop();
      if (how === 'another') w.app.core.open(t(2));
      w.sched.advance(1);
      expect([how, sheet()]).toEqual([how, false]);
      w.dispose();
    }
  });
});

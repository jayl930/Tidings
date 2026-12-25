/** What Gmail's empty search box says in the first seconds of a tab (searchHint.ts): what it settled on last time, then whatever Gmail says itself. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import { NO_QUIRKS } from '../fakepage/page';
import { TestPage } from '../fakepage/testPage';
import { rng, Sched } from '../sim/sched';
import { sayHint, SETTLE_MS } from './searchHint';

/** A tab whose box is there, with what was noted in the tab before. `said()`: every text it had on show, one after the other. */
function tab(noted: string | null) {
  const sched = new Sched();
  const gmail = new TestPage(sched, rng(1), NO_QUIRKS, DEFAULT_GROUPING);
  gmail.signIn('someone@example.com');
  const box = gmail.search.input;
  const kept: string[] = [];
  const stands = sayHint(gmail.env, { read: () => noted, keep: (text) => void kept.push(text) });
  return { sched, gmail, box, kept, stands };
}

describe("the text in Gmail's empty search box", () => {
  it('is what Gmail settled on last time from the first frame, and stays when Gmail comes to say that itself', () => {
    const { sched, gmail, box, kept, stands } = tab('Ask Gmail');
    expect([stands, box.placeholder]).toEqual([true, 'Ask Gmail']);
    sched.advance(3_000);
    gmail.hint('Ask Gmail');
    sched.advance(60_000);
    expect([box.placeholder, kept]).toEqual(['Ask Gmail', []]);
  });

  it("is Gmail's own as soon as it says anything else, and that is noted for the next tab", () => {
    const { sched, gmail, box, kept } = tab('Ask Gmail');
    sched.advance(3_000);
    gmail.hint('Search or ask');
    sched.advance(60_000);
    expect([box.placeholder, kept]).toEqual(['Search or ask', ['Search or ask']]);
    // (What Gmail says later on is not about the first seconds.)
    gmail.hint('Search mail');
    sched.advance(60_000);
    expect([box.placeholder, kept]).toEqual(['Search mail', ['Search or ask']]);
  });

  it('is what Gmail began with in the next tab when nothing else has come after a while; in this one nothing changes under the eyes of the user', () => {
    const { sched, box, kept } = tab('Ask Gmail');
    sched.advance(SETTLE_MS - 1);
    expect(kept).toEqual([]);
    sched.advance(1_000);
    expect([box.placeholder, kept]).toEqual(['Ask Gmail', ['Search mail']]);
  });

  it('is left alone in the first tab of all, and noted', () => {
    const first = tab(null);
    expect(first.box.placeholder).toBe('Search mail');
    first.sched.advance(3_000);
    first.gmail.hint('Ask Gmail');
    first.sched.advance(60_000);
    expect([first.box.placeholder, first.kept]).toEqual(['Ask Gmail', ['Ask Gmail']]);
  });

  it('waits for the box', () => {
    const { gmail, box } = tab(null);
    box.remove();
    expect(sayHint(gmail.env, { read: () => 'Ask Gmail', keep: () => {} })).toBe(false);
  });
});

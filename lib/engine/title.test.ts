/**
 * The tab's title while Gmail is behind our list, by itself: what Gmail
 * writes there, and what stands there. (On Gmail's page, with everything
 * else: lib/app/title.test.ts.)
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { Sched } from '../sim/sched';
import { BEHIND } from './column';
import type { Env } from './env';
import { COUNT_MS, Title } from './title';

function tab(menu: string | null = '3', name = 'Inbox') {
  const sched = new Sched();
  const doc = new Window().document as unknown as Document;
  let hash = 'inbox';
  doc.body.innerHTML = `<div class="aeN"><div class="TO"><a class="J-Ke n0" href="https://mail.google.com/mail/u/0/#inbox">${name}</a>${menu === null ? '' : `<div class="bsU">${menu}</div>`}</div></div>`;
  const after = (ms: number, fn: () => void): (() => void) => {
    let on = true;
    sched.after(ms, () => on && fn());
    return () => void (on = false);
  };
  const title = new Title({ doc, hash: () => hash, after } as unknown as Env);
  return {
    sched,
    says: () => doc.title,
    /** Gmail writes a title. */
    gmail(text: string) {
      doc.title = text;
      title.look();
    },
    /** Gmail is sent behind our list, or is not any more. The next look at it is a moment later. */
    behind(on: boolean, to = hash) {
      doc.documentElement.toggleAttribute(BEHIND, on);
      hash = to;
    },
    menu: (count: string) => void (doc.querySelector('.bsU')!.textContent = count),
    title,
  };
}

describe("the tab's title", () => {
  it("is what Gmail writes while nothing of ours is behind the list", () => {
    const t = tab();
    for (const text of ['Inbox (3) - someone@example.com - Gmail', 'Plan - someone@example.com - Gmail', 'Sent - someone@example.com - Gmail']) {
      t.gmail(text);
      t.sched.advance(1000);
      expect(t.says()).toBe(text);
    }
  });

  it("stays the inbox's behind our list, and the number goes on with Gmail's menu", () => {
    const t = tab('3', '받은편지함');
    t.gmail('받은편지함 (3) - someone@example.com - Gmail');
    t.behind(true, 'search/x');
    t.gmail('검색결과 (9) - someone@example.com - Gmail');
    expect(t.says()).toBe('받은편지함 (3) - someone@example.com - Gmail');
    t.menu('1,204');
    t.sched.advance(COUNT_MS);
    expect(t.says()).toBe('받은편지함 (1,204) - someone@example.com - Gmail');
    t.menu('');
    t.sched.advance(COUNT_MS);
    expect(t.says()).toBe('받은편지함 - someone@example.com - Gmail');
    t.menu('2');
    t.sched.advance(COUNT_MS);
    expect(t.says()).toBe('받은편지함 (2) - someone@example.com - Gmail');
    // Back at the inbox it stands until Gmail has written its own.
    t.behind(false, 'inbox');
    t.sched.advance(COUNT_MS * 4);
    expect(t.says()).toBe('받은편지함 (2) - someone@example.com - Gmail');
    t.gmail('받은편지함 (5) - someone@example.com - Gmail');
    expect(t.says()).toBe('받은편지함 (5) - someone@example.com - Gmail');
  });

  it("is Gmail's last word where the user comes to see that", () => {
    const t = tab();
    t.gmail('Inbox (3) - someone@example.com - Gmail');
    t.behind(true, 'all/x');
    t.gmail('Plan - someone@example.com - Gmail');
    expect(t.says()).toBe('Inbox (3) - someone@example.com - Gmail');
    t.behind(false);
    t.sched.advance(COUNT_MS);
    expect(t.says()).toBe('Plan - someone@example.com - Gmail');
  });

  it('keeps the number Gmail wrote last where its menu does not say one, and is left alone while the inbox had no title yet', () => {
    const t = tab();
    t.behind(true, 'search/x');
    t.gmail('Search results - someone@example.com - Gmail');
    expect(t.says()).toBe('Search results - someone@example.com - Gmail');
    t.behind(false, 'inbox');
    t.gmail('Inbox (3) - someone@example.com - Gmail');
    t.behind(true, 'search/x');
    (t.title as unknown as { env: { doc: Document } }).env.doc.body.innerHTML = '';
    t.gmail('Search results - someone@example.com - Gmail');
    expect(t.says()).toBe('Inbox (3) - someone@example.com - Gmail');
  });

  it('is not written any more once it is over', () => {
    const t = tab();
    t.gmail('Inbox (3) - someone@example.com - Gmail');
    t.behind(true, 'search/x');
    t.gmail('Search results - someone@example.com - Gmail');
    t.title.stop();
    t.menu('4');
    t.sched.advance(COUNT_MS * 4);
    expect(t.says()).toBe('Inbox (3) - someone@example.com - Gmail');
  });
});

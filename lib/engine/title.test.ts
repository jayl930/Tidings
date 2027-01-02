/**
 * The tab's title while Gmail is behind our list, by itself: what Gmail
 * writes there, and what stands there. (On Gmail's page, with everything
 * else: lib/app/title.test.ts.)
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { BEHIND } from './column';
import type { Env } from './env';
import { Title } from './title';

function tab(menu: string | null = '3', name = 'Inbox') {
  /** Who follows Gmail's menu. */
  const heeds = new Set<() => void>();
  const doc = new Window().document as unknown as Document;
  let hash = 'inbox';
  doc.body.innerHTML = `<div class="aeN"><div class="TO"><a class="J-Ke n0" href="https://mail.google.com/mail/u/0/#inbox">${name}</a>${menu === null ? '' : `<div class="bsU">${menu}</div>`}</div></div>`;
  const watch = (el: Element, fn: () => void): (() => void) => {
    expect(el.className).toBe('aeN');
    heeds.add(fn);
    return () => void heeds.delete(fn);
  };
  const title = new Title({ doc, hash: () => hash, watch } as unknown as Env);
  return {
    heeds,
    says: () => doc.title,
    /** Gmail writes a title. */
    gmail(text: string) {
      doc.title = text;
      title.look();
    },
    /** Gmail is sent behind our list, or is not any more. The engine looks at it then. */
    behind(on: boolean, to = hash) {
      doc.documentElement.toggleAttribute(BEHIND, on);
      hash = to;
      title.look();
    },
    menu(count: string) {
      doc.querySelector('.bsU')!.textContent = count;
      for (const fn of [...heeds]) fn();
    },
    title,
  };
}

describe("the tab's title", () => {
  it("is what Gmail writes while nothing of ours is behind the list", () => {
    const t = tab();
    for (const text of ['Inbox (3) - someone@example.com - Gmail', 'Plan - someone@example.com - Gmail', 'Sent - someone@example.com - Gmail']) {
      t.gmail(text);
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
    expect(t.says()).toBe('받은편지함 (1,204) - someone@example.com - Gmail');
    t.menu('');
    expect(t.says()).toBe('받은편지함 - someone@example.com - Gmail');
    t.menu('2');
    expect(t.says()).toBe('받은편지함 (2) - someone@example.com - Gmail');
    expect(t.heeds.size).toBe(1);
    // Back at the inbox it stands until Gmail has written its own.
    t.behind(false, 'inbox');
    expect([t.says(), t.heeds.size]).toEqual(['받은편지함 (2) - someone@example.com - Gmail', 0]);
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
    expect(t.says()).toBe('Inbox (3) - someone@example.com - Gmail');
  });
});

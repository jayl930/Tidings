/**
 * What the app decides by itself. Everything it wires together is tested
 * where it stands on Gmail's page (lib/screen/screen.test.ts); here is the
 * one thing it reads on its own: how much unread mail Gmail's title names.
 */
import { describe, expect, it } from 'vitest';
import { unreadIn } from '../engine/title';

describe("the number of unread mail in the tab's title", () => {
  it('is read as Gmail writes it', () => {
    expect(unreadIn('Inbox (3) - someone@example.com - Gmail', 'Inbox')).toBe('3');
    expect(unreadIn('Inbox (1,234) - someone@example.com - Gmail', 'Inbox')).toBe('1234');
    expect(unreadIn('받은편지함 (12) - someone@example.com - Gmail', '받은편지함')).toBe('12');
    expect(unreadIn('Inbox (1 234) - Gmail', 'Inbox')).toBe('1234');
  });

  it('is none when the title names none', () => {
    expect(unreadIn('Inbox - someone@example.com - Gmail', 'Inbox')).toBe('');
    expect(unreadIn('Inbox', 'Inbox')).toBe('');
  });

  it("is not known from a title that is not the inbox's: Gmail's before its list is there, an email's, a search's, another view's", () => {
    for (const title of ['', 'Gmail', 'Re: plan (3) - someone@example.com - Gmail', 'Search results (12) - Gmail', '"Work" (2) - Gmail', 'Inbox zero (4) - Gmail', 'Inboxes (4) - Gmail'])
      expect(unreadIn(title, 'Inbox'), title).toBeNull();
  });
});

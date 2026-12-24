/**
 * What the app decides by itself. Everything it wires together is tested
 * where it stands on Gmail's page (lib/screen/screen.test.ts); here is the
 * one thing it reads on its own: how much unread mail Gmail's title names.
 */
import { describe, expect, it } from 'vitest';
import { unreadIn } from './app';

describe("the number of unread mail in the tab's title", () => {
  it('is read as Gmail writes it', () => {
    expect(unreadIn('Inbox (3) - someone@example.com - Gmail')).toBe('3');
    expect(unreadIn('Inbox (1,234) - someone@example.com - Gmail')).toBe('1234');
    expect(unreadIn('받은편지함 (12) - someone@example.com - Gmail')).toBe('12');
    expect(unreadIn('Inbox (1 234) - Gmail')).toBe('1234');
  });

  it('is none when the title names none', () => {
    expect(unreadIn('Inbox - someone@example.com - Gmail')).toBe('');
    expect(unreadIn('Gmail')).toBe('');
    expect(unreadIn('')).toBe('');
  });

  it('is not taken from other brackets in the title', () => {
    expect(unreadIn('Re: plan (draft) - someone@example.com - Gmail')).toBe('');
    expect(unreadIn('Meeting (Q3 numbers) - Gmail')).toBe('');
  });
});

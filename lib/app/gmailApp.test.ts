/** Which pages of mail.google.com are Gmail's app, the one we belong on. */
import { describe, expect, it } from 'vitest';
import { isGmailApp } from './gmailApp';

const is = (address: string): boolean => isGmailApp(new URL(address, 'https://mail.google.com'));

describe("Gmail's app", () => {
  it('is at its own address, for any account, on any screen of it', () => {
    for (const address of ['/mail', '/mail/', '/mail/u/0', '/mail/u/0/', '/mail/u/12/', '/mail/u/0/#inbox', '/mail/u/0/#inbox/FMfcgzGwJRvf', '/mail/u/1/#search/is%3Astarred', '/mail/u/0/?tab=rm&ogbl#inbox', '/mail/u/0/?view=#inbox']) expect(is(address), address).toBe(true);
  });

  it('opens a compose link in itself', () => {
    for (const address of ['/mail/?view=cm&fs=1&to=someone@example.com', '/mail/u/0/?view=cm&fs=1&tf=1']) expect(is(address), address).toBe(true);
  });

  it('is none of the other pages there: an email in a window of its own, a print view, an attachment, Chat', () => {
    for (const address of [
      '/mail/u/0/popout?ver=1a2b3c',
      '/mail/u/0/?ui=2&view=btop&ver=1a2b3c&search=inbox&th=%23thread-f%3A17',
      '/mail/u/0/?ui=2&view=lg&permmsgid=msg-f:17',
      '/mail/u/0/?ui=2&ik=1a2b3c&view=pt&search=all&permthid=thread-f:17',
      '/mail/u/0/?ui=2&ik=1a2b3c&attid=0.1&permmsgid=msg-f:17&th=17&view=att&disp=inline',
      '/mail/u/0/?view=om&permmsgid=msg-f:17',
      '/chat/u/0/',
      '/mail/u/0/chat',
      '/mail/mu/mp/12/',
      '/mail/u/me/',
      '/mail/feed/atom',
      '/',
    ])
      expect(is(address), address).toBe(false);
  });
});

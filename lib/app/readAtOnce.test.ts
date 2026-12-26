/**
 * "Mark read as soon as an email opens" turned off, with the whole app on
 * the stand-in for Gmail's page: Shift+U, Shift+I and z after an email was
 * up are right in Gmail, whether Gmail marks what it has up as read or never
 * does (the user's own setting there). The rules: lib/core/readAtOnce.test.ts.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts } from '../core/types';
import { appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';

const A = 'thread-f:3';
const MAILS: Facts[] = [mail(A, ['Work']), mail('thread-f:2', ['Work']), mail('thread-f:1', ['News'], { unread: false })];

let w: AppWorld | null = null;
afterEach(() => {
  w?.dispose();
  w = null;
});

for (const split of [false, true])
  for (const never of [false, true])
    describe(`an email that was up, ${split ? 'beside the list' : 'on the whole screen'}, where Gmail ${never ? 'never marks it read' : 'marks it read'}`, () => {
      function up() {
        const it = (w = appWorld(MAILS, { split, settings: {}, prefs: { markReadOnOpen: false }, quirks: { staysUnread: never ? 1 : 0 } }));
        it.sched.advance(20_000);
        it.app.core.open(A);
        it.sched.advance(4000);
        expect(it.app.runner.showing()).toBe(A);
        const key = (k: string, shiftKey = false, ms = 6000): void => {
          const { doc } = it.gmail;
          doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)('keydown', { key: k, shiftKey, bubbles: true, cancelable: true }) as unknown as Event);
          it.sched.advance(ms);
        };
        const says = () => [it.app.core.facts(A)!.unread, it.gmail.box.get(A)!.unread].map((x) => (x ? 'unread' : 'read')).join(' / ');
        return { it, key, says };
      }

      it('its row says what Gmail has, and goes on doing so once it is closed', () => {
        const { key, says } = up();
        expect(says()).toBe(never ? 'unread / unread' : 'unread / read');
        key('Escape');
        expect(says()).toBe(never ? 'unread / unread' : 'read / read');
      });

      it('Shift+U makes it unread in Gmail, and z read again', () => {
        const { it, key, says } = up();
        key('U', true);
        expect([it.app.core.view.open === A, says()]).toEqual([false, 'unread / unread']);
        key('z');
        expect(says()).toBe('read / read');
        expect(it.app.core.commands.open()).toEqual([]);
      });

      it('Shift+I shows it as read at once and makes it so in Gmail, and z unread again', () => {
        const { it, key, says } = up();
        key('I', true, 20);
        expect(says()).toMatch(/^read/);
        key('Escape');
        expect(says()).toBe('read / read');
        key('z', false, 12_000);
        expect(says()).toBe('unread / unread');
        expect(it.app.core.commands.open()).toEqual([]);
      });
    });

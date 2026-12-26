/**
 * What the app is told of the world around Gmail's page (app.ts says what
 * for), in Gmail's tab: the tab coming to be looked at again or going out
 * of sight, the network coming back, the time of day, and the browser's
 * other tabs. Handed the tab's window, as the engine's own door is
 * (lib/engine/browser.ts), and the call that opens our options page: that is
 * the extension's to do.
 */
import type { Outside } from './app';
import type { Clock } from './labelLog';
import { joinTabs } from './tabs';

/** The time of day, by the tab's own clock. */
export const browserClock = (win: Pick<typeof globalThis, 'Date'>): Clock => ({
  now: () => win.Date.now(),
  write: (ms) => new win.Date(ms).toISOString(),
  read: (written) => win.Date.parse(written),
});

export function browserOutside(win: Window & typeof globalThis, options: Outside['options']): Outside {
  const doc = win.document;
  const visible = (): boolean => doc.visibilityState === 'visible';
  return {
    onWake(fn) {
      const heard = (): void => fn();
      /** The tab came to the front, or went from it: only the first is a wake. */
      const turned = (): void => {
        if (visible()) fn();
      };
      doc.addEventListener('visibilitychange', turned);
      win.addEventListener('focus', heard);
      win.addEventListener('online', heard);
      return () => {
        doc.removeEventListener('visibilitychange', turned);
        win.removeEventListener('focus', heard);
        win.removeEventListener('online', heard);
      };
    },
    onSight(fn) {
      const turned = (): void => fn(visible());
      doc.addEventListener('visibilitychange', turned);
      return () => doc.removeEventListener('visibilitychange', turned);
    },
    visible,
    options,
    clock: browserClock(win),
    joins: () => joinTabs(win),
  };
}

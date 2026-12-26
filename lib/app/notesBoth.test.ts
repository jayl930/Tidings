// @vitest-environment happy-dom
/**
 * The day the extension is updated, a tab of the one structure is followed
 * by one of the other: the new one after the earlier one, and back where the
 * user wants that (earlier.ts). What either notes for the first frame of the
 * next tab is read by the other as it is meant. (The notes of the switch, the
 * theme and the search box: atHand.test.ts. The settings: stored.test.ts. The
 * inbox: inboxNote.test.ts. The label log: labelLogBoth.test.ts.)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bootPlaceholders, rememberSlot } from '../gmail-dom/bootSlot';
import { hideSkeleton, rememberHomeShape, showSkeleton } from '../gmail-dom/skeleton';
import { RAIL_W } from '../engine/column';
import { firstLooks, type FirstLook } from './firstLook';
import { lastHome } from './lastHome';

const site = () => localStorage;
const LOOK: FirstLook = { width: 300, card: 'rgb(255, 255, 255)', shares: null, mail: null, bundles: [1, 4], cards: true, foot: 34 };

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  document.body.innerHTML = '<div style="display: flex"><div role="navigation"></div><div class="nH bkK"><div role="main"></div></div></div>';
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 900, bottom: 700, width: 900, height: 700 } as DOMRect);
});
afterEach(() => {
  hideSkeleton(false);
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

/** Home in grey as the earlier structure draws it: each card's name and its number. */
const grey = (): (string | null)[] => {
  showSkeleton();
  return [...document.querySelectorAll('#gb-skel .s-name')].map((el) => el.textContent);
};
/** The place the earlier structure keeps for its panel in the first frame, by its width. None: null. */
const place = async (): Promise<string | null> => {
  bootPlaceholders(true);
  // (It looks whenever something comes onto Gmail's page.)
  document.body.append(document.createElement('div'));
  await vi.advanceTimersByTimeAsync(20);
  return document.querySelector<HTMLElement>('.gmail-bundles-slot')?.style.width ?? null;
};

describe('what was on Home', () => {
  it('noted by the earlier structure, is on it in the new one', () => {
    rememberHomeShape([{ name: 'Starred', count: 3 }, { name: 'Important', count: 0 }]);
    expect(lastHome(site).read()).toEqual([{ name: 'Starred', total: 3, unread: 0 }, { name: 'Important', total: 0, unread: 0 }]);
  });

  it('noted by the new one, is on it in the earlier one, and nothing noted is no note there', () => {
    lastHome(site).keep([{ name: 'Starred', total: 2, unread: 1 }, { name: 'Bills', total: 5, unread: 0 }]);
    expect(grey()).toEqual(['Starred2', 'Bills5']);
    hideSkeleton(false);
    lastHome(site).keep([]);
    // (By the names of the sections, as without a note.)
    expect(grey().map((s) => s?.replace(/\d+$/, ''))).toEqual(['Starred', 'Important']);
  });
});

describe('how the panel stood', () => {
  it('noted by the earlier structure, is how it stands in the new one, wide or folded', () => {
    const tinted = 'color-mix(in srgb, rgb(255, 255, 255) 96%, #6f8fbf)';
    rememberSlot({ w: 320, bg: tinted, mb: '16px' });
    expect(firstLooks(site).read()).toMatchObject({ width: 320, card: 'rgb(255, 255, 255)' });
    rememberSlot({ w: RAIL_W, bg: tinted, mb: '16px' });
    expect(firstLooks(site).read()).toMatchObject({ width: null });
  });

  it('noted by the new one, is how it stands in the earlier one, wide or folded', async () => {
    firstLooks(site).keep(LOOK);
    expect(await place()).toBe('300px');
    document.querySelector('.gmail-bundles-slot')!.remove();
    firstLooks(site).keep({ ...LOOK, width: null });
    expect(await place()).toBe(`${RAIL_W}px`);
  });
});

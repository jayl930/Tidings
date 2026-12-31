/**
 * The table of keys as a whole: no key has two things to do in one mode,
 * and what every mode does with every key, as a list to read. Whoever adds
 * a key finds here what it changed. (What the keys do to the mail and to
 * the screen: screen.test.ts.)
 */
import { describe, expect, it } from 'vitest';
import { entryOf, KEYS, stops, type KeyMode } from './keyTable';
import { OURS } from './ours';

const MODES: readonly KeyMode[] = ['starting', 'rowless', 'list', 'panel', 'coming', 'changing', 'reading', 'reading-split', 'gmail', 'gmail-email', 'gmail-panel', 'guest', 'empty', 'menu', 'sheet'];
/** Keys nobody has an entry for: a letter, those that go on to Gmail from everywhere, those that are nobody's. */
const OTHERS = ['a', '/', 'c', 'g', '?', ' ', 'Backspace', 'Delete', 'Tab', 'F5'];
const ALL = [...new Set([...KEYS.flatMap((e) => e.keys), ...OTHERS])];

const NAMES: Record<string, string> = { ArrowDown: 'Down', ArrowUp: 'Up', ArrowLeft: 'Left', ArrowRight: 'Right', Escape: 'Esc', ' ': 'Space' };
const nameOf = (key: string, shift: boolean): string => (shift ? 'Shift+' : '') + (NAMES[key] ?? (shift ? key.toUpperCase() : key));

/** What a mode does with a key: what its entry says, or what becomes of a key without one. `off`: the options that turn keys off. */
function doing(mode: KeyMode, key: string, shift: boolean, off: readonly string[] = []): string {
  const e = entryOf(mode, key, shift, off);
  if (e) return `${e.what}${e.repeat ? ', on and on while held down' : ''}${e.off ? ` (${e.off})` : ''}`;
  return stops(mode, key) ? 'stops here' : "Gmail's";
}

/** Everything a mode does, each thing with the keys that do it. A key that does the same with Shift is named once. */
function listOf(mode: KeyMode): string[] {
  const by = new Map<string, string[]>();
  const put = (what: string, name: string) => by.set(what, [...(by.get(what) ?? []), name]);
  for (const key of ALL) {
    const [plain, shifted] = [doing(mode, key, false), doing(mode, key, true)];
    put(plain, nameOf(key, false));
    if (shifted !== plain) put(shifted, nameOf(key, true));
  }
  return [...by].map(([what, keys]) => `${keys.join(' ')}: ${what}`);
}

describe('the table of keys', () => {
  it('has one thing to do for a key in a mode, never two: a second only for a key that is turned off', () => {
    const twice: string[] = [];
    for (const mode of MODES)
      for (const key of ALL)
        for (const shift of [false, true]) {
          const all = KEYS.filter((e) => e.keys.includes(key) && e.in.includes(mode) && (e.shift === 'any' || shift === (e.shift === 'with')));
          if (all.length > 1 && !(all.length === 2 && all[0]!.off && !all[1]!.off)) twice.push(`${mode}, ${nameOf(key, shift)}: ${all.map((e) => e.what).join(' and ')}`);
        }
    expect(twice).toEqual([]);
  });

  it('says of every mode what it does with every key', () => {
    const lists = Object.fromEntries(MODES.map((mode) => [mode, listOf(mode)]));
    expect(lists).toEqual({
      // An email the user went to in Gmail's own way, not known to be in the inbox.
      guest: [
        "j k Down Up o Enter Right Shift+U e y [ ] i s x * l z Home End p v b ! m t . + = - _ , r Shift+\\ Space Tab ? a / c g Backspace Delete F5: Gmail's",
        'u Esc Left: closes the email, on and on while held down',
        'Shift+E Shift+D: nothing: with Caps Lock on, Gmail would take it for the key without Shift',
        'd: deletes, and does nothing where that would be for good (deleteRow)',
        "#: nothing in Trash and Spam, and Gmail's own elsewhere (deleteRow)",
        '\\: folds the panel, or unfolds it (collapse)',
      ],
      // The first moment of a tab: our list has no rows yet.
      starting: [
        'j Down: the next row, once there are rows, on and on while held down',
        'Shift+J Shift+K Shift+O u Esc Shift+Y [ ] i Shift+S Shift+X * Shift+L Shift+Z p b ! m t . + = - _ , r Shift+\\ a Backspace Delete: stops here',
        'k Up: the row above, once there are rows, on and on while held down',
        "o Enter Right: opens the row's email, once there are rows",
        'Shift+U y Shift+I s: nothing: nobody has seen the row yet; what is pressed after it does not count either until there are rows',
        'Left: hands the keys to the panel, on and on while held down',
        'e: nothing: nobody has seen the row yet; what is pressed after it does not count either until there are rows (archiveRow)',
        'Shift+E Shift+D: nothing: with Caps Lock on, Gmail would take it for the key without Shift',
        'd #: nothing: nobody has seen the row yet; what is pressed after it does not count either until there are rows (deleteRow)',
        'x: ticks the row, or unticks it, once there are rows',
        'l: nothing: nobody has seen the row yet; what is pressed after it does not count either until there are rows (label)',
        'z: takes the last change back, if there is one',
        "Home End Space Tab ? / c g F5: Gmail's",
        'v: shows every conversation with the label of the pinned bundle (viewAll)',
        'Shift+V: shows the conversations of the pinned bundle the user has written in, or the bundle again (viewSent)',
        '\\: folds the panel, or unfolds it (collapse)',
      ],
      // Our list, with the email that was just closed under the keys and no row of it there yet: what goes from row to row waits for that.
      rowless: [
        'j Down: the next row, once there are rows, on and on while held down',
        'Shift+J Shift+K Shift+O u Esc y [ ] i Shift+S Shift+X * Shift+L Shift+Z p v b ! m t . + = - _ , r Shift+\\ a Backspace Delete: stops here',
        'k Up: the row above, once there are rows, on and on while held down',
        "o Enter Right: opens the row's email, on and on while held down",
        'Shift+U: marks as unread',
        'Left: hands the keys to the panel, on and on while held down',
        'e: archives (archiveRow)',
        'Shift+E Shift+D: nothing: with Caps Lock on, Gmail would take it for the key without Shift',
        'd #: deletes (deleteRow)',
        'Shift+I: marks as read',
        's: puts a star on, or takes it off',
        'x: ticks the row, or unticks it, once there are rows',
        'l: opens the label picker (label)',
        'z: takes the last change back, if there is one',
        "Home End Space Tab ? / c g F5: Gmail's",
        '\\: folds the panel, or unfolds it (collapse)',
      ],
      // Our list, no email.
      list: [
        'j Down: the next row, or the next email, on and on while held down',
        'Shift+J Shift+K Shift+O Shift+Y [ ] i Shift+S Shift+X Shift+L Shift+Z p Shift+B Shift+M t Shift+. Shift+, r Shift+\\ a Backspace Delete: stops here',
        'k Up: the row above, or the email before, on and on while held down',
        "o Enter Right: opens the row's email, on and on while held down",
        'u: reads the inbox afresh, as the button Refresh does',
        'Shift+U: marks as unread',
        'Esc: in "View all" and "Sent" leads back to the bundle, with no row ticked',
        'Left: hands the keys to the panel, on and on while held down',
        'e: archives (archiveRow)',
        'Shift+E Shift+D: nothing: with Caps Lock on, Gmail would take it for the key without Shift',
        'd #: deletes (deleteRow)',
        'y: archives the ticked rows, or the email that is up',
        'Shift+I: marks as read',
        's: puts a star on, or takes it off',
        'x: ticks the row, or unticks it',
        '*: and a letter after it: ticks all rows, none, or those of one kind',
        'l: opens the label picker (label)',
        'z: takes the last change back, if there is one',
        "Home End Space Tab ? / c g F5: Gmail's",
        "v: moves the ticked rows, by Gmail's own menu, or shows every conversation with the label of the pinned bundle, or the bundle again (viewAll)",
        'Shift+V: shows the conversations of the pinned bundle the user has written in, or the bundle again (viewSent)',
        "b: snoozes the ticked rows, or the cursor's, by Gmail's own menu",
        '!: reports the ticked rows as spam',
        'm: mutes the ticked rows',
        'Shift+T: adds the ticked rows to Tasks',
        ".: opens the toolbar's More",
        '+ =: marks the ticked rows as important',
        '-: marks the ticked rows as not important',
        "_: is Gmail's own key, for the ticked rows",
        ',: puts the keyboard on the toolbar over the list',
        '\\: folds the panel, or unfolds it (collapse)',
      ],
      // The keys are with the panel of bundles.
      panel: [
        'j Down: the next bundle, on and on while held down',
        'Shift+J Shift+K o u Left Shift+E Shift+D # y [ ] i s Shift+X * Shift+L Shift+Z Shift+P b ! m t . + = - _ , Shift+R Shift+\\ a Backspace Delete: stops here',
        'k Up: the bundle above, on and on while held down',
        'Enter Right Esc: hands the keys back to the list, on and on while held down',
        'e: archives the whole bundle on screen (archiveBundle)',
        'd: deletes the whole bundle on screen (trashBundle)',
        'x: nothing: no row is in sight for it',
        'l: opens the label picker (label)',
        'z: takes the last change back, if there is one',
        'Home: the first of the panel, on and on while held down',
        'End: the last of the panel, on and on while held down',
        'p: pins the bundle on screen, or unpins it (pin)',
        "v: moves the ticked rows, by Gmail's own menu, or shows every conversation with the label of the pinned bundle, or the bundle again (viewAll)",
        'Shift+V: shows the conversations of the pinned bundle the user has written in, or the bundle again (viewSent)',
        'r: reads the inbox afresh and sorts the bundles by it (refresh)',
        '\\: folds the panel, or unfolds it (collapse)',
        "Space Tab / c g F5: Gmail's",
        '?: opens the sheet of keys',
      ],
      // An email was asked for, our list is still on show.
      coming: [
        'j Down: the next row, or the next email, on and on while held down',
        'Shift+J Shift+K o Enter Right Shift+Y i Shift+S Shift+X * Shift+L Shift+Z p v b ! m t . + = - _ , r Shift+\\ a Backspace Delete: stops here',
        'k Up: the row above, or the email before, on and on while held down',
        'u Esc Left: closes the email, on and on while held down',
        'Shift+U: marks as unread',
        'e: archives (archiveRow)',
        'Shift+E Shift+D: nothing: with Caps Lock on, Gmail would take it for the key without Shift',
        'd #: deletes (deleteRow)',
        'y: archives the ticked rows, or the email that is up',
        '[: archives, and the email below comes up',
        ']: archives, and the email above comes up',
        'Shift+I: marks as read',
        's: puts a star on, or takes it off',
        'x: ticks the row, or unticks it',
        'l: opens the label picker (label)',
        'z: takes the last change back, if there is one',
        "Home End Tab ? / c g F5: Gmail's",
        '\\: folds the panel, or unfolds it (collapse)',
        'Space: a page down in the email, where its picture stands there while Gmail is away from it; nothing where it is not up yet, on and on while held down',
        'Shift+Space: a page up, likewise, on and on while held down',
      ],
      // The same, the email before still up alone.
      changing: [
        'j: the next row, or the next email, on and on while held down',
        'Shift+J Shift+K Down Up o Enter Right Shift+Y i Shift+S Shift+X * Shift+L Shift+Z p v b ! m t . + = - _ , r Shift+\\ a Backspace Delete: stops here',
        'k: the row above, or the email before, on and on while held down',
        'u Esc Left: closes the email, on and on while held down',
        'Shift+U: marks as unread',
        'e: archives (archiveRow)',
        'Shift+E Shift+D: nothing: with Caps Lock on, Gmail would take it for the key without Shift',
        'd #: deletes (deleteRow)',
        'y: archives the ticked rows, or the email that is up',
        '[: archives, and the email below comes up',
        ']: archives, and the email above comes up',
        'Shift+I: marks as read',
        's: puts a star on, or takes it off',
        'x: nothing: no row is in sight for it',
        'l: opens the label picker (label)',
        'z: takes the last change back, if there is one',
        "Home End Space Tab ? / c g F5: Gmail's",
        '\\: folds the panel, or unfolds it (collapse)',
      ],
      // An email is up alone.
      reading: [
        'j: the next row, or the next email, on and on while held down',
        "Shift+J Shift+K Shift+Down Shift+Up o Enter Right Shift+Y i Shift+S Shift+X * Shift+L Shift+Z Home End p v b ! m t . + = - _ , r Shift+\\ Tab ? a / c g Backspace Delete F5: Gmail's",
        'k: the row above, or the email before, on and on while held down',
        'Down: scrolls the email down, on and on while held down',
        'Up: scrolls the email up, on and on while held down',
        'u Esc Left: closes the email, on and on while held down',
        'Shift+U: marks as unread',
        'e: archives (archiveRow)',
        'Shift+E Shift+D: nothing: with Caps Lock on, Gmail would take it for the key without Shift',
        'd #: deletes (deleteRow)',
        'y: archives the ticked rows, or the email that is up',
        '[: archives, and the email below comes up',
        ']: archives, and the email above comes up',
        'Shift+I: marks as read',
        's: puts a star on, or takes it off',
        'x: nothing: no row is in sight for it',
        'l: opens the label picker (label)',
        'z: takes the last change back, if there is one',
        '\\: folds the panel, or unfolds it (collapse)',
        'Space: a page down in the email, on and on while held down',
        'Shift+Space: a page up in the email, on and on while held down',
      ],
      // An email is up beside our list.
      'reading-split': [
        'j Down: the next row, or the next email, on and on while held down',
        "Shift+J Shift+K o Enter Right Shift+Y i Shift+S Shift+X Shift+L Shift+Z Home End p v b ! m t . + = - _ , r Shift+\\ Tab ? a / c g Backspace Delete F5: Gmail's",
        'k Up: the row above, or the email before, on and on while held down',
        'u Esc Left: closes the email, on and on while held down',
        'Shift+U: marks as unread',
        'e: archives (archiveRow)',
        'Shift+E Shift+D: nothing: with Caps Lock on, Gmail would take it for the key without Shift',
        'd #: deletes (deleteRow)',
        'y: archives the ticked rows, or the email that is up',
        '[: archives, and the email below comes up',
        ']: archives, and the email above comes up',
        'Shift+I: marks as read',
        's: puts a star on, or takes it off',
        'x: ticks the row, or unticks it',
        '*: and a letter after it: ticks all rows, none, or those of one kind',
        'l: opens the label picker (label)',
        'z: takes the last change back, if there is one',
        '\\: folds the panel, or unfolds it (collapse)',
        'Space: a page down in the email, on and on while held down',
        'Shift+Space: a page up in the email, on and on while held down',
      ],
      // A view of Gmail's own, our panel beside it.
      gmail: [
        "j k Shift+Down Shift+Up o Enter Shift+Right u Esc Shift+Left y [ ] i s x * l z Home End p v b ! m t . + = - _ , r Shift+\\ Space Tab ? a / c g Backspace Delete F5: Gmail's",
        "Down: the next row of Gmail's list, or, with none in it, the next bundle, on and on while held down",
        "Up: the row above in Gmail's list, or, with none in it, the bundle above, on and on while held down",
        "Right: opens the email under Gmail's cursor",
        'Left: hands the keys to the panel, on and on while held down',
        "e: archives the row under Gmail's cursor, and is Gmail's own where rows are ticked (archiveRow)",
        'Shift+E Shift+D: nothing: with Caps Lock on, Gmail would take it for the key without Shift',
        'd: deletes, and does nothing where that would be for good (deleteRow)',
        "#: deletes the row under Gmail's cursor, and is Gmail's own where rows are ticked; nothing in Trash and Spam (deleteRow)",
        '\\: folds the panel, or unfolds it (collapse)',
      ],
      // An email the user opened there.
      'gmail-email': [
        "j k Shift+Down Shift+Up o Enter Right Shift+U Shift+Esc Shift+Left e y [ ] i s x * l z Home End p v b ! m t . + = - _ , r Shift+\\ Space Tab ? a / c g Backspace Delete F5: Gmail's",
        "Down: the next email, with Gmail's list beside it, on and on while held down",
        "Up: the email before, with Gmail's list beside it, on and on while held down",
        "u Esc Left: closes the email: Gmail's list is back that it was opened in",
        'Shift+E Shift+D: nothing: with Caps Lock on, Gmail would take it for the key without Shift',
        'd: deletes, and does nothing where that would be for good (deleteRow)',
        "#: nothing in Trash and Spam, and Gmail's own elsewhere (deleteRow)",
        '\\: folds the panel, or unfolds it (collapse)',
      ],
      // The same view of Gmail's own, and the keys are with our panel.
      'gmail-panel': [
        "j Down: the next bundle, in the place of Gmail's view, on and on while held down",
        "Shift+J Shift+K o u y [ ] i * l z Shift+P v b ! m t . + = - _ , Shift+R Shift+\\ Space Tab a / c g Backspace Delete F5: Gmail's",
        "k Up: the bundle above, in the place of Gmail's view, on and on while held down",
        "Enter: the bundle that is lit, in the place of Gmail's view, and the keys go to its list",
        "Right Esc: hands the keys back to Gmail's view",
        'Left # s x: nothing: the keys are with the panel',
        'e: archives the whole bundle that is lit (archiveBundle)',
        'Shift+E Shift+D: nothing: with Caps Lock on, Gmail would take it for the key without Shift',
        'd: deletes the whole bundle that is lit (trashBundle)',
        "Home: the first of the panel, in the place of Gmail's view, on and on while held down",
        "End: the last of the panel, in the place of Gmail's view, on and on while held down",
        'p: pins the bundle that is lit, or unpins it (pin)',
        "r: reads the inbox afresh, in the place of Gmail's view (refresh)",
        '\\: folds the panel, or unfolds it (collapse)',
        '?: opens the sheet of keys',
      ],
      // Nothing is left in the inbox: Gmail's own empty list, our panel beside it.
      empty: [
        "j k Down Up o Enter Right u e d # y [ ] i s x * l Shift+Z Home End p b ! m t . + = - _ , r Shift+\\ Space Tab ? a / c g Backspace Delete F5: Gmail's",
        'Esc: in "View all" and "Sent" leads back to the bundle, with no row ticked',
        'Left: hands the keys to the panel, on and on while held down',
        'z: takes the last change back, if there is one',
        "v: moves the ticked rows, by Gmail's own menu, or shows every conversation with the label of the pinned bundle, or the bundle again (viewAll)",
        'Shift+V: shows the conversations of the pinned bundle the user has written in, or the bundle again (viewSent)',
        '\\: folds the panel, or unfolds it (collapse)',
      ],
      // The menu at the foot of the panel is open.
      menu: [
        'j k o Right u Left e d # y [ ] i s x * l z p v b ! m t . + = - _ , r \\ ? a / c g Backspace Delete: stops here',
        'Down: the next entry, after the last the first, on and on while held down',
        'Up: the entry above, before the first the last, on and on while held down',
        'Enter Space: does what the entry says',
        'Esc Tab: closes the menu',
        'Home: the first entry',
        'End: the last entry',
        "F5: Gmail's",
      ],
      // The sheet of keys is open.
      sheet: [
        'j k Down Up o Enter Right u Left e d # y [ ] i s x * l z p v b ! m t . + = - _ , r \\ Space a / c g Backspace Delete: stops here',
        'Esc ?: closes the sheet of keys',
        "Home End Tab F5: Gmail's",
      ],
    });
  });

  it("with the key for deleting turned off: d is Gmail's own again everywhere but in the panel (its new message in a tab of its own), # is with an email up only", () => {
    const said = (key: string, shift: boolean) => Object.fromEntries((['list', 'coming', 'changing', 'reading', 'reading-split', 'panel'] as const).map((mode) => [mode, doing(mode, key, shift, ['deleteRow'])]));
    expect(said('d', false)).toEqual({ list: "Gmail's", coming: "Gmail's", changing: "Gmail's", reading: "Gmail's", 'reading-split': "Gmail's", panel: 'deletes the whole bundle on screen (trashBundle)' });
    expect(said('#', true)).toEqual({ list: 'stops here', coming: 'stops here', changing: 'stops here', reading: "Gmail's", 'reading-split': "Gmail's", panel: 'stops here' });
    // Shift+D is nobody's all the same.
    expect(new Set(Object.values(said('d', true)).map((what) => what.split(':')[0]))).toEqual(new Set(['nothing', 'stops here']));
  });

  it('with the keys for whole bundles turned off e and d do nothing in the panel, Gmail does not get them, and the keys of the list are as they were', () => {
    const off = ['archiveBundle', 'trashBundle'];
    expect(['e', 'd'].map((key) => doing('panel', key, false, off))).toEqual(['stops here', 'stops here']);
    expect(['e', 'd'].map((key) => doing('list', key, false, off))).toEqual(['archives (archiveRow)', 'deletes (deleteRow)']);
    // One of the two alone.
    expect(['e', 'd'].map((key) => doing('panel', key, false, ['trashBundle']))).toEqual(['archives the whole bundle on screen (archiveBundle)', 'stops here']);
  });

  it('turns keys off by the options of the options page, and an option that is not known turns nothing off', () => {
    const known = OURS.flatMap((k) => k.off ?? []);
    expect(KEYS.flatMap((e) => (e.off && !known.includes(e.off) ? [`${e.keys.join(' ')}: ${e.off}`] : []))).toEqual([]);
    for (const e of KEYS)
      for (const key of e.keys)
        for (const mode of e.in) {
          const shift = e.shift === 'with';
          // (v on ticked rows: what is left of it where it is turned off.)
          const left = key === 'v' && mode === 'list' && !shift ? KEYS.find((x) => x.keys.includes('v') && !x.off) : undefined;
          if (e !== left) expect(entryOf(mode, key, shift, ['nonsense'])).toBe(e);
          if (e.off) expect(entryOf(mode, key, shift, [e.off])).toBe(left);
        }
    expect(KEYS.some((e) => e.off)).toBe(true);
  });
});

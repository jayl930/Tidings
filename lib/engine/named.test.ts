import { describe, expect, it } from 'vitest';
import type { Op } from '../core/types';
import { namedIn } from './named';

const on = (label: string): Op => ({ type: 'label', label, on: true });

describe('which of these labels the notice names', () => {
  it.each([
    ['Conversation added to "Work".', ['News', 'Work'], 1],
    ['Conversation removed from Work.', ['Work', 'News'], 0],
    ["대화를 '업무'에 추가했습니다.", ['업무', '뉴스'], 0],
    // Both, for one is a word of the other, or of the notice itself.
    ['Conversation added to "Work 2".', ['Work', 'Work 2'], -1],
    ['Conversation added to "Work".', ['added', 'Work'], -1],
    // A part of a word is no name.
    ['Conversation added to "Workshop".', ['Work', 'News'], -1],
    ['Conversation archived.', ['Work', 'News'], -1],
    // The last part of a path may be all that is written of it.
    ['Conversation added to "Club/News".', ['Club/News', 'Work'], 0],
    ['Conversation added to "News".', ['Club/News', 'Work'], -1],
    ['Conversation added to "News".', ['Club/News', 'News'], -1],
    // Cut short, it is not the one whose name is a word of the notice.
    ['Conversation added to "A very long na…".', ['Conversation', 'A very long name'], -1],
    ['Conversation added to "Later...".', ['Work', 'Later...'], 1],
    // Another kind of space, or two.
    ['Conversation added to "To\u00a0do".', ['To  do', 'Work'], 0],
    // The same one on and off again.
    ['Conversation added to "Work".', ['Work', 'Work'], -1],
  ])('%s of %j: %i', (words, labels, at) => {
    expect(namedIn(words, labels.map(on))).toBe(at);
  });

  it('none where one of them is no label: "read" is in the notice for another change too', () => {
    expect(namedIn('Conversation marked as read.', [on('read'), { type: 'read', on: true }])).toBe(-1);
  });
});

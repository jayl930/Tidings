/**
 * What of Gmail's address goes along when Gmail is sent somewhere. The
 * rest of browser.ts needs a real browser: e2e/engine-env.mjs tries it in
 * Chromium.
 */
import { describe, expect, it } from 'vitest';
import { carried } from './browser';

describe('the part of the address that goes along', () => {
  it('is the drafts Gmail has open', () => {
    expect(carried('inbox?compose=new')).toBe('?compose=new');
    expect(carried('inbox/FMfcgzGwJRvf?compose=CllgCJfm%2CDmwnWrRl')).toBe('?compose=CllgCJfm%2CDmwnWrRl');
  });

  it('is nothing when no draft is open', () => {
    expect(carried('inbox')).toBe('');
    expect(carried('inbox/p2')).toBe('');
    expect(carried('')).toBe('');
    expect(carried('inbox?')).toBe('');
  });

  it('is not an attachment on show, which belongs to the email it is in', () => {
    expect(carried('inbox/FMfcgzGwJRvf?projector=1&messagePartId=0.1')).toBe('');
    expect(carried('inbox/FMfcgzGwJRvf?projector=1&messagePartId=0.1&compose=new')).toBe('?compose=new');
    expect(carried('inbox?compose=new&projector=1')).toBe('?compose=new');
  });

  it('is not something that only looks like it', () => {
    expect(carried('search/compose=new')).toBe('');
    expect(carried('inbox?precompose=1')).toBe('');
  });
});

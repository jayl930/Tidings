/**
 * For random use (randomRun.ts): an Undo of Gmail's that the user pressed, and
 * that may have been for one of several changes. The engine cannot say for
 * which ('perhaps' in core/port.ts). Here it can be told: what a change had
 * made of its mail stood before the user did anything with Gmail itself, and
 * does not after it.
 *
 * That is the user's own word, and says nothing against the command.
 * - A command that goes in parts is called done with its last part, and the
 *   Undo was for an earlier one (seed 2402: z for three emails in Trash, and
 *   Gmail's Undo pressed once the first of them was back).
 * - Mail that nobody had seen was brought back and made unread again in one
 *   step. The one notice was for the second of the two, and its Undo has that
 *   mail read (seed "314,clicks,home").
 */
import type { ThreadId } from '../core/types';
import type { Truth } from './truth';

type Made = { cmd: number; id: ThreadId };

export class Undone {
  private stood: Made[] = [];

  /** `stands`: Gmail has this mail as this command asked. */
  constructor(
    private did: Truth['did'],
    private stands: (made: Made) => boolean,
  ) {}

  /** The user is about to do something with Gmail itself. */
  before(): void {
    this.stood = this.did.flatMap(({ cmd, ids }) => ids.map((id) => ({ cmd, id }))).filter(this.stands);
  }

  /** It was an Undo that is for one of these commands: what it took back. */
  of(cmds: readonly number[]): Made[] {
    return this.stood.filter((m) => cmds.includes(m.cmd) && !this.stands(m));
  }
}

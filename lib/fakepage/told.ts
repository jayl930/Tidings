/** What the user of a world is told could not be done: the words of each notice of ours as it comes up, and the change it is about. */
import type { Core } from '../core/core';
import type { Command } from '../core/types';
import type { GmailPort } from '../engine/gmailPort';

export interface Told {
  command: Command;
  words: string;
}

/** From now on, oldest first. */
export function toldIn(core: Core, engine: GmailPort): Told[] {
  const told: Told[] = [];
  const due: Command[] = [];
  const failures = core.failures.bind(core);
  const showNotice = engine.showNotice.bind(engine);
  core.failures = () => {
    const given = failures();
    due.push(...given);
    return given;
  };
  engine.showNotice = (words) => {
    const command = due.shift();
    // (Without one it is about something the user asked Gmail itself for.)
    if (command) told.push({ command, words });
    showNotice(words);
  };
  return told;
}

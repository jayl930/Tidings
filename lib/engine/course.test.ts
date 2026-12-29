/** Where Gmail is, where it is to be, and by whose word (course.ts). */
import { expect, it } from 'vitest';
import { Course } from './course';
import type { Wheel } from './env';

/** Gmail's address, and the record of it. */
function gmail() {
  let at = 'inbox';
  const clock = { now: 0 };
  const wheel = { hash: () => at, go: (to: string) => void (at = to), now: () => clock.now, takeBack: () => false, steps: { at: () => null } } as unknown as Wheel;
  return { course: new Course(wheel, () => {}), clock, goes: (to: string) => void (at = to) };
}

it('an email the user goes to is not one we opened, from the moment Gmail is sent there: also before anybody has looked', () => {
  const { course, goes } = gmail();
  course.door.go('us', 'all/FMfcgz');
  expect(course.ours).toBe(true);
  goes('all/FMother');
  expect(course.ours).toBe(false);
});

it('a view the user has us take Gmail to is never written down as where the engine sent it', () => {
  const { course } = gmail();
  course.door.go('user', 'starred');
  expect([course.now, course.to, course.ours, course.since]).toEqual(['starred', 'inbox', false, -Infinity]);
});

it('sent back to where it is to be, Gmail was sent there just now', () => {
  const { course, clock, goes } = gmail();
  course.door.go('us', 'all/FMfcgz');
  goes('inbox');
  clock.now = 900;
  course.again();
  expect([course.now, course.ours, course.since]).toEqual(['all/FMfcgz', true, 900]);
});

import { expect, test } from 'vitest';
import { listOf, waitingForCoach } from './people';

test('names are joined the way a sentence reads them', () => {
  expect(listOf([])).toBe('');
  expect(listOf(['Ava'])).toBe('Ava');
  expect(listOf(['Ava', 'Ben'])).toBe('Ava and Ben');
  expect(listOf(['Ava', 'Ben', 'Cal'])).toBe('Ava, Ben and Cal');
});

test('only a family member with a pick the coach has not confirmed is waiting', () => {
  const family = { role: 'family', children: [1], confirmed: false };
  expect(waitingForCoach(family)).toBe(true);
  expect(waitingForCoach({ ...family, confirmed: true })).toBe(false);
  expect(waitingForCoach({ ...family, children: [] })).toBe(false);
  expect(waitingForCoach({ ...family, role: 'coach' })).toBe(false);
  // A copy saved before the field was sent doesn't say, and isn't taken for a no.
  expect(waitingForCoach({ role: 'family', children: [1] })).toBe(false);
});

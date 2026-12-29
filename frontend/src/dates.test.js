import { expect, test } from 'vitest';
import { arriveBy, clock, hours, longDay, shortDay, upcoming } from './dates';

test('a date is read as a local day, not shifted by the time zone', () => {
  expect(longDay('2030-03-02')).toBe('Saturday, March 2');
  expect(shortDay('2030-01-01')).toBe('Tue, Jan 1');
});

test('clock shows 12-hour time', () => {
  expect(clock('00:00')).toBe('12:00 AM');
  expect(clock('09:05')).toBe('9:05 AM');
  expect(clock('12:00')).toBe('12:00 PM');
  expect(clock('13:30')).toBe('1:30 PM');
});

test('clock adds and takes away minutes, across midnight too', () => {
  expect(clock('09:00', 45)).toBe('9:45 AM');
  expect(clock('00:10', -20)).toBe('11:50 PM');
  expect(clock('23:50', 20)).toBe('12:10 AM');
});

test('hours and arriveBy describe an event', () => {
  const event = { start: '09:00', end: '10:15', arrive_minutes: 15 };
  expect(hours(event)).toBe('9:00 AM to 10:15 AM');
  expect(arriveBy(event)).toBe('8:45 AM');
});

test('upcoming finds the next event that is not over, or the last one', () => {
  const events = [{ date: '2030-03-01' }, { date: '2030-03-08' }, { date: '2030-03-15' }];
  expect(upcoming(events, '2030-02-01')).toBe(0);
  expect(upcoming(events, '2030-03-08')).toBe(1);
  expect(upcoming(events, '2030-03-09')).toBe(2);
  expect(upcoming(events, '2030-04-01')).toBe(2);
  expect(upcoming([], '2030-04-01')).toBe(-1);
});

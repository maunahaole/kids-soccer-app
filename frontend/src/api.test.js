// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { api, explain, onRefused, post, saved } from './api';

const answer = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), { status });

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

test('explain turns the server’s answers into plain sentences', () => {
  expect(explain(429, null)).toMatch(/Too many tries/);
  expect(explain(429, { detail: 'Request was throttled. Expected available in 41 seconds.' }, '/api/players/')).toMatch(/Too many tries/);
  expect(explain(429, { detail: 'Your team has used its 20 cards for today.' }, '/api/teams/1/draft/')).toBe('Your team has used its 20 cards for today.');
  expect(explain(500, null)).toMatch(/server had a problem/);
  expect(explain(400, { first_name: ['This name is taken.'] })).toBe('This name is taken.');
  expect(explain(400, { errors: [{ message: 'Wrong password.' }] })).toBe('Wrong password.');
  expect(explain(403, { detail: 'You can only answer for your own children.' }, '/api/teams/1/attendance/')).toBe('You can only answer for your own children.');
});

test('explain never shows the framework’s own words for "signed out"', () => {
  expect(explain(403, { detail: 'Authentication credentials were not provided.' }, '/api/teams/1/attendance/')).toBe('Please sign in again.');
  expect(explain(403, { detail: 'CSRF Failed: CSRF token missing.' }, '/api/me/')).toBe('Please sign in again.');
  expect(explain(401, { detail: 'Whatever.' }, '/api/me/')).toBe('Please sign in again.');
  expect(explain(403, { detail: 'You do not have permission to perform this action.' }, '/api/players/')).toBe('You’re not allowed to do that.');
  // Sign-in itself answers 401 with its own messages, which must be kept.
  expect(explain(401, { errors: [{ message: 'Wrong password.' }] }, '/_allauth/browser/v1/auth/login')).toBe('Wrong password.');
});

test('a refused request tells the listener, so the session is checked again', async () => {
  const heard = vi.fn();
  const stop = onRefused(heard);
  vi.stubGlobal('fetch', vi.fn(async () => answer(403, { detail: 'Authentication credentials were not provided.' })));
  await expect(post('/api/teams/1/attendance/')).rejects.toMatchObject({ status: 403, message: 'Please sign in again.' });
  expect(heard).toHaveBeenCalledTimes(1);

  vi.stubGlobal('fetch', vi.fn(async () => answer(401, { errors: [{ message: 'Wrong password.' }] })));
  await expect(api('POST', '/_allauth/browser/v1/auth/login', {})).rejects.toMatchObject({ status: 401 });
  vi.stubGlobal('fetch', vi.fn(async () => answer(404, { detail: 'Not found.' })));
  await expect(api('GET', '/api/teams/9/page/')).rejects.toMatchObject({ status: 404 });
  expect(heard).toHaveBeenCalledTimes(1);

  stop();
  vi.stubGlobal('fetch', vi.fn(async () => answer(401, {})));
  await expect(api('GET', '/api/teams/9/page/')).rejects.toMatchObject({ status: 401 });
  expect(heard).toHaveBeenCalledTimes(1);
});

test('a rule that says no is not a sign-out, so the session isn’t checked again', async () => {
  const heard = vi.fn();
  const stop = onRefused(heard);
  vi.stubGlobal('fetch', vi.fn(async () => answer(403, { detail: 'That’s another family’s date.' })));
  await expect(post('/api/events/1/snack/')).rejects.toMatchObject({ status: 403, message: 'That’s another family’s date.' });
  vi.stubGlobal('fetch', vi.fn(async () => answer(403, { detail: 'You do not have permission to perform this action.' })));
  await expect(api('GET', '/api/teams/9/page/')).rejects.toMatchObject({ status: 403 });
  expect(heard).not.toHaveBeenCalled();

  vi.stubGlobal('fetch', vi.fn(async () => answer(403, { detail: 'CSRF Failed: CSRF token missing.' })));
  await expect(post('/api/events/1/snack/')).rejects.toMatchObject({ status: 403, message: 'Please sign in again.' });
  vi.stubGlobal('fetch', vi.fn(async () => answer(401, {})));
  await expect(api('GET', '/api/me/')).rejects.toMatchObject({ status: 401 });
  expect(heard).toHaveBeenCalledTimes(2);
  stop();
});

test('a signal is passed to fetch, and stopping throws the AbortError itself', async () => {
  const stopper = new AbortController();
  const fetched = vi.fn(async () => {
    throw new DOMException('Stopped', 'AbortError');
  });
  vi.stubGlobal('fetch', fetched);
  await expect(post('/api/x/', { a: 1 }, { signal: stopper.signal })).rejects.toMatchObject({ name: 'AbortError' });
  expect(fetched.mock.calls[0][1].signal).toBe(stopper.signal);
});

test('no connection is its own plain error', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  await expect(api('GET', '/api/start/')).rejects.toMatchObject({ status: 0, message: expect.stringMatching(/No connection/) });
});

test('saved copies are thrown away when the account changes', () => {
  saved.keepFor('coach@example.com');
  saved.set('/api/teams/1/page/', { team: 'Sea Turtles' });
  saved.keepFor('coach@example.com');
  expect(saved.get('/api/teams/1/page/')).toEqual({ team: 'Sea Turtles' });

  saved.keepFor('parent@example.com');
  expect(saved.get('/api/teams/1/page/')).toBeNull();

  saved.set('/api/teams/1/page/', { team: 'Sea Turtles' });
  saved.keepFor('');
  expect(saved.get('/api/teams/1/page/')).toBeNull();
});

test('copies saved before anyone was known to own them are thrown away at the first sign-in', () => {
  saved.set('/api/teams/1/page/', { team: 'Sea Turtles' });
  saved.keepFor('parent@example.com');
  expect(saved.get('/api/teams/1/page/')).toBeNull();
});

test('other things kept on the device are left alone', () => {
  localStorage.setItem('install', 'no');
  saved.keepFor('coach@example.com');
  saved.clear();
  expect(localStorage.getItem('install')).toBe('no');
});

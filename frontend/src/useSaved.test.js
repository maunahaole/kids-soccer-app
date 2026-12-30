// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { saved } from './api';
import { isGone, useSaved } from './useSaved';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/** A fetch whose answers the test hands out by hand, in any order. */
function slowFetch() {
  const calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((path) => new Promise((resolve) => calls.push({ path, answer: (status, body) => resolve(new Response(JSON.stringify(body), { status })) }))),
  );
  return calls;
}

let root;
let now;
function Reader({ path, onFresh }) {
  now = useSaved(path, onFresh);
  return null;
}
const show = (path, onFresh) => act(() => root.render(createElement(Reader, { path, onFresh })));

beforeEach(() => {
  localStorage.clear();
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

test('isGone is true for signed out, not allowed and not found only', () => {
  expect([401, 403, 404].every((status) => isGone({ status }))).toBe(true);
  expect([0, 400, 429, 500].some((status) => isGone({ status }))).toBe(false);
});

test('shows the saved copy first, then the fresh one', async () => {
  saved.set('/api/a/', { n: 1 });
  const calls = slowFetch();
  await show('/api/a/');
  expect(now).toMatchObject({ data: { n: 1 }, stale: true });
  await act(() => calls[0].answer(200, { n: 2 }));
  expect(now).toMatchObject({ data: { n: 2 }, stale: false, error: null });
  expect(saved.get('/api/a/')).toEqual({ n: 2 });
});

test('an older read that arrives late can’t replace a newer one', async () => {
  const calls = slowFetch();
  await show('/api/a/');
  act(() => void now.reload());
  await act(() => calls[1].answer(200, { n: 'new' }));
  await act(() => calls[0].answer(200, { n: 'old' }));
  expect(now.data).toEqual({ n: 'new' });
  expect(saved.get('/api/a/')).toEqual({ n: 'new' });
});

test('a read that began before a change can’t undo the change', async () => {
  const calls = slowFetch();
  await show('/api/a/');
  act(() => now.set({ n: 'changed' }));
  await act(() => calls[0].answer(200, { n: 'before the change' }));
  expect(now.data).toEqual({ n: 'changed' });
  expect(saved.get('/api/a/')).toEqual({ n: 'changed' });
});

test('an answer for the last path is never shown or saved under the new one', async () => {
  saved.set('/api/a/', { team: 'a' });
  const calls = slowFetch();
  await show('/api/a/');
  await show('/api/b/');
  expect(now.data).toBeNull();
  await act(() => calls[0].answer(200, { team: 'a, late' }));
  expect(now.data).toBeNull();
  expect(saved.get('/api/b/')).toBeNull();
  await act(() => calls[1].answer(200, { team: 'b' }));
  expect(now.data).toEqual({ team: 'b' });
});

test.each([401, 403, 404])('a %i throws the saved copy away', async (status) => {
  saved.set('/api/a/', { n: 1 });
  const calls = slowFetch();
  await show('/api/a/');
  await act(() => calls[0].answer(status, { detail: 'No.' }));
  expect(now.data).toBeNull();
  expect(now.error.status).toBe(status);
  expect(saved.get('/api/a/')).toBeNull();
});

test('a server problem or no connection keeps the saved copy', async () => {
  saved.set('/api/a/', { n: 1 });
  const calls = slowFetch();
  await show('/api/a/');
  await act(() => calls[0].answer(500, null));
  expect(now).toMatchObject({ data: { n: 1 }, stale: true });
  expect(now.error.status).toBe(500);
  expect(saved.get('/api/a/')).toEqual({ n: 1 });
});

test('onFresh runs before the fresh answer is saved, and not for a late one', async () => {
  const calls = slowFetch();
  const seen = [];
  const onFresh = (data) => seen.push([data, saved.get('/api/a/')]);
  await show('/api/a/', onFresh);
  act(() => void now.reload());
  await act(() => calls[0].answer(200, { n: 'late' }));
  await act(() => calls[1].answer(200, { n: 'fresh' }));
  expect(seen).toEqual([[{ n: 'fresh' }, null]]);
});

/** Two screens reading the same path at once. */
let other;
function Two({ path, options }) {
  now = useSaved(path, undefined, options);
  other = useSaved(path, undefined, options);
  return null;
}
const showTwo = (path, options) => act(() => root.render(createElement(Two, { path, options })));
const comeBack = () => act(() => document.dispatchEvent(new Event('visibilitychange')));

test('screens reading the same path at once share one request, and so does coming back to the app', async () => {
  const calls = slowFetch();
  await showTwo('/api/a/');
  expect(calls).toHaveLength(1);
  await act(() => calls[0].answer(200, { n: 1 }));
  expect([now.data, other.data]).toEqual([{ n: 1 }, { n: 1 }]);

  await comeBack();
  expect(calls).toHaveLength(2);
  await act(() => calls[1].answer(200, { n: 2 }));
  expect([now.data, other.data]).toEqual([{ n: 2 }, { n: 2 }]);
});

test('a reload asked for after a change never joins a read that began before it', async () => {
  const calls = slowFetch();
  await showTwo('/api/a/');
  act(() => void now.reload());
  expect(calls).toHaveLength(2);
  await act(() => calls[1].answer(200, { n: 'after the change' }));
  await act(() => calls[0].answer(200, { n: 'before the change' }));
  expect(now.data).toEqual({ n: 'after the change' });
});

test('onReturn: false reads only when the screen opens', async () => {
  const calls = slowFetch();
  await showTwo('/api/a/', { onReturn: false });
  await act(() => calls[0].answer(200, { n: 1 }));
  await comeBack();
  expect(calls).toHaveLength(1);
});

test('the listener for coming back goes away with the last screen that reads the path', async () => {
  const calls = slowFetch();
  await showTwo('/api/a/');
  await act(() => calls[0].answer(200, { n: 1 }));
  act(() => root.unmount());
  root = createRoot(document.createElement('div'));
  await comeBack();
  expect(calls).toHaveLength(1);
});

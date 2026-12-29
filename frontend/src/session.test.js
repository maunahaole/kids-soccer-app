import { expect, test } from 'vitest';
import { safeNext } from './session';

test('a page of this app is kept', () => {
  for (const next of ['/', '/team/3/practices', '/join/abc123', '/team/3?tab=1#top']) expect(safeNext(next)).toBe(next);
});

test('anything that could leave the app becomes the home page', () => {
  const bad = [
    null,
    undefined,
    '',
    42,
    'team/3',
    'https://example.com',
    '//example.com',
    '/\\example.com',
    '\\\\example.com',
    '/\t/example.com',
    '/\n/example.com',
    '/team\r\n/3',
    '/\u0000',
    '/a\u007f',
    ' /team/3',
    'javascript:alert(1)',
  ];
  for (const next of bad) expect(safeNext(next), JSON.stringify(next)).toBe('/');
});

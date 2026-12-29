// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import App from './App';
import { saved } from './api';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const start = (me, more = {}) => ({ me, providers: [], email_works: false, signup_open: true, demo: false, ...more });
const coach = { name: 'Sam', email: 'coach@example.com', teams: [] };

let root;
let where;
function Where() {
  const { pathname, search } = useLocation();
  where = pathname + search;
  return null;
}
/** Open the app at an address, with the server answering /api/start/ as given. */
async function open(address, answers, others = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path) => {
      // The last answer about who is signed in is given again for as long as the test asks.
      const body = path === '/api/start/' ? (answers.length > 1 ? answers.shift() : answers[0]) : (others[path] ?? null);
      return new Response(JSON.stringify(body), { status: body ? 200 : 401 });
    }),
  );
  await act(async () => root.render(createElement(MemoryRouter, { initialEntries: [address] }, createElement(App), createElement(Where))));
}
const robots = () => document.querySelector('meta[name=robots]')?.content;
const button = (label) => [...document.querySelectorAll('button')].find((b) => b.textContent === label);
const text = () => document.body.textContent;

beforeEach(() => {
  localStorage.clear();
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

test('a signed-out visitor is sent to sign in, and the page they asked for is remembered', async () => {
  await open('/team/3/practices', [start(null)]);
  expect(where).toBe('/sign-in?next=%2Fteam%2F3%2Fpractices');
  expect(robots()).toBe('noindex');
});

test('the plain sign-in page may be listed by search engines, and names its tab', async () => {
  await open('/sign-in', [start(null)]);
  expect(robots()).toBeUndefined();
  expect(document.title).toBe('Team App');
});

test('a signed-in page is not listed, and names its tab', async () => {
  await open('/account', [start(coach)]);
  expect(where).toBe('/account');
  expect(robots()).toBe('noindex');
  expect(document.title).toBe('Your account · Team App');
});

test('copies saved for one account are gone once the server says someone else is signed in', async () => {
  saved.keepFor('parent@example.com');
  saved.set('/api/start/', start({ ...coach, email: 'parent@example.com' }));
  saved.set('/api/teams/1/page/', { team: { name: 'Sea Turtles' } });
  await open('/account', [start(coach)]);
  expect(saved.get('/api/teams/1/page/')).toBeNull();
  expect(saved.get('/api/start/').me.email).toBe('coach@example.com');
});

test('copies are gone once the server says nobody is signed in', async () => {
  saved.keepFor('coach@example.com');
  saved.set('/api/start/', start(coach));
  saved.set('/api/teams/1/page/', { team: { name: 'Sea Turtles' } });
  await open('/account', [start(null)]);
  expect(saved.get('/api/teams/1/page/')).toBeNull();
  expect(where).toBe('/sign-in?next=%2Faccount');
});

test('with sign-up closed and the demo on, sign-in offers the demo and no new accounts', async () => {
  await open('/sign-in', [start(null, { signup_open: false, demo: true })]);
  expect(button('Try the demo')).toBeTruthy();
  expect(button('Make an account')).toBeUndefined();
  expect(text()).toContain('New accounts are closed on this site.');
});

test('when only Google can make an account, sign-in says so and does not call the site closed', async () => {
  await open('/sign-in?next=%2Fjoin%2Fabc', [start(null, { signup_open: false, provider_signup_open: true, providers: ['google'] })]);
  expect(button('Continue with Google')).toBeTruthy();
  expect(button('Make an account')).toBeUndefined();
  expect(text()).not.toContain('New accounts are closed');
  expect(text()).toContain('New here? Use Continue with Google to make an account.');
  expect(text()).toContain('Sign in or make an account to join.');
});

test('with sign-up closed for everyone, a Google button only signs in', async () => {
  await open('/sign-in?next=%2Fjoin%2Fabc', [start(null, { signup_open: false, provider_signup_open: false, providers: ['google'] })]);
  expect(text()).toContain('New accounts are closed on this site.');
  expect(text()).toContain('Sign in to join.');
});

test('with sign-up open and the demo off, sign-in offers an account and no demo', async () => {
  await open('/sign-in', [start(null)]);
  expect(button('Try the demo')).toBeUndefined();
  expect(button('Make an account')).toBeTruthy();
  expect(text()).not.toContain('New accounts are closed');
});

test('one tap on the demo lands inside the sample team, with a note that it is a demo', async () => {
  const visitor = { name: 'Coach', email: 'demo-1@demo.invalid', demo: true, teams: [{ id: 7, name: 'Sea Turtles', role: 'coach' }] };
  await open('/sign-in', [start(null, { demo: true }), start(visitor, { demo: true })], { '/api/demo/': { me: visitor, team: 7 } });
  vi.stubGlobal('matchMedia', () => ({ matches: false })); // jsdom has none, and the team page asks
  await act(async () => button('Try the demo').click());
  await act(() => vi.dynamicImportSettled());
  expect(fetch).toHaveBeenCalledWith('/api/demo/', expect.objectContaining({ method: 'POST' }));
  expect(where).toBe('/team/7');
  expect(text()).toContain('This is a demo.');
  expect(text()).toContain('Don’t enter real children’s details.');
});

test('an ordinary account sees no demo note', async () => {
  await open('/account', [start(coach)]);
  expect(text()).not.toContain('This is a demo.');
});

test('anyone can read the privacy page, and it names no contact unless one was set when the site was built', async () => {
  await open('/privacy', [start(null)]);
  expect(where).toBe('/privacy');
  expect(robots()).toBeUndefined();
  expect(document.title).toBe('Privacy · Team App');
  expect(text()).toContain('What is stored');
  expect(text()).toContain('How to delete it');
  expect(text()).not.toContain('Questions');
});

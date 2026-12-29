// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, test } from 'vitest';
import Sure from './Sure';
import { useAction } from './useAction';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
let finish;
/** A delete that the test finishes by hand, so it can look at the screen while the work runs. */
function Row() {
  const { busy, error, run } = useAction();
  const work = () => run(() => new Promise((_, fail) => (finish = () => fail(new Error('It didn’t work.')))));
  return createElement('div', null, createElement(Sure, { label: 'Delete', warning: 'Delete it for good?', busy, onYes: work }), error);
}
const button = (label) => [...document.querySelectorAll('button')].find((b) => b.textContent === label);
const press = (label) => act(async () => button(label).click());

beforeEach(async () => {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => root.render(createElement(Row)));
});
afterEach(() => act(() => root.unmount()));

test('the keyboard follows the question, and comes back after Cancel', async () => {
  expect(document.activeElement).toBe(document.body); // nothing is taken before anyone asks
  await press('Delete');
  expect(document.activeElement.className).toBe('btn danger');
  await press('Cancel');
  expect(document.activeElement).toBe(button('Delete'));
});

test('after a yes, the keyboard comes back once the button can take it again', async () => {
  await press('Delete');
  await press('Delete'); // the red one
  expect(button('Delete').disabled).toBe(true);
  await act(async () => finish());
  expect(document.body.textContent).toContain('It didn’t work.');
  expect(button('Delete').disabled).toBe(false);
  expect(document.activeElement).toBe(button('Delete'));
});

import { useCallback, useEffect, useRef, useState } from 'react';
import { api, saved } from './api';

/** Signed out, or no longer on the team: the saved copy must not be shown any more. */
export const isGone = (error) => [401, 403, 404].includes(error?.status);

const first = (path) => ({ path, data: saved.get(path), stale: true, error: null });

// Reads on their way, by path, so that screens reading the same path at the same time send one request.
const going = new Map();
function shared(path) {
  if (!going.has(path)) going.set(path, api('GET', path).finally(() => going.delete(path)));
  return going.get(path);
}

// The screens showing each path. One listener per path wakes them all on coming back to the app, and they share one read.
const watching = new Map();
function watch(path, wake) {
  if (!watching.has(path)) {
    const hooks = new Set();
    const again = () => document.visibilityState === 'visible' && hooks.forEach((h) => h());
    document.addEventListener('visibilitychange', again);
    watching.set(path, { hooks, again });
  }
  const { hooks, again } = watching.get(path);
  hooks.add(wake);
  return () => {
    hooks.delete(wake);
    if (hooks.size) return;
    document.removeEventListener('visibilitychange', again);
    watching.delete(path);
  };
}

/**
 * Read a path: the saved copy right away, then the fresh one. `stale` is true until the fresh one arrives.
 * `onFresh(data)` runs before a fresh answer is saved.
 * `onReturn: false` reads it only when the screen opens, not again on each return to the app: for what changes only on a deploy.
 */
export function useSaved(path, onFresh, { onReturn = true } = {}) {
  const [state, setState] = useState(() => first(path));
  // Counts every read and every change. An answer is only used if nothing newer started while it was on its way,
  // so a slow read can't undo a change that was saved after it began.
  const turn = useRef(0);
  const fresh = useRef(onFresh);
  useEffect(() => {
    fresh.current = onFresh;
  });

  const set = useCallback(
    (data) => {
      turn.current += 1;
      saved.set(path, data);
      setState({ path, data, stale: false, error: null });
    },
    [path],
  );

  // Opening and coming back join a read already on its way. A reload asked for after a change always asks again,
  // because a read that began before the change could miss it.
  const load = useCallback(async (join) => {
    const mine = ++turn.current;
    try {
      const data = await (join ? shared(path) : api('GET', path));
      if (mine !== turn.current) return;
      fresh.current?.(data);
      set(data);
    } catch (error) {
      if (mine !== turn.current) return;
      if (isGone(error)) saved.remove(path);
      setState((old) => ({ path, data: isGone(error) || old.path !== path ? null : old.data, stale: true, error }));
    }
  }, [path, set]);
  // Called from buttons too, so whatever it is handed is ignored.
  const reload = useCallback(() => load(false), [load]);

  useEffect(() => {
    setState(first(path));
    load(true);
    const stop = onReturn ? watch(path, () => load(true)) : () => {};
    return () => {
      stop();
      // Leaving this path: whatever is still on its way is for a page that is no longer shown.
      turn.current += 1;
    };
  }, [path, load, onReturn]);

  // The path just changed and the effect hasn't caught up: never hand back another path's data.
  return { ...(state.path === path ? state : first(path)), set, reload };
}

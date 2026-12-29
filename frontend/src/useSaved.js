import { useCallback, useEffect, useRef, useState } from 'react';
import { api, saved } from './api';

/** Signed out, or no longer on the team: the saved copy must not be shown any more. */
export const isGone = (error) => [401, 403, 404].includes(error?.status);

const first = (path) => ({ path, data: saved.get(path), stale: true, error: null });

/**
 * Read a path: the saved copy right away, then the fresh one. `stale` is true until the fresh one arrives.
 * `onFresh(data)` runs before a fresh answer is saved.
 */
export function useSaved(path, onFresh) {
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

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const data = await api('GET', path);
      if (mine !== turn.current) return;
      fresh.current?.(data);
      set(data);
    } catch (error) {
      if (mine !== turn.current) return;
      if (isGone(error)) saved.remove(path);
      setState((old) => ({ path, data: isGone(error) || old.path !== path ? null : old.data, stale: true, error }));
    }
  }, [path, set]);

  useEffect(() => {
    setState(first(path));
    reload();
    const again = () => document.visibilityState === 'visible' && reload();
    document.addEventListener('visibilitychange', again);
    return () => {
      document.removeEventListener('visibilitychange', again);
      // Leaving this path: whatever is still on its way is for a page that is no longer shown.
      turn.current += 1;
    };
  }, [path, reload]);

  // The path just changed and the effect hasn't caught up: never hand back another path's data.
  return { ...(state.path === path ? state : first(path)), set, reload };
}

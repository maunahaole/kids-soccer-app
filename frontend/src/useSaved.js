import { useCallback, useEffect, useState } from 'react';
import { api, saved } from './api';

/** Read a path: the saved copy right away, then the fresh one. `stale` is true until the fresh one arrives. */
export function useSaved(path) {
  const [state, setState] = useState(() => ({ path, data: saved.get(path), stale: true, error: null }));

  const set = useCallback(
    (data) => {
      saved.set(path, data);
      setState({ path, data, stale: false, error: null });
    },
    [path],
  );

  const reload = useCallback(async () => {
    try {
      set(await api('GET', path));
    } catch (error) {
      // Signed out, or no longer on the team: don't keep showing the saved copy.
      const gone = [401, 403, 404].includes(error.status);
      if (gone) saved.remove(path);
      setState((old) => ({ path, data: gone || old.path !== path ? null : old.data, stale: true, error }));
    }
  }, [path, set]);

  useEffect(() => {
    setState({ path, data: saved.get(path), stale: true, error: null });
    reload();
    const again = () => document.visibilityState === 'visible' && reload();
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, [path, reload]);

  return { ...state, set, reload };
}

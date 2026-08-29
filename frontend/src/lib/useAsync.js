import { useCallback, useEffect, useState } from 'react';

/**
 * Minimal data-fetching hook with loading / error / retry, so every page shares
 * the same three states without pulling in a data library.
 */
export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ loading: true, error: null, data: null });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);

  const load = useCallback(() => {
    let active = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    run()
      .then((data) => active && setState({ loading: false, error: null, data }))
      .catch((error) => {
        if (error?.name === 'AbortError') return;
        active && setState({ loading: false, error, data: null });
      });
    return () => {
      active = false;
    };
  }, [run]);

  useEffect(load, [load]);

  return { ...state, reload: load };
}

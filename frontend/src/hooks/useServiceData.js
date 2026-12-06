/**
 * useServiceData: load data from festService and keep it fresh.
 *
 * React concept: a "custom hook" is just a function starting with `use` that
 * bundles state + effects so several pages can reuse the same logic.
 *
 * It calls `loader()` once, then again every time the service announces a
 * change (someone registers or cancels, or the periodic refresh). That is what
 * makes the catalogue and My Registrations update automatically.
 *
 * Behaviour worth knowing:
 *  - Results are remembered per `dependencies`, so moving from event A to
 *    event B never shows A's data while B loads.
 *  - If a background refresh fails, the last good data is kept and `error`
 *    is set, so pages can show a small warning instead of going blank.
 *  - `reload()` retries on demand (for "Try again" buttons).
 *  - `data` is `undefined` until something has loaded, so a default like
 *    `const { data: events = [] } = useServiceData(...)` works.
 *
 * Usage:
 *   const { data, isLoading, error, reload } = useServiceData(() => getEvents(), []);
 */
import { useCallback, useEffect, useState } from 'react';
import { subscribe } from '../services/festService';

export function useServiceData(loader, dependencies = []) {
  const depsKey = JSON.stringify(dependencies);
  const [state, setState] = useState({ key: null, data: undefined, error: null });
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let isActive = true; // ignore results that arrive after the page has changed

    const load = () =>
      loader()
        .then((data) => isActive && setState({ key: depsKey, data, error: null }))
        .catch((err) => isActive && setState((previous) => ({
          key: depsKey,
          data: previous.key === depsKey ? previous.data : undefined, // keep last good data
          error: err.message || 'Something went wrong.',
        })));

    load();
    const unsubscribe = subscribe(load);

    // Cleanup runs when the component unmounts or dependencies change.
    return () => {
      isActive = false;
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depsKey, reloadCount]);

  const reload = useCallback(() => setReloadCount((count) => count + 1), []);
  const isCurrent = state.key === depsKey;

  return {
    data: isCurrent ? state.data : undefined,
    error: isCurrent ? state.error : null,
    isLoading: !isCurrent, // true until the first result (or error) for these dependencies
    reload,
  };
}

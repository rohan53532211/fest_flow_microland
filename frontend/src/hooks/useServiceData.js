/**
 * useServiceData: load data from festService and keep it fresh.
 *
 * React concept: a "custom hook" is just a function starting with `use` that
 * bundles state + effects so several pages can reuse the same logic.
 *
 * It calls `loader()` once, then again every time the service announces a
 * change (someone registers, cancels, or an organiser edits an event). That is
 * what makes the catalogue and My Registrations update automatically.
 *
 * Usage:
 *   const { data, isLoading, error } = useServiceData(() => getEvents(), []);
 */
import { useEffect, useState } from 'react';
import { subscribe } from '../services/festService';

export function useServiceData(loader, dependencies = []) {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let isCurrent = true; // ignore results that arrive after the page has changed

    const load = () =>
      loader()
        .then((result) => {
          if (!isCurrent) return;
          setData(result);
          setError(null);
        })
        .catch((err) => isCurrent && setError(err.message || 'Something went wrong.'))
        .finally(() => isCurrent && setIsLoading(false));

    setIsLoading(true);
    load();
    const unsubscribe = subscribe(load);

    // Cleanup runs when the component unmounts or dependencies change.
    return () => {
      isCurrent = false;
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, dependencies);

  return { data, isLoading, error };
}

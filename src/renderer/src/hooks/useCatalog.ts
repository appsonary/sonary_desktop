/**
 * Carregamento assíncrono com AbortSignal, estado de erro amigável e "Tentar novamente".
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { describeApiError } from '@/services/catalogClient';

export interface AsyncState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

export function useAsyncResource<T>(
  key: string | null,
  loader: (signal: AbortSignal, fresh: boolean) => Promise<T>,
  context: 'search' | 'load-more' | 'generic' = 'generic'
): AsyncState<T> {
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean; forKey: string | null }>({
    data: null,
    error: null,
    loading: key !== null,
    forKey: null,
  });
  const [tick, setTick] = useState(0);
  const loaderRef = useRef(loader);
  useEffect(() => {
    loaderRef.current = loader;
  });

  useEffect(() => {
    if (key === null) {
      setState({ data: null, error: null, loading: false, forKey: null });
      return;
    }
    const controller = new AbortController();
    setState((s) => ({ ...s, loading: true, error: null, data: s.forKey === key ? s.data : null }));
    loaderRef
      .current(controller.signal, tick > 0)
      .then((data) => {
        if (!controller.signal.aborted) setState({ data, error: null, loading: false, forKey: key });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setState({ data: null, error: describeApiError(err, context) || 'Erro ao carregar.', loading: false, forKey: key });
      });
    return () => controller.abort();
  }, [key, tick, context]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data: state.data, error: state.error, loading: state.loading, reload };
}

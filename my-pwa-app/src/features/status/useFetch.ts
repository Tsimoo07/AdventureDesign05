import { isDemo } from "./api";
import { useCallback, useEffect, useRef, useState } from "react";

const defaultInterval = !isDemo && import.meta.env.VITE_API_URL ? 15000 : 0;

export function useFetch<T>(fetcher: (signal: AbortSignal) => Promise<T>, interval = defaultInterval) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [receivedAt, setReceivedAt] = useState<number | null>(null);
  const refresh = useRef<() => void>(() => {});
  const refetch = useCallback(() => refresh.current(), []);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    let pending = false;
    const refreshVisible = () => { if (!document.hidden) void load(); };

    async function load() {
      if (pending || controller.signal.aborted) return;
      pending = true;
      window.clearTimeout(timer);
      setLoading(true);
      try {
        const result = await fetcher(controller.signal);
        if (controller.signal.aborted) return;
        setData(result);
        setReceivedAt(Date.now());
        setError(null);
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause : new Error("조회 실패"));
      } finally {
        pending = false;
        if (!controller.signal.aborted) {
          setLoading(false);
          if (interval) timer = window.setTimeout(refreshVisible, interval);
        }
      }
    }

    refresh.current = load;
    void load();
    if (interval) {
      window.addEventListener("online", refreshVisible);
      document.addEventListener("visibilitychange", refreshVisible);
    }
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener("online", refreshVisible);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [fetcher, interval]);

  return { data, loading, error, receivedAt, refetch };
}

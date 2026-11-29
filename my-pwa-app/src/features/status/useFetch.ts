import { isDemo } from "./api"
import { useCallback, useEffect, useState } from 'react'

export function useFetch<T>(fetcher: (signal: AbortSignal) => Promise<T>) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [tick, setTick] = useState(0)

  const refetch = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    const controller = new AbortController()

    setLoading(true)
    fetcher(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return
        setData(result)
        setError(null)
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return
        setError(e instanceof Error ? e : new Error('알 수 없는 오류'))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [fetcher, tick])

  useEffect(() => {
    if (isDemo || !import.meta.env.VITE_API_URL) return
    const refreshVisible = () => { if (!document.hidden) refetch() }
    const timer = window.setInterval(refreshVisible, 15000)
    window.addEventListener("online", refreshVisible)
    document.addEventListener("visibilitychange", refreshVisible)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener("online", refreshVisible)
      document.removeEventListener("visibilitychange", refreshVisible)
    }
  }, [refetch])

  return { data, loading, error, refetch }
}
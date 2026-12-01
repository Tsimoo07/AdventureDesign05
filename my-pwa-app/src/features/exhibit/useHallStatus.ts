import { useEffect } from "react";
import { exhibitStatus } from "./publicStatus";
import { useFetch } from "../status/useFetch";

export function useHallStatus() {
  const {data, refetch} = useFetch(exhibitStatus);
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) refetch(); }, 4000);
    return () => window.clearInterval(timer);
  }, [refetch]);
  return data;
}

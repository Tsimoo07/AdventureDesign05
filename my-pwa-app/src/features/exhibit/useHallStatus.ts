import { exhibitStatus } from "./publicStatus";
import { useFetch } from "../status/useFetch";

export function useHallStatus() {
  const { data, error, receivedAt } = useFetch(exhibitStatus, 4000);
  const notice = error && (data && receivedAt !== null
    ? "갱신 지연 · 마지막 수신 " + new Date(receivedAt).toLocaleTimeString("ko-KR", { timeZone: "Asia/Seoul" }) + " KST"
    : "혼잡도 정보를 받지 못했어요.");
  return { live: data, notice };
}

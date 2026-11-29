import { isDemo } from "./api";
import type { Category } from "./types";

const stamp = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function observationNote(place: Category, failed: boolean) {
  if (isDemo) return "10/1 13:28 KST · 예시 데이터";
  if (!place.items.length) return "측정 정보 없음";
  if (!place.updatedAt) return failed ? "이전 수신 값 · 측정 시각 미제공" : "측정 시각 미제공";
  const time = Date.parse(place.updatedAt);
  const delayed = Date.now() - time >= 60_000;
  return stamp.format(time) + " KST · " + (failed || delayed ? "이전 측정" : "측정");
}

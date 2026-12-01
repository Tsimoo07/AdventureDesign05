import { zoneLabels, congestionSummary } from "../features/status/zones";

export function HallBadge({ level, label }: { label?: string; level: ReturnType<typeof congestionSummary> }) {
  return <span className={`badge ${level ?? "unknown"}`}>{label ?? (level ? zoneLabels[level] : "정보 없음")}</span>;
}

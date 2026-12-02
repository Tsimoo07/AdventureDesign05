import type { Hall2Observation, StatusData } from "./types";

const SENSOR_ZONES = [
  { id: "1", label: "학생식", group: "serving" },
  { id: "2", label: "교직원식", group: "serving" },
  { id: "3", label: "식사구역 1", group: "dining" },
  { id: "4", label: "식사구역 2", group: "dining" },
] as const;

export function isHall2SensorZone(item: StatusData) {
  return SENSOR_ZONES.some(({ id }) => id === (item.zoneId ?? item.id));
}

export function personalHall2Observation(observation: Hall2Observation | null, sensitivity: number) {
  if (!observation?.thresholds || sensitivity === 50) return observation;
  const { moderate, busy } = observation.thresholds;
  const factor = 1 + (50 - sensitivity) * 0.006;
  const classify = (count: number) => count >= busy * factor ? "danger" as const
    : count >= moderate * factor ? "warning" as const : "normal" as const;
  const dining = { ...observation.dining, level: classify(observation.dining.averageCount) };
  const serving = { ...observation.serving, level: classify(observation.serving.averageCount) };
  return { ...observation, dining, serving, level: classify(Math.max(dining.averageCount, serving.averageCount)) };
}

export function applyHall2Observation(items: StatusData[], observation: Hall2Observation | null) {
  const zones = new Map(items.map((item) => [item.zoneId ?? item.id, item]));
  for (const { id, label, group } of SENSOR_ZONES) {
    const reading = observation?.[group];
    zones.set(id, {
      ...(zones.get(id) ?? { id, label }),
      value: reading?.averageCount ?? 0,
      level: reading?.level,
      status: reading ? undefined : "ready",
    });
  }
  return [...zones.values()];
}

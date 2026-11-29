import type { StatusLevel } from "./types";

export const sensitivityKey = "bapgil-congestion-sensitivity";
export const validSensitivity = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 100;

export function snapSensitivity(value: number) {
  const nearest = Math.round(value / 50) * 50;
  return Math.abs(value - nearest) <= 4 ? nearest : Math.round(value);
}
export const sensitivityLabel = (value: number) =>
  value === 50 ? "기본" : value < 50 ? "여유롭게" : "민감하게";

export function readSensitivity() {
  if (typeof window === "undefined") return 50;
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(sensitivityKey) ?? "null");
    return validSensitivity(stored) ? stored : 50;
  } catch {
    return 50;
  }
}

export function thresholds(sensitivity: number) {
  const shift = (50 - sensitivity) * 0.3;
  return { moderate: Math.round((50 + shift) * 10) / 10, busy: Math.round((80 + shift) * 10) / 10 };
}

export function displayLevel(value: number, reported?: StatusLevel, sensitivity = readSensitivity()): StatusLevel {
  if (sensitivity === 50 && reported) return reported;
  // Anchor an explicit provider rating in its standard band before shifting it.
  if (reported === "normal") value = Math.min(value, 49);
  if (reported === "warning") value = Math.max(50, Math.min(value, 79));
  if (reported === "danger") value = Math.max(80, value);
  const { moderate, busy } = thresholds(sensitivity);
  return value >= busy ? "danger" : value >= moderate ? "warning" : "normal";
}

export function savedCongestionThresholds() {
  const { moderate, busy } = thresholds(readSensitivity());
  return { warning: moderate, danger: busy };
}

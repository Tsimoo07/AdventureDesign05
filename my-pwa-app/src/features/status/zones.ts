import { displayLevel } from "./sensitivity.ts";
import type { StatusData } from "./types";
export type ThresholdSource = Thresholds | ((item: StatusData) => Thresholds);
export type ZoneThresholdMap = Record<string, Thresholds>;
export type ThresholdMap = Record<string, Thresholds>;
export interface Thresholds {
  warning: number; // 이 값 이상이면 "보통"
  danger: number; // 이 값 이상이면 "혼잡"
}

export const DEFAULT_THRESHOLDS: Thresholds = { warning: 50, danger: 80 };
export const THRESHOLD_STEP = 5;
export const THRESHOLD_MIN = 0;
export const THRESHOLD_MAX = 995;

export const isThresholds = (v: unknown): v is Thresholds =>
  typeof v === "object" &&
  v !== null &&
  typeof (v as Thresholds).warning === "number" &&
  typeof (v as Thresholds).danger === "number" &&
  (v as Thresholds).warning >= THRESHOLD_MIN &&
  (v as Thresholds).danger <= THRESHOLD_MAX &&
  (v as Thresholds).warning < (v as Thresholds).danger;

export const isThresholdMap = (v: unknown): v is ThresholdMap =>
  typeof v === "object" &&
  v !== null &&
  !Array.isArray(v) &&
  Object.values(v).every(isThresholds);

export const isZoneThresholdMap = (v: unknown): v is ZoneThresholdMap =>
  typeof v === "object" &&
  v !== null &&
  !Array.isArray(v) &&
  Object.values(v).every(isThresholds);

export function levelByValue(
  value: number,
  t: Thresholds,
): "normal" | "warning" | "danger" {
  return value >= t.danger ? "danger" : value >= t.warning ? "warning" : "normal";
}

// 기준값으로 각 구역의 level을 다시 계산 (준비 중 구역과 skip 대상은 그대로)
export function applyThresholds(
  items: StatusData[],
  source: ThresholdSource,
  skip?: (item: StatusData) => boolean,
): StatusData[] {
  return items.map((item) => {
    if (item.status === "ready" || skip?.(item)) return item;
    const t = typeof source === "function" ? source(item) : source;
    return { ...item, level: levelByValue(item.value, t) };
  });
}

// 변경 후
export function congestionSummary(
  items: StatusData[],
  t: Thresholds = DEFAULT_THRESHOLDS,
) {
  const measured = items.filter(item => item.status !== "ready");
  if (!measured.length) return items.length ? "ready" : null;
  const average = measured.reduce((sum, item) => sum + item.value, 0) / measured.length;
  return average >= t.danger ? "danger" : average >= t.warning ? "warning" : "normal";
}
const zoneSymbols: Record<string, Record<string, string>> = {
  "1": { "0": "99", "1": "K", "2": "1", "3": "2", "4": "A", "5": "B", "6": "C", "7": "GS", "8": "3", "9": "4" },
  "2": { "0": "99", "1": "A", "2": "B", "3": "1", "4": "2", "5": "GS","6": "K" },
};
const hallOneCounters: Record<string, string> = { A: "라면·양식", B: "스낵·한식·일식", C: "중식" };

// Display-only entries stay separate from measurements and the hall average.
export function zoneEntries(hall: string, items: StatusData[]) {
  const defaults = hall === "3" || hall === "4" ? [
      { id: "serving", label: "배식 구역", symbol: "A" },
      { id: "dining", label: "식사 구역", symbol: "1" },
    ] : [];
  for (const [id, symbol] of Object.entries(zoneSymbols[hall] ?? {})) {
    defaults.push({id, symbol, label: zoneName(symbol, hall)});
  }
  const entries = items.map(item => {
    const zone = item.zoneId ?? item.id;
    const known = defaults.find(d => d.id === zone || d.label.replace(/\s/g, "") === item.label.replace(/\s/g, ""));
    const symbol = known?.symbol ?? zoneSymbol(hall, zone);
    const counter = hall === "1" ? hallOneCounters[symbol] : undefined;
    return { id: item.id, label: counter ?? (known?.symbol === "K" ? known.label : item.label), symbol, item };
  });
  const missing = defaults.filter(d => !entries.some(entry => (entry.item.zoneId ?? entry.id) === d.id || entry.symbol === d.symbol));
  return [...entries, ...missing.map(d => ({...d, item: undefined}))].sort((a, b) => {
    const rank = (symbol: string) => displayOrder.includes(symbol) ? displayOrder.indexOf(symbol) : displayOrder.length;
    return rank(a.symbol) - rank(b.symbol);
  });
}

export function zoneName(symbol: string, hall: string) {
  if (hall === "1" && hallOneCounters[symbol]) return hallOneCounters[symbol];
  if (symbol === "K") return "키오스크";
  if (symbol === "99") return "99카페";
  if (symbol === "GS") return "GS25";
  return /^\d+$/.test(symbol) ? "식사구역 " + symbol : "배식구 " + symbol;
}

export function zoneSymbol(hall: string, zone: string) {
  return zoneSymbols[hall]?.[zone] ?? "–";
}
const displayOrder = ["1", "2", "3", "4", "K", "A", "B", "C", "99", "GS"];
export function orderedZones(hall: string, items: StatusData[]) {
  const rank = (item: StatusData) => {
    const index = displayOrder.indexOf(zoneSymbol(hall, item.zoneId ?? item.id));
    return index < 0 ? displayOrder.length : index;
  };
  return [...items].sort((left, right) => rank(left) - rank(right));
}
export const zoneLabels = {
  normal: "원활",
  warning: "보통",
  danger: "혼잡",
  ready: "준비",
  unknown: "정보 없음",
};
export function zoneLevel(item?: StatusData) {
  if (!item) return "unknown";
  if (item.status === "ready") return "ready";
  return item.level ?? displayLevel(item.value);
}
// Coordinates follow the user-supplied first student center floor plan.
export const floorZones = [
  { id: "0", x: 0, y: 0, w: 74, h: 26 },
  { id: "1", x: 190, y: 26, w: 77, h: 42 },
  { id: "2", x: 190, y: 68, w: 77, h: 62 },
  { id: "3", x: 267, y: 68, w: 26, h: 88 },
  { id: "4", x: 190, y: 130, w: 77, h: 26 },
  { id: "5", x: 114, y: 130, w: 76, h: 26 },
  { id: "6", x: 74, y: 130, w: 40, h: 26 },
  { id: "7", x: 0, y: 130, w: 74, h: 26 },
  { id: "8", x: 0, y: 88, w: 74, h: 42 },
  { id: "9", x: 74, y: 88, w: 116, h: 42 },
];
export interface FloorZone {
  id: string; // 서버 응답의 zoneId 또는 id와 같아야 연결됨
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FloorPlanDef {
  id: string; // 장소(category) id
  label: string;
  width: number;
  height: number;
  corridor?: boolean; // 제 1 학생회관의 공용 통로 표시 여부
  zones: FloorZone[];
}

export const floorPlans: Record<string, FloorPlanDef> = {
  "1": {
    id: "1",
    label: "제1학생회관",
    width: 293,
    height: 166,
    corridor: true,
    zones: floorZones, // 기존 정의 그대로 사용
  },
    "2": {
    id: "2",
    label: "제2학생회관",
    width: 293,
    height: 166,
    zones: [
      { id: "0", x: 26, y: 67, w: 60, h: 101 },
      { id: "1", x: 26, y: 0, w: 150, h: 67 },
      { id: "2", x: 176, y: 0, w: 40, h: 67 },
      { id: "3", x: 136, y: 67, w: 158, h: 101 },
      { id: "4", x: 216, y: 0, w: 78, h: 67 },
      { id: "5", x: 86, y: 118, w: 50, h: 50 },
      { id: "6", x: 86, y: 67, w: 50, h: 51}
    ],
  },
};

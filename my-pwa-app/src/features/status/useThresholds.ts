import { useSaved } from "../../useSaved";
import {

  isThresholdMap,
  type ThresholdMap,
  type Thresholds,
} from "./zones";

// 저장 형식이 달라져서 이전 키("chacha-thresholds")와 구분
export const THRESHOLDS_KEY = "chacha-thresholds-by-hall";

import { readSensitivity, thresholds } from "./sensitivity";

export function useThresholds() {
  const [map, setMap] = useSaved<ThresholdMap>(THRESHOLDS_KEY, {}, isThresholdMap);

  // 아직 바꾸지 않은 학생회관은 기본값
  const base = thresholds(readSensitivity());
  const forHall = (hallId: string): Thresholds =>
    map[hallId] ?? { warning: base.moderate, danger: base.busy };

  const setForHall = (hallId: string, next: Thresholds) =>
    setMap({ ...map, [hallId]: next });

  return { forHall, setForHall };
}
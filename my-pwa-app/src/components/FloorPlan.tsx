import type { StatusData } from "../features/status/types";
import {
  zoneLabels,
  zoneSymbol,
  zoneLevel,
  type FloorPlanDef,
} from "../features/status/zones";
import { ZoneMark } from "./ZoneMark";

export function FloorPlan({
  plan,
  items,
  selected,
  onSelect,
}: {
  plan: FloorPlanDef;
  items: StatusData[];
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  return (
    <div
      className={`live-floor floor-plan-${plan.id}`}
      role="group"
      aria-label={`${plan.label} 구역별 혼잡도 평면도`}
      style={{ aspectRatio: `${plan.width} / ${plan.height}` }}
    >
      {plan.corridor && <div className="floor-corridor" aria-label="공용 통로" />}
      {plan.zones.map((zone) => {
        const item = items.find((item) => (item.zoneId ?? item.id) === zone.id);
        const kiosk = plan.id === "2" && zone.id === "6";
        const key = item?.id ?? zone.id;
        const level = zoneLevel(item);
        return (
          <button
            key={zone.id}
            className={`floor-zone floor-zone-${zone.id} ${level}`}
            style={{
              left: `${(zone.x / plan.width) * 100}%`,
              top: `${(zone.y / plan.height) * 100}%`,
              width: `${(zone.w / plan.width) * 100}%`,
              height: `${(zone.h / plan.height) * 100}%`,
            }}
            disabled={!item && !kiosk}
            aria-label={`${zoneSymbol(plan.id, zone.id)} ${kiosk ? "키오스크" : item?.label ?? "미연결 구역"} · ${zoneLabels[level]}`}
            aria-pressed={selected === key}
            onClick={() =>
              onSelect(selected === key ? null : key)
            }
          >
            <ZoneMark hall={plan.id} zone={zone.id} />
          </button>
        );
      })}
    </div>
  );
}

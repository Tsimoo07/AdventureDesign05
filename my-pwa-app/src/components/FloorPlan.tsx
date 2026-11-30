import {
  zoneSymbol,
  zoneName,
  type FloorPlanDef,
} from "../features/status/zones";

export function FloorPlan({
  plan,
  entries,
  selected,
  onSelect,
}: {
  plan: FloorPlanDef;
  entries: { id: string; symbol: string; label: string; level: string; statusLabel: string; availability: {open: boolean | null} }[];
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
        const symbol = zoneSymbol(plan.id, zone.id);
        const entry = entries.find(entry => entry.symbol === symbol);
        const key = entry?.id ?? zone.id;
        return (
          <button
            key={zone.id}
            className={`floor-zone floor-zone-${zone.id} ${entry?.level ?? "unknown"}`}
            data-resting={entry?.availability.open === false}
            style={{
              left: `${(zone.x / plan.width) * 100}%`,
              top: `${(zone.y / plan.height) * 100}%`,
              width: `${(zone.w / plan.width) * 100}%`,
              height: `${(zone.h / plan.height) * 100}%`,
            }}
            aria-label={`${symbol} ${entry?.label ?? zoneName(symbol, plan.id)} · ${entry?.statusLabel ?? "정보 없음"}`}
            aria-pressed={selected === key}
            onClick={() =>
              onSelect(selected === key ? null : key)
            }
          >
            {symbol}
          </button>
        );
      })}
    </div>
  );
}

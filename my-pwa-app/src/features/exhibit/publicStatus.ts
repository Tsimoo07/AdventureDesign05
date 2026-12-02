export const visitorSession = () => {
  let id = sessionStorage.getItem("exhibit-visitor");
  if (!id) {
    id = Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
    sessionStorage.setItem("exhibit-visitor", id);
  }
  return id;
};

export const exhibitLevels = { "여유":"normal", "보통":"warning", "혼잡":"danger" } as const;
export function exhibitSpace(symbol:string, mode:string) {
  if (symbol === "K" && mode === "simulation") return "kiosk";
  if (/^[ABC]$/.test(symbol)) return "serving";
  if (/^[1-4]$/.test(symbol)) return "dining";
  return null;
}
type Label = keyof typeof exhibitLevels;
const orderedLabels: Label[] = ["여유", "보통", "혼잡"];
type Reading = {label: Label; at: number; votes?: Record<Label, number>};

export function personalLabel(reading: Reading, sensitivity: number): Label {
  const {label, votes} = reading;
  if (sensitivity === 50) return label;
  const adjacent = orderedLabels[orderedLabels.indexOf(label) + Math.sign(sensitivity - 50)];
  if (!adjacent) return label;

  // A unanimous result needs the full 25-point preference shift.
  // Older snapshots with only a label are treated like unanimous votes.
  const total = orderedLabels.reduce((sum, key) => sum + (votes?.[key] ?? 0), 0);
  const lead = total > 0 ? ((votes?.[label] ?? 0) - (votes?.[adjacent] ?? 0)) / total : 1;
  return Math.abs(sensitivity - 50) / 25 >= lead ? adjacent : label;
}

type PublicZone = {hall:number;space:string;delayed:boolean;latest?:Reading | null};
export type ExhibitStatus = { mode:"simulation"|"device";zones:PublicZone[] };

// Ordinary PWA hosts have no exhibition endpoint (404 or SPA fallback HTML).
let supported = false;
let retryAfter = 0;
export async function exhibitStatus(signal:AbortSignal): Promise<ExhibitStatus|null> {
  if (!supported && Date.now() < retryAfter) return null;
  const response = await fetch("/api/exhibit/status", {
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    cache: "no-store",
    headers: { "x-exhibit-session": visitorSession() },
  });
  const isFallback = response.ok && response.headers.get("content-type")?.includes("text/html");
  if (!supported && (response.status === 404 || isFallback)) {
    retryAfter = Date.now() + 15000;
    return null;
  }
  if (!response.ok || isFallback) throw Error("전시 서버 연결 지연");
  const data = await response.json();
  if (!Array.isArray(data?.zones) || !["simulation", "device"].includes(data.mode)) {
    throw Error("전시 구역 데이터 오류");
  }
  supported = true;
  return data;
}

// One vote per fresh receiver space, even when several floor-plan tiles share it.
export function hallLabel(status: ExhibitStatus, id: string, sensitivity: number) {
  const readings = status.zones.filter(z => z.hall === Number(id) && !z.delayed && z.latest);
  if (!readings.length) return null;
  const sum = readings.reduce((total,z) => total + orderedLabels.indexOf(personalLabel(z.latest!, sensitivity)), 0);
  return orderedLabels[Math.round(sum / readings.length)];
}

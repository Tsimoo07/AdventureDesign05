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
type PublicZone = {hall:number;space:string;delayed:boolean;latest?:{label:keyof typeof exhibitLevels;at:number}};
export type ExhibitStatus = { mode:"simulation"|"device";zones:PublicZone[] };

// Ordinary PWA hosts have no exhibition endpoint (404 or SPA fallback HTML).
let supported: boolean | undefined;
export async function exhibitStatus(signal:AbortSignal): Promise<ExhibitStatus|null> {
  if(supported === false)return null;
  const r=await fetch("/api/exhibit/status",{signal:AbortSignal.any([signal,AbortSignal.timeout(8000)]),cache:"no-store",headers:{"x-exhibit-session":visitorSession()}});
  if(supported !== true && (r.status===404 || (r.ok && !r.headers.get("content-type")?.includes("application/json")))){
    supported=false;return null;
  }
  if(!r.ok){
    if(supported!==true)return null;
    throw Error("전시 서버 연결 지연");
  }
  const data=await r.json();
  if(!Array.isArray(data.zones)||!["simulation","device"].includes(data.mode))throw Error("전시 구역 데이터 오류");
  supported=true;
  return data;
}

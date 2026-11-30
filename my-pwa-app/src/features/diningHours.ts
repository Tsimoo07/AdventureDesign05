// CNU co-op, 2026 fall semester. Windows describe meal service, excluding cafés and shops.
export const diningHoursSource = "https://plus.cnu.ac.kr/_prog/_board/?code=sub07_0701&mode=V&no=2515046&site_dvs_cd=kr";
type Period = "조식" | "중식" | "석식";
type Window = [number, number, Period, string];
const windows: Record<string, Window[]> = {
  "1": [[600, 840, "중식", "코너별 운영"], [840, 960, "중식", "일식 코너"], [960, 1140, "석식", "코너별 운영"]],
  "2": [[480, 540, "조식", "천원의 아침"], [690, 840, "중식", "교직원·학생식당"]],
  "3": [[690, 780, "중식", "학생 특식·한식뷔페"], [780, 840, "중식", "한식뷔페"], [1050, 1140, "석식", "한식뷔페"]],
  "4": [[690, 840, "중식", "상록회관 한식뷔페"]],
};
const holidays = new Set(["2026-09-24", "2026-09-25", "2026-09-26", "2026-10-05", "2026-10-09"]);
const time = (minute: number) => String(Math.floor(minute / 60)).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0");

function serviceClock(now: Date) {
  // Fixed UTC+9. UTC getters keep results independent of the device timezone.
  const kst = new Date(now.getTime() + 9 * 3600000);
  const day = kst.toISOString().slice(0, 10);
  return {
    inTerm: day >= "2026-09-01" && day <= "2026-12-18",
    weekend: [0, 6].includes(kst.getUTCDay()), holiday: holidays.has(day) || day === "2026-10-03",
    minute: kst.getUTCHours() * 60 + kst.getUTCMinutes(),
  };
}

export function shopHours(id: string, shop: "99" | "GS", now: Date) {
  const {inTerm, holiday, weekend, minute} = serviceClock(now);
  if (!windows[id]) return "운영시간 확인 필요";
  if (!inTerm) return shop === "GS" ? "24시간 이용 가능" : "운영시간 확인 필요";
  const earlyHall = id === "1" || id === "2";
  if (shop === "GS") {
    const end = earlyHall ? 1050 : 870;
    if (holiday || weekend || minute < 510 || minute >= end) return "무인 이용 가능";
    return "유인 운영 중 · " + time(end) + "까지";
  }
  if (holiday) return "운영시간 확인 필요";
  if (id === "4") return "영탑 운영 · 운영시간 미공개";
  if (weekend && !earlyHall) return "휴무";
  const start = weekend ? 600 : earlyHall ? 510 : 630;
  const end = weekend ? 1080 : earlyHall ? 1200 : 870;
  if (minute < start) return time(start) + " 운영 시작 예정";
  if (minute >= end) return "오늘 운영 종료";
  return "운영 중 · " + time(end) + "까지";
}

export function diningHours(id: string, now = new Date()): { label: string; period?: Period } {
  const {inTerm, holiday, weekend, minute} = serviceClock(now);
  const hours = windows[id];
  if (!hours || !inTerm) return {label: "운영시간 확인 필요"};
  if (weekend || holiday) return {label: "식당 휴무"};
  for (const [start, end, period, detail] of hours) {
    if (minute < start) return {label: time(start) + " " + period + " 시작 예정"};
    if (minute < end) return {period, label: period + " 운영 중 · " + detail + " · " + time(end) + "까지"};
  }
  return {label: "오늘 식당 운영 종료"};
}

// 제1학생회관 현장 메뉴판의 평일 코너별 배식 시간. 한 구역에 여러 코너가 있다.
const counters: Record<string, [string, number, number][]> = {
  A: [["라면·간식", 600, 840], ["양식", 660, 840]],
  B: [["스낵", 660, 840], ["한식", 660, 840], ["한식", 1020, 1140], ["일식", 660, 1140]],
  C: [["중식", 660, 840], ["중식", 960, 1140]],
};

export function zoneService(id: string, symbol: string, now: Date) {
  const {inTerm, weekend, holiday, minute} = serviceClock(now);
  if (symbol === "GS") return {open: true, note: shopHours(id, "GS", now)};
  if (!inTerm) return {open: null, note: "운영시간 확인 필요"};
  if (symbol === "99") {
    const note = shopHours(id, "99", now);
    const open = holiday || id === "4" ? null : note.startsWith("운영 중");
    return {open, note};
  }
  if (id === "1" && counters[symbol]) {
    const active = counters[symbol].filter(([, start, end]) => !weekend && !holiday && start <= minute && minute < end);
    return {
      open: active.length > 0,
      note: active.length ? active.map(([name]) => name).join(" · ") + " 운영 중"
        : counters[symbol].map(([name, start, end]) => name + " " + time(start) + "–" + time(end)).join(" · "),
    };
  }
  const service = diningHours(id, now);
  return {open: !!service.period, note: service.label};
}

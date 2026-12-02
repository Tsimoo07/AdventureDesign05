import {hallLabel, personalLabel, exhibitLevels, exhibitSpace, exhibitStatus} from "../features/exhibit/publicStatus";
import { diningHours, diningHoursSource, shopHours, zoneService } from "../features/diningHours";
import { useMealClock } from "../components/HallMenus";
import { observationNote } from "../features/status/observation";
import { SpringDropdown } from "../components/SpringDropdown";
import { useCallback, useEffect } from "react";
import { Link, useParams, useSearchParams, useNavigate } from "react-router-dom";
import { IconChevronLeft, IconRefresh, IconStar } from "@tabler/icons-react";
import { fetchCategory, fetchHall2Observation, isDemo } from "../features/status/api";
import { personalHall2Observation, applyHall2Observation, isHall2SensorZone } from "../features/status/hall2";
import { isEvaluation } from "../evaluation";
import { useFetch } from "../features/status/useFetch";
import { FloorPlan } from "../components/FloorPlan";
import { HallBadge } from "../components/HallBadge";
import {
  applyThresholds,
  congestionSummary,
  floorPlans,
  zoneEntries,
  zoneLevel,
  zoneLabels,

} from "../features/status/zones";
import { useSaved } from "../useSaved";
import {
  ZONE_FAVORITES_KEY,
  zoneKey,
  isStringArray,
} from "../features/status/favorites";
import { readSensitivity, savedCongestionThresholds } from "../features/status/sensitivity";

export default function CategoryPage() {
  const navigate = useNavigate();
  const { id = "1" } = useParams<{ id: string }>();
  const plan = floorPlans[id];
  const clock = useMealClock();
  const fetcher = useCallback(
    async (signal: AbortSignal) => {
      const exhibit = (id === "1" || id === "2") ? await exhibitStatus(signal) : null;
      const category = exhibit ? {id, label: `제 ${id} 학생회관`, items: []} : await fetchCategory(id, signal);
      return {category, exhibit};
    },
    [id],
  );
  const result = useFetch(fetcher);
  const { loading, error, refetch } = result;
  const data = result.data?.category.id === id ? result.data.category : undefined;
  const exhibit = data && result.data?.exhibit;
  const group = exhibit?.zones.filter(z => z.hall === Number(id)) ?? [];
  const sensitivity = readSensitivity();
  const measured = group.flatMap(z => z.latest ? [z.latest] : []);
  const average = exhibit && hallLabel(exhibit, id, sensitivity);
  const serverAverage = exhibit && hallLabel(exhibit, id, 50);
  const showLive = !!data && !exhibit && id === "2" && !isEvaluation;
  const liveFetcher = useCallback(
    (signal: AbortSignal) => showLive ? fetchHall2Observation(signal) : Promise.resolve(null),
    [showLive],
  );
  const { data: liveData, loading: liveLoading, error: liveError, refetch: refetchLive } = useFetch(liveFetcher);
  const live = personalHall2Observation(showLive && !liveError ? liveData ?? null : null, sensitivity);
const thresholds = savedCongestionThresholds();
const baseItems = showLive
  ? applyHall2Observation(data?.items ?? [], live)
  : data?.items ?? [];
// ESP32 측정 구역은 값이 "회/5초"라서 퍼센트 기준을 적용하지 않음
const items = applyThresholds(
  baseItems,
  thresholds,
  showLive ? (item) => isHall2SensorZone(item) : undefined,
);
const summary = showLive
  ? live?.level ?? null
  : congestionSummary(items, thresholds);
  useEffect(() => {
    // Retry the exhibition API for supported halls even if it was offline on entry.
    const exhibitHall = id === "1" || id === "2";
    if (isDemo && !showLive && !exhibitHall) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      if (exhibitHall || !isDemo) refetch();
      if (showLive) refetchLive();
    }, exhibit ? 4000 : 15000);
    return () => window.clearInterval(timer);
  }, [id, refetch, refetchLive, showLive, exhibit]);
  const [params, setParams] = useSearchParams();
  const selected = params.get("zone");
  function setSelected(zone: string | null) {
    setParams(previous => {
      const next = new URLSearchParams(previous);
      if (zone === null) next.delete("zone");
      else next.set("zone", zone);
      return next;
    }, {replace:true, preventScrollReset:true});
  }
const [favorites, setFavorites, saveError] = useSaved<string[]>(
  ZONE_FAVORITES_KEY,
  [],
  isStringArray,
);

  // 선택된 구역과 그 구역의 즐겨찾기 여부
  const entries = zoneEntries(id, items).map(entry => {
    const availability = zoneService(id, entry.symbol, clock.now);
    const space = exhibit && exhibitSpace(entry.symbol, exhibit.mode);
    if (space) {
      const reading = group.find(z => z.space === space);
      const latest = reading?.latest;
      const display = latest && personalLabel(latest, sensitivity);
      const changed = latest && display !== latest.label;
      return {...entry, level: display ? exhibitLevels[display] : "unknown" as const,
        statusLabel: changed ? "내 기준 " + display : display ?? "측정 대기", availability: {open:null,
          note: [changed ? "기본 판정 " + latest.label : "", exhibit.mode === "simulation" ? "시뮬레이션" : "ESP32 실측",
            reading?.delayed && latest ? "갱신 지연" : "", latest ? new Date(latest.at).toLocaleTimeString("ko-KR",{timeZone:"Asia/Seoul"}) : "구간 수신 대기"].filter(Boolean).join(" · ")}};
    }
    const level = availability.open === false ? "ready" : zoneLevel(entry.item);
    const label = availability.open === false ? "준비"
      : availability.open && (level === "ready" || level === "unknown" || entry.symbol === "K")
        ? "이용 가능" : zoneLabels[level];
    return {...entry, availability, level, statusLabel: label};
  }).sort((a, b) => Number(a.availability.open === false) - Number(b.availability.open === false));
  const selection = entries.find(entry => entry.id === selected);
  const service = diningHours(id, clock.now);
  const selectedItem = selection?.item;
  const selectedKey = selection ? zoneKey(id, selection.id) : null;
  const selectedFavorite =
    selectedKey !== null && favorites.includes(selectedKey);

  const toggleFavorite = () => {
    if (selectedKey === null) return;
    setFavorites(
      selectedFavorite
        ? favorites.filter((value) => value !== selectedKey)
        : [...favorites, selectedKey],
    );
  };

  return (
    <section>
      <header className="detail-header">
        <Link to={`/food/places?hall=${encodeURIComponent(id)}`} className="round purple" aria-label="장소 목록">
          <IconChevronLeft size={30} />
        </Link>
        <SpringDropdown
          value={id}
          options={[
            { id: "1", label: "제 1 학생회관" },
            { id: "2", label: "제 2 학생회관" },
            { id: "3", label: "제 3 학생회관" },
            { id: "4", label: "제 4 학생회관" },
          ]}
          onChange={(value) => navigate(`/category/${value}`)}
        />
      </header>
      <p className="zone-note">{service.label} · <a href={diningHoursSource} target="_blank" rel="noreferrer">운영시간 안내 ↗</a></p>
      <details className="zone-note">
        <summary>카페·편의점 운영시간</summary>
        <p>99카페 · {shopHours(id, "99", clock.now)}</p>
        <p>GS25 · {shopHours(id, "GS", clock.now)}</p>
      </details>
      <h1 className="congestion-heading">전체 혼잡도</h1>
      {exhibit && <p className="zone-note">최근 수신된 공간별 등급을 한 번씩 평균해요. 측정 대기·갱신 지연 구역은 제외해요.</p>}
<div className="observation-line"><p className="timestamp">
{exhibit ? [exhibit.mode === "simulation" ? "시뮬레이션" : "ESP32 실측", measured.length ? new Date(Math.max(...measured.map(z=>z.at))).toLocaleTimeString("ko-KR",{timeZone:"Asia/Seoul"}) + " KST 갱신" : "측정 대기", group.some(z=>z.delayed && z.latest) ? "갱신 지연" : ""].filter(Boolean).join(" · ") : showLive ? live ? new Date(Date.parse(live.windowStart) + 30000).toLocaleTimeString("ko-KR", { timeZone:"Asia/Seoul" }) + " KST 관측" : "측정 정보 없음" : data && observationNote(data, !!error)}
      </p>
        {data && !error && <button type="button" aria-label="혼잡도 새로고침" disabled={loading || (showLive && liveLoading)} onClick={() => {refetch(); if (showLive) refetchLive();}}>
          <IconRefresh size={17} className={loading ? "spin" : ""} />
        </button>}
      </div>
      {loading && !data && (
        <p role="status" className="empty">
          불러오는 중...
        </p>
      )}
      {error && (
        <div className="notice" role="alert">
          {data ? "갱신이 끊겨 마지막 수신 결과를 표시해요." : "혼잡도 정보를 받지 못했어요."}{" "}
          <button onClick={refetch}>다시 시도</button>
        </div>
      )}
      {data && (plan || entries.length > 0) && (
        <>
          <div className="congestion-panel">
            <div className="welcome-preview-heading">
              <strong className="hall-title">{data.label}{exhibit ? <span className={`badge ${average ? exhibitLevels[average] : "unknown"}`}>{average ? (average !== serverAverage ? "내 기준 평균 · " : "구역 평균 · ") + average : "측정 대기"}</span> : <HallBadge level={summary} />}</strong>
            </div>
            {showLive && (
              <p className="zone-note" role="status">
                {liveError ? "ESP32 측정값을 불러오지 못했어요."
                  : live ? `5초당 평균 · A/B ${live.serving.averageCount.toFixed(1)}회 · 1/2 ${live.dining.averageCount.toFixed(1)}회`
                  : liveLoading ? "ESP32 측정값을 불러오는 중이에요." : "최근 ESP32 측정값이 없어요."}
              </p>
            )}
            {plan && (
              <FloorPlan
                plan={plan}
                entries={entries}
                selected={selected}
                onSelect={setSelected}
              />
            )}
            <div className="zone-result" key={selection?.id ?? "idle"} data-selected={!!selection}>
              <span role="status">{selection ? <>
                <i style={{ background: `var(--floor-${selection.level})` }} />
                {selection.label} · <strong>{selection.statusLabel}</strong>
                <small className="zone-operating-note">{selection.availability.note}</small>
                {showLive && live && selectedItem && isHall2SensorZone(selectedItem) && ` · ${selectedItem.value.toFixed(1)}회/5초`}
              </> : entries.length ? "구역을 눌러 확인하세요" : "아직 수신된 구역 정보가 없어요."}</span>
              {selection && <button className="round" aria-label={`${selection.label} 즐겨찾기 ${selectedFavorite ? "해제" : "추가"}`} aria-pressed={selectedFavorite} onClick={toggleFavorite}>
                <IconStar size={20} fill={selectedFavorite ? "currentColor" : "none"} />
              </button>}
            </div>
            <div className="zone-list">
              {entries.map((entry) => {
                const isFavorite = favorites.includes(zoneKey(id, entry.id));
                return (
                  <button
                    key={entry.id}
                    className={`zone ${selected === entry.id ? "selected" : ""}`}
                    onClick={() =>
                      setSelected(selected === entry.id ? null : entry.id)
                    }
                    aria-pressed={selected === entry.id}
                  >
                    <span className="zone-number">
                      {entry.symbol}
                    </span>
                    <span className="zone-name">
                      {entry.label}
                      {isFavorite && (
                        <IconStar
                          className="zone-star"
                          size={16}
                          fill="currentColor"
                          aria-label="즐겨찾기한 구역"
                        />
                      )}
                    </span>
                    <span className={`badge ${entry.level}`}>
                      {entry.statusLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          {id === "2" && <p className="zone-note">배식구 A·B는 배식대 주변 공간의 혼잡도를 나타내요. 줄 길이나 대기시간을 뜻하지 않아요.</p>}
          {saveError && (
            <p role="alert" className="notice">
              {saveError}
            </p>
          )}
        </>
      )}
    </section>
  );
}

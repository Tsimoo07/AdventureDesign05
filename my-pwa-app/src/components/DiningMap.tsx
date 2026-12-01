import { diningHours } from "../features/diningHours";
import { hallLabel, exhibitLevels, type ExhibitStatus } from "../features/exhibit/publicStatus";
import { readSensitivity, savedCongestionThresholds } from "../features/status/sensitivity";
import { mealOptions } from "../features/mealOptions";
import { hallId, type MealData } from "./HallMenus";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import type { Category } from "../features/status/types";
import { congestionSummary, zoneEntries } from "../features/status/zones";
import { observationNote } from "../features/status/observation";
import { HallBadge } from "./HallBadge";

// Kakao WCONGNAMUL building positions. The captured map covers 496 × 434
// pixels at level 4 (5 coordinate units per pixel), centred on 577800,797530.
const halls = [
  { id: "1", x: 576963, y: 797295 },
  { id: "2", x: 577584, y: 796777 },
  { id: "3", x: 577363, y: 798300 },
  { id: "4", x: 578623, y: 797540 },
];

function CurrentMeal({data, id}: {data: MealData; id: string}) {
  const {menu, error, clock} = data;
  const {period} = diningHours(id, clock.now);
  if (!period) return null;
  if (error) return <p>식단을 불러오지 못했어요.</p>;
  if (!menu) return <p>식단을 불러오는 중…</p>;
  const hall = menu.halls.find(h => hallId(h.name) === id);
  const lines = hall?.meals.find(m => m.period === period)?.lines ?? [];
  if (menu.date !== clock.date) return <p>등록된 {period} 메뉴가 없어요.</p>;
  if (!lines.length && hall?.link) return <p><a href={hall.link} target="_blank" rel="noreferrer">공식 메뉴·가격 확인 ↗</a></p>;
  const options = mealOptions(lines);
  return <>{options.length ? options.map((option, i) => <p key={i}>
    {option.dishes[0] || option.title}{option.price && <strong> · {option.price}</strong>}
  </p>) : <p>등록된 {period} 메뉴가 없어요.</p>}</>;
}

export function DiningMap({places, failed, meals, live}: {live: ExhibitStatus | null; meals: MealData; places: Category[]; failed: boolean}) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const selected = halls.find(hall => hall.id === params.get("hall"))?.id ?? "1";
  function select(id: string) {
    setParams(previous => {
      const next = new URLSearchParams(previous);
      next.set("hall", id);
      return next;
    }, {replace:true, preventScrollReset:true});
  }
  const place = places.find(item => item.id === selected);
  const tracked = live && ["1","2"].includes(selected);
  const label = tracked && hallLabel(live,selected,readSensitivity());
  const level = tracked ? label ? exhibitLevels[label] : null : congestionSummary(place?.items ?? [], savedCongestionThresholds());
  const diningZones = zoneEntries(selected, tracked ? [] : place?.items ?? [])
    .filter(entry => /^[1-4]$/.test(entry.symbol));
  return <section className="dining-map" aria-label="충남대 학생회관 지도">
    <div className="dining-map-sheet">
      <img src="/images/cnu-dining-campus.png" width="496" height="434" alt="충남대학교 대덕캠퍼스 도로와 건물 배치"/>
      {halls.map(hall => <button type="button" key={hall.id}
        aria-label={`제${hall.id}학생회관`} aria-pressed={selected === hall.id} title={selected === hall.id ? "상세 혼잡도 보기" : undefined}
        style={{left: (50 + (hall.x - 577800) / (5 * 496) * 100) + "%",
          top: (50 - (hall.y - 797530) / (5 * 434) * 100) + "%"}}
        onClick={() => {
          if (selected === hall.id) navigate(`/category/${hall.id}`);
          else select(hall.id);
        }}><span>{hall.id}</span></button>)}
      <a className="map-credit" href="https://map.kakao.com/?urlX=577800&urlY=797530&urlLevel=4" target="_blank" rel="noreferrer">지도 © Kakao</a>
    </div>
    <div className="dining-map-info">
      <strong>제{selected}학생회관</strong>
      <div className="dining-lunch" aria-live="polite"><small>{diningHours(selected, meals.clock.now).label}</small><CurrentMeal data={meals} id={selected} /></div>
      {(level || tracked) && <HallBadge label={tracked ? label || "측정 대기" : undefined} level={level} />}
      <small>{tracked ? (label ? "최근 수신 공간 평균" : "측정 대기") : level && place ? observationNote(place, failed) : "아직 혼잡도 측정 전이에요."}</small>
      <Link to={`/category/${selected}`}>{level ? "구역별 혼잡도" : "구역 배치 보기"}</Link>
      <div className="dining-zone-links" aria-label="식사구역 바로가기">
        {diningZones.map(zone => <Link key={zone.id} to={`/category/${selected}?zone=${encodeURIComponent(zone.id)}`}>{zone.label}</Link>)}
      </div>
      <Link to={{search:params.toString(),hash:`#hall-menu-${selected}`}} onClick={() => {
        const details = document.getElementById("hall-menu-" + selected) as HTMLDetailsElement | null;
        if (details) { details.open = true; details.scrollIntoView({block: "center"}); }
      }}>전체 식단</Link>
    </div>
  </section>;
}

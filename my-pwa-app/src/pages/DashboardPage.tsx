import { diningHours } from "../features/diningHours";
import { hallLabel, exhibitLevels } from "../features/exhibit/publicStatus";
import { useHallStatus } from "../features/exhibit/useHallStatus";
import { readSensitivity, savedCongestionThresholds } from "../features/status/sensitivity";
import { ZONE_FAVORITES_KEY } from "../features/status/favorites";
import { HallBadge } from "../components/HallBadge";
import { congestionSummary } from "../features/status/zones";
import { useEffect, useState } from "react";
import { useHallMenus } from "../components/HallMenus";
import { mealOptions } from "../features/mealOptions";
import { Link } from "react-router-dom";
import {
  IconChevronRight,
  IconMapPin, IconSoup, IconCalendarEvent, IconClock,
  IconStar,
} from "@tabler/icons-react";
import { fetchCategories, isDemo } from "../features/status/api";
import { useFetch } from "../features/status/useFetch";
import { useSaved } from "../useSaved";
import { formatTime, koreaTime, isLesson, type Lesson } from "../features/timetable/model";

export default function DashboardPage() {
  const { data, loading, error, refetch } = useFetch(fetchCategories);
  const [lessons] = useSaved<Lesson[]>(
    "chacha-lessons",
    [],
    (value) => Array.isArray(value) && value.every(isLesson),
  );
  const [favorites] = useSaved<string[]>(
    ZONE_FAVORITES_KEY,
    [],
    (value) =>
      Array.isArray(value) && value.every((item) => typeof item === "string"),
  );
  const { live, notice } = useHallStatus();
  const meals = useHallMenus();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const update = () => setNow(new Date());
    const timer = window.setInterval(update, 15000);
    document.addEventListener("visibilitychange", update);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", update); };
  }, []);
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    weekday: "short",
  }).format(now);
  const day = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(weekday);
  const todayLessons = lessons
    .filter((lesson) => lesson.day === day)
    .sort((a, b) => a.start - b.start);
  const date = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "long",
    day: "numeric",
    weekday: "long",
  }).format(now);
  const hour = koreaTime(now);
  const next = todayLessons.find(lesson => lesson.end > hour);
  const inClass = !!next && next.start <= hour;
  const published = meals.menu?.date === meals.clock.date ? meals.menu.halls : [];
  const service = ["1", "2", "3", "4"].map(id => diningHours(id, meals.clock.now));
  const openPeriod = service.find(entry => entry.period)?.period;
  const available = published.flatMap(hall => {
    const {period} = diningHours(hall.name.match(/\d+/)?.[0] ?? "", meals.clock.now);
    if (!period) return [];
    const lines = hall.meals.find(meal => meal.period === period)?.lines ?? [];
    const option = mealOptions(lines).find(item => item.price || item.dishes.some(d => !/운영\s*안\s*함|미운영|휴무|미등록/.test(d)));
    return option ? [{ hall, option }] : [];
  });
  const dish = available[0];
  return (
    <section className="dashboard">
      <header className="dashboard-header">
        <span className="wordmark">
          밥길<span>bapgil</span>
        </span>
      </header>
      <div className="dashboard-greeting home-focus">
        <p>{next ? inClass ? "진행 중인 수업" : "다음 수업" : "오늘의 캠퍼스"}</p>
        <h1>{next?.title ?? "오늘은 어디서 먹을까요?"}</h1>
        {next && <span>{formatTime(inClass ? next.end : next.start)}에 {inClass ? "끝나요" : "시작해요"}</span>}
        <IconSoup className="home-bowl" size={48} stroke={1.5} aria-hidden="true" />
      </div>
      <section className="home-agenda" aria-label="오늘 일정 요약">
        <strong>{date}</strong>
        <div><IconClock size={19} aria-hidden="true" />
          <span>{next ? <><b>{next.title}</b><small>{formatTime(next.start)} – {formatTime(next.end)}</small></>
            : todayLessons.length ? "오늘 수업이 모두 끝났어요." : "오늘 등록된 수업이 없어요."}</span>
          {next && <strong>{inClass ? "수업 중" : Math.round((next.start - hour) * 60) + "분 후"}</strong>}
        </div>
      </section>
      <div className="home-tiles">
        <Link to="/timetable">
          <span><IconCalendarEvent size={17} /> 오늘 일정</span>
          <strong>{todayLessons.length}개 수업</strong>
          <small>내 시간표 보기 ›</small>
        </Link>
        <Link to={dish ? "/food#hall-menu-" + dish.hall.name.match(/\d+/)?.[0] : "/food"}>
          <span><IconSoup size={18} /> 오늘 {openPeriod ?? "식사"}</span>
          <strong>{dish ? dish.option.dishes[0] || dish.option.title : !openPeriod ? (service.every(entry => entry.label === service[0].label) ? service[0].label : "현재 배식 시간 외") : meals.error ? "식단 조회 실패" : !meals.menu ? "불러오는 중…" : "공개 메뉴 없음"}</strong>
          <small>{dish ? [dish.hall.name, dish.option.price].filter(Boolean).join(" · ") : "학생회관 식단 보기 ›"}</small>
        </Link>
      </div>
      <div className="dashboard-section-heading">
        <h2>학생회관 혼잡도</h2>
        {live ? <span>{live.mode === "simulation" ? "시뮬레이션" : "ESP32 실측"}</span> : isDemo && <span>예시 데이터</span>}
      </div>
      {notice && <p role="status" className="zone-note">{notice}</p>}
      <div className="dashboard-places">
        {loading && !data && <p role="status">불러오는 중...</p>}
        {error && (
          <p role="alert">
            장소를 불러오지 못했어요.{" "}
            <button className="text-button" onClick={refetch}>
              다시 시도
            </button>
          </p>
        )}
        {data?.map((place) => {
          const tracked = live && ["1","2"].includes(place.id);
          const label = tracked && hallLabel(live,place.id,readSensitivity());
          return (
          <Link to={`/category/${place.id}`} key={place.id}>
            <span className="dashboard-pin">
              <IconMapPin size={20} />
            </span>
            <span>
              <strong>{place.label}</strong>
              <small>{diningHours(place.id, meals.clock.now).label}</small>
            </span>
            <HallBadge label={tracked ? label || "측정 대기" : undefined} level={tracked ? label ? exhibitLevels[label] : null : congestionSummary(place.items, savedCongestionThresholds())} />
            {favorites.some(key => key.startsWith(place.id + ":")) ? (
              <IconStar size={18} className="saved-star" />
            ) : (
              <IconChevronRight size={18} />
            )}
          </Link>
        );})}
      </div>
    </section>
  );
}

import { useLocation } from "react-router-dom";
import { useEffect, useState } from "react";

interface Menu {
  date: string;
  halls: { name: string; link: string | null; meals: { period: string; lines: string[] }[] }[];
}

const koreaClock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
});

function mealClock() {
  const now = new Date();
  const parts = koreaClock.formatToParts(now);
  const part = (key: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === key)!.value;
  return {now, date: [part("year"), part("month"), part("day")].join(".")};
}

export function useMealClock() {
  const [clock, setClock] = useState(mealClock);
  useEffect(() => {
    const update = () => {
      const next = mealClock();
      setClock(old => Math.floor(old.now.getTime() / 60000) === Math.floor(next.now.getTime() / 60000) ? old : next);
    };
    const timer = window.setInterval(update, 15000);
    document.addEventListener("visibilitychange", update);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", update); };
  }, []);
  return clock;
}

export function useHallMenus() {
  const clock = useMealClock();
  const [menu, setMenu] = useState<Menu | null>(null);
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    async function load() {
      try {
        const res = await fetch("/api/food-menu", { signal: controller.signal });
        if (!res.ok) throw Error();
        const result: Menu = await res.json();
        if (!Array.isArray(result.halls)) throw Error();
        if (!controller.signal.aborted) setMenu(result);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt, clock.date]);
  return { menu, error, clock, retry: () => retry(n => n + 1) };
}

export type MealData = ReturnType<typeof useHallMenus>;
export const hallId = (name: string) => name.match(/\d+/)?.[0] ?? "";

export function HallMenus({data, savedIds}: {data: MealData; savedIds?: Set<string>}) {
  const { menu, error, retry } = data;
  const { hash } = useLocation();
  useEffect(() => {
    if (!menu || !/^#hall-menu-[1-4]$/.test(hash)) return;
    const hall = document.getElementById(hash.slice(1)) as HTMLDetailsElement | null;
    if (hall) {
      hall.open = true;
      hall.scrollIntoView({ block: "center" });
      hall.querySelector("summary")?.focus({preventScroll: true});
    }
  }, [hash, menu]);
  return <section className="hall-menus">
    <header><h2>학생회관 식단</h2>{menu && <small>{menu.date}</small>}</header>
    {error ? <p role="alert">식단을 불러오지 못했어요. <button onClick={retry}>다시 시도</button></p>
      : !menu && <p role="status">식단을 불러오는 중…</p>}
    {menu?.halls.filter(hall => !savedIds || savedIds.has(hallId(hall.name))).map(hall => <details key={hall.name} id={"hall-menu-" + hallId(hall.name)}>
      <summary>{hall.name}</summary>
      {hall.link && <a href={hall.link} target="_blank" rel="noreferrer">공식 메뉴운영내역 보기 ↗</a>}
      {hall.meals.map(meal => <div className="hall-meal" key={meal.period}>
        <strong>{meal.period}</strong><span>{meal.lines.join("\n") || "식단 미등록"}</span>
      </div>)}
      {!hall.meals.length && !hall.link && <p>등록된 학생 식단이 없어요.</p>}
    </details>)}
    <a className="meal-menu-link" href="https://mobileadmin.cnu.ac.kr/food/index.jsp" target="_blank" rel="noreferrer">충남대 공식 식단표 ↗</a>
  </section>;
}

import { HallMenus, useHallMenus } from "../components/HallMenus";
import { FoodTabs } from "../components/FoodTabs";
import { useHallStatus } from "../features/exhibit/useHallStatus";
import { exhibitSpace, personalLabel } from "../features/exhibit/publicStatus";
import { readSensitivity, sensitivityKey, sensitivityLabel, validSensitivity } from "../features/status/sensitivity";
import { CongestionSlider } from "../components/CongestionSlider";
import { isEvaluation } from "../evaluation";
import { evaluationTimetable } from "../features/timetable/demo";
import { StackPanel } from "../components/StackPanel";
import { HomeAddressSettings } from "../components/HomeAddressSettings";
import { MorphThemePicker } from "../components/MorphThemePicker";
import {
  lessonConnections,
  koreaTime,
  isLesson,
  formatTime,
  shareIdentifier,
  type Lesson,
} from "../features/timetable/model";
import { parseTimetable } from "../features/timetable/import";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  IconTrash,
  IconLink,
  IconHome,
  IconBackpack,
  IconChevronRight,
  IconPlus,
  IconX,
  IconDownload,
  IconStar,
} from "@tabler/icons-react";
import { CampusMap } from "../components/CampusMap";
import { CommutePlanner } from "../components/CommutePlanner";
import { DiningMap } from "../components/DiningMap";
import { useSaved } from "../useSaved";
import { fetchCategories } from "../features/status/api";
import { useFetch } from "../features/status/useFetch";
import {
  ZONE_FAVORITES_KEY,
  zoneKey,
  isStringArray,
} from "../features/status/favorites";
import { savedCongestionThresholds } from "../features/status/sensitivity";
import { zoneEntries, applyThresholds, zoneLevel, zoneLabels } from "../features/status/zones";

export function BusPage() {
  const [direction, setDirection] = useState<"home" | "school" | null>(null);
  if (!isEvaluation) return <CommutePlanner />;
  return (
    <section>
      <div className="page-heading">
        <h1>버스</h1>
        <p>버스 안내 · 예시 데이터</p>
      </div>
      <div className="commute-card">
        <button
          onClick={() => setDirection("home")}
          aria-pressed={direction === "home"}
        >
          <span className="commute-label">
            <IconHome size={17} />
            집으로
            <IconChevronRight size={16} />
          </span>
          <strong>43분</strong>
          <span className="bus-row">
            <span>
              <i>마을</i> 1
            </span>
            <b>3분</b>
          </span>
          <span className="bus-row muted">
            충대서문<b>33분</b>
          </span>
        </button>
        <button
          onClick={() => setDirection("school")}
          aria-pressed={direction === "school"}
        >
          <span className="commute-label">
            <IconBackpack size={17} />
            학교로
            <IconChevronRight size={16} />
          </span>
          <p className="muted">근처에 있습니다</p>
        </button>
      </div>
      <CampusMap />
      <div className="bus-panel" hidden={!direction}>
        {direction && (
          <div className="route-info">
            <IconBackpack size={30} />
            <h2>
              {direction === "home" ? "집으로 가는 길" : "학교로 가는 길"}
            </h2>
            <p>
              {direction === "home"
                ? "충대서문 → 마을버스 1번 → 목적지"
                : "충남대학교 인근 정류장"}
            </p>
            <p className="muted">
              Figma의 경로 예시입니다.
              <br />
              실시간 도착 정보와 길 안내는 아직 연결되지 않았어요.
            </p>
            <button className="text-button" onClick={() => setDirection(null)}>
              닫기
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

export function FoodPage() {
  const meals = useHallMenus();
  const { live, notice } = useHallStatus();
  const { data, error, loading, refetch } = useFetch(fetchCategories);
  const [favorites] = useSaved<string[]>(
    ZONE_FAVORITES_KEY,
    [],
    isStringArray,
  );
  const [searchParams] = useSearchParams();
  const [onlySaved, setOnlySaved] = useState(searchParams.get("saved") === "1");


  const places = data?.map((place) => ({
    ...place,
    items: applyThresholds(place.items, savedCongestionThresholds()),
  }));

  const savedIds = new Set(favorites.map(key => key.split(":")[0]));
  // 즐겨찾기한 구역을 "어느 장소의 어떤 구역인지"와 함께 모음
  const catalog = [...(places ?? [])];
  for (const id of ["1","2","3","4"]) {
    if (!catalog.some(place => place.id === id)) catalog.push({id,label:"제 " + id + " 학생회관",items:[]});
  }
  const favoriteZones = catalog.flatMap(place => zoneEntries(place.id,place.items)
    .filter(entry => favorites.includes(zoneKey(place.id,entry.id)))
    .map(entry => {
      const tracked = live && ["1","2"].includes(place.id);
      const reading = tracked && live.zones.find(z => z.hall === Number(place.id) && z.space === exhibitSpace(entry.symbol,live.mode));
      const status = tracked ? reading && reading.latest ? personalLabel(reading.latest,readSensitivity()) + (reading.delayed ? " · 갱신 지연" : "") : "측정 정보 없음"
        : zoneLabels[zoneLevel(entry.item)];
      return {place,entry,status};
    }));

  return (
    <section>
      <div className="page-heading">
        <h1>오늘, 어디서 먹을까요?</h1>
      </div>
      <FoodTabs saved={onlySaved} onSelect={setOnlySaved} />
      <div role="tabpanel" id="food-results" aria-labelledby={onlySaved ? "food-saved" : "food-all"}>
      {loading && !data && <p role="status">불러오는 중...</p>}
      {error && (
        <p role="alert">
          정보를 불러오지 못했어요. <button onClick={refetch}>다시 시도</button>
        </p>
      )}
      {notice && <p role="status" className="zone-note">{notice}</p>}
      <div className="place-list">
        {onlySaved
          ? favoriteZones.map(({ place, entry, status }) => {
              return (
                <Link
                  to={`/category/${place.id}?zone=${encodeURIComponent(entry.id)}`}
                  className="place-card"
                  key={zoneKey(place.id, entry.id)}
                >
                  <IconStar />
                  <span>
                    <strong>{entry.label}</strong>
                    <small>
                      {place.label} · {status}
                    </small>
                  </span>
                  <IconChevronRight size={20} />
                </Link>
              );
            })
          : <DiningMap live={live} meals={meals} places={places ?? []} failed={!!error} />}
      </div>
      {onlySaved && savedIds.size === 0 && (
        <p className="empty">
          즐겨찾는 구역이 비어 있어요.
          <br />
          혼잡도 화면에서 구역을 선택한 뒤 별을 눌러 추가하세요.
        </p>
      )}
      {(!onlySaved || savedIds.size > 0) && <HallMenus data={meals} savedIds={onlySaved ? savedIds : undefined} />}
      </div>
    </section>
  );
}

const days = ["월", "화", "수", "목", "금", "토", "일"];
export function TimetablePage() {
  const [now, setNow] = useState(() => koreaTime(new Date()));
  useEffect(() => {
    const update = () => setNow(koreaTime(new Date()));
    const timer = window.setInterval(update, 15000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  const [lessons, save, saveError] = useSaved<Lesson[]>(
    "chacha-lessons",
    [],
    (v) => Array.isArray(v) && v.every(isLesson),
  );
  const [importOpen, setImportOpen] = useState(false);
  const subjectTitles = [...new Set(lessons.map((l) => l.title.trim()))].sort();
  const [link, setLink] = useState("");
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const [preview, setPreview] = useState<ReturnType<
    typeof parseTimetable
  > | null>(null);
  const [untimed, saveUntimed, untimedError] = useSaved<string[]>(
    "chacha-untimed",
    [],
    (v) => Array.isArray(v) && v.every((x) => typeof x === "string"),
  );
  const firstHour = Math.min(
    8,
    Math.floor(now),
    ...lessons.map((l) => Math.floor(l.start)),
  );
  const dayCount = lessons.some((l) => l.day > 4) ? 7 : 5;
  const [editing, setEditing] = useState<Lesson | null>(null);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (editing) dialog.current?.showModal();
  }, [editing?.id]);
  return (
    <section>
      <div className="timetable-title">
        <h1>내 시간표</h1>
        <div className="timetable-actions">
          {(lessons.length > 0 || untimed.length > 0) && <button type="button" className="round" disabled={importing} title="시간표 전체 삭제" aria-label="시간표 전체 삭제" onClick={() => {
            if (!window.confirm("이 기기에 저장한 모든 수업을 삭제할까요? 시간 미지정 수업도 삭제됩니다.")) return;
            if (!saveUntimed([])) return;
            if (!save([])) { saveUntimed(untimed); return; }
            setPreview(null); setLink(""); setImportOpen(false); setImportError("");
          }}><IconTrash size={21} /></button>}
          <button
            className="round"
            aria-label="시간표 링크 가져오기"
            title="시간표 링크 가져오기"
            aria-expanded={importOpen}
            aria-controls="timetable-import"
            onClick={() => setImportOpen(!importOpen)}
          >
            <IconLink size={23} />
          </button>
          <button
            className="round"
            aria-label="수업 추가"
            onClick={() => {
              setEditing({
                id: crypto.randomUUID(),
                title: "",
                day: 0,
                start: 9,
                end: 10,
              });
              setError("");
            }}
          >
            <IconPlus size={27} />
          </button>
        </div>
      </div>
      <p className="eyebrow">
        {lessons.length
          ? "이 기기에 저장된 시간표"
          : "등록된 수업 없음 · + 버튼으로 수업 추가"}
      </p>
      <div id="timetable-import" hidden={!importOpen}>
        {isEvaluation ? <div className="notice">
          <h2>시간표 가져오기 체험</h2>
          <p>실제 에브리타임에 연결하지 않습니다. 개인 링크 대신 가상 수업 3개로 미리보기와 저장을 체험하세요.</p>
          <button className="primary" onClick={() => { setImportError(""); setPreview(evaluationTimetable); }}>예시 시간표 불러오기</button>
        </div> : (
        <form
          className="profile-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setImportError("");
            setPreview(null);
            try {
              shareIdentifier(link);
              setImporting(true);
              const response = await fetch("/api/everytime", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ url: link.trim() }),
                signal: AbortSignal.timeout(15000),
              });
              if (
                !response.headers
                  .get("content-type")
                  ?.includes("application/json")
              )
                throw new Error("시간표 연동 서버가 연결되지 않았어요.");
              const data = await response.json();
              if (!response.ok)
                throw new Error(data.error || "시간표를 가져오지 못했어요.");
              if (typeof data.xml !== "string")
                throw new Error("잘못된 서버 응답입니다.");
              setPreview(parseTimetable(data.xml));
            } catch (error) {
              setImportError(
                error instanceof Error
                  ? error.message
                  : "시간표를 가져오지 못했어요.",
              );
            } finally {
              setImporting(false);
            }
          }}
        >
          <label>
            에브리타임 시간표 링크
            <input
              type="url"
              required
              value={link}
              onChange={(e) => {
                setLink(e.target.value);
                setPreview(null);
              }}
              placeholder="https://everytime.kr/@…"
              disabled={importing}
            />
          </label>
          <button className="primary" disabled={importing}>
            {importing ? "불러오는 중…" : "링크로 불러오기"}
          </button>
          <small>
            공개 시간표를 가져와 이 기기에 저장합니다. 자동 갱신되지 않아요.
          </small>
        </form>
        )}
        {importError && <p role="alert">{importError}</p>}
        {preview && (
          <div className="notice">
            <h2>가져올 시간표 확인</h2>
            <ul>
              {preview.lessons.map((l) => (
                <li key={l.id}>
                  {days[l.day]} {formatTime(l.start)}–{formatTime(l.end)} ·{" "}
                  {l.title}
                </li>
              ))}
              {preview.untimed.map((name, i) => (
                <li key={i}>시간 미지정 · {name}</li>
              ))}
            </ul>
            <p>
              저장하면 기존 수업 {lessons.length}개와 시간 미지정 수업{" "}
              {untimed.length}개를 교체합니다.
            </p>
            <button
              className="primary"
              onClick={() => {
                const old = untimed;
                if (!saveUntimed(preview.untimed)) {
                  setImportError("저장 공간을 확인해 주세요.");
                  return;
                }
                if (save(preview.lessons)) {
                  setPreview(null);
                  setImportOpen(false);
                } else saveUntimed(old);
              }}
            >
              확인 후 시간표 교체
            </button>
            <button className="text-button" onClick={() => setPreview(null)}>
              취소
            </button>
          </div>
        )}
      </div>
      {untimed.length > 0 && (
        <p className="notice">시간 미지정: {untimed.join(", ")}</p>
      )}
      <div
        className="timetable"
        role="region"
        aria-label="주간 시간표"
        tabIndex={0}
        style={
          {
            "--timetable-width": `${42 + dayCount * 58}px`,
          } as React.CSSProperties
        }
      >
        <div
          className="weekdays"
          style={{ gridTemplateColumns: `42px repeat(${dayCount}, 1fr)` }}
        >
          <span />
          {days.slice(0, dayCount).map((day) => (
            <b key={day}>{day}</b>
          ))}
        </div>
        <div className="calendar-body">
          <div className="hours">
            {Array.from({ length: (24 - firstHour) * 2 }, (_, i) => (
              <span key={i}>{formatTime(firstHour + i / 2)}</span>
            ))}
          </div>
          <div
            className="calendar-grid"
            style={{ height: (24 - firstHour) * 60 }}
          >
            {now >= firstHour && now < 24 && (
              <div
                className="current-time-line"
                style={{ top: (now - firstHour) * 60 }}
                aria-label={`현재 한국시간 ${formatTime(now)}`}
              >
                <span>{formatTime(now)}</span>
              </div>
            )}
            {lessons.map((lesson) => (
              <button
                className="lesson"
                key={lesson.id}
                style={{
                  backgroundColor: `color-mix(in srgb, var(--ink) ${8 + (subjectTitles.indexOf(lesson.title.trim()) % 7) * 3}%, var(--surface))`,
                  borderColor: "var(--line)",
                  left: `${(lesson.day * 100) / dayCount}%`,
                  width: `${100 / dayCount}%`,
                  top: (lesson.start - firstHour) * 60,
                  height: (lesson.end - lesson.start) * 60,
                }}
                onClick={() => {
                  setEditing(lesson);
                  setError("");
                }}
              >
                <strong>{lesson.title}</strong>
                <small>
                  {formatTime(lesson.start)}–{formatTime(lesson.end)}
                </small>
              </button>
            ))}
            {lessonConnections(lessons).map((join) => (
              <span
                key={join.id}
                className="lesson-connection"
                aria-hidden="true"
                style={{
                  left: `calc(${(join.day * 100) / dayCount}% - 1px)`,
                  top: (join.start - firstHour) * 60 + 1,
                  height: (join.end - join.start) * 60 - 2,
                  backgroundColor: `color-mix(in srgb, var(--ink) ${8 + (subjectTitles.indexOf(join.title) % 7) * 3}%, var(--surface))`,
                }}
              />
            ))}
          </div>
        </div>
      </div>
      {(saveError || untimedError) && <p role="alert">{saveError || untimedError}</p>}
      {editing && (
        <dialog
          ref={dialog}
          className="sheet"
          aria-labelledby="lesson-title"
          onCancel={() => setEditing(null)}
        >
          <div className="sheet-heading">
            <h2 id="lesson-title">수업 편집</h2>
            <button
              className="round"
              aria-label="닫기"
              onClick={() => setEditing(null)}
            >
              <IconX />
            </button>
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!isLesson(editing) || !editing.title.trim()) {
                setError("수업명과 올바른 시작·종료 시간을 입력해 주세요.");
                return;
              }
              if (
                lessons.some(
                  (l) =>
                    l.id !== editing.id &&
                    l.day === editing.day &&
                    l.start < editing.end &&
                    editing.start < l.end,
                )
              ) {
                setError("같은 시간에 이미 수업이 있어요.");
                return;
              }
              if (
                save([
                  ...lessons.filter((l) => l.id !== editing.id),
                  { ...editing, title: editing.title.trim() },
                ])
              )
                setEditing(null);
            }}
          >
            <label>
              수업명
              <input
                required
                maxLength={40}
                autoFocus
                value={editing.title}
                onChange={(e) =>
                  setEditing({ ...editing, title: e.target.value })
                }
              />
            </label>
            <label>
              요일
              <select
                value={editing.day}
                onChange={(e) =>
                  setEditing({ ...editing, day: Number(e.target.value) })
                }
              >
                {days.map((day, i) => (
                  <option key={day} value={i}>
                    {day}요일
                  </option>
                ))}
              </select>
            </label>
            <div className="form-row">
              <label>
                시작 시간
                <input
                  type="time"
                  step="1800"
                  min="00:00"
                  max="23:30"
                  required
                  value={formatTime(editing.start)}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      start: e.target.value
                        .split(":")
                        .reduce((h, v, i) => h + Number(v) / (i ? 60 : 1), 0),
                    })
                  }
                />
              </label>
              <label>
                종료 시간
                <input
                  type="time"
                  step="1800"
                  min="00:30"
                  max="23:59"
                  required
                  value={formatTime(editing.end)}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      end: e.target.value
                        .split(":")
                        .reduce((h, v, i) => h + Number(v) / (i ? 60 : 1), 0),
                    })
                  }
                />
              </label>
            </div>
            {(error || saveError) && (
              <p role="alert" className="error">
                {error || saveError}
              </p>
            )}
            <button className="primary" type="submit">
              저장
            </button>
            {lessons.some((l) => l.id === editing.id) && (
              <button
                className="text-button"
                type="button"
                onClick={() => {
                  if (save(lessons.filter((l) => l.id !== editing.id)))
                    setEditing(null);
                }}
              >
                이 수업 삭제
              </button>
            )}
          </form>
        </dialog>
      )}
    </section>
  );
}

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};

type Profile = { name: string; department: string };

function formatDepartment(text: string) {
  return text.replace(/^(\d+)(?:\s*·\s*|\s+|(?=\p{Script=Hangul}))/u, "$1 · ");
}

function savedDepartment(text: string) {
  return formatDepartment(text.trim()).trim().replace(/^(\d+) ·$/, "$1");
}

function ProfileFields({ profile, save, error }: {
  profile: Profile;
  save: (next: Profile) => boolean;
  error: string;
}) {
  const [name, setName] = useState(profile.name);
  const [department, setDepartment] = useState(() => savedDepartment(profile.department));
  const departmentInput = useRef<HTMLInputElement>(null);
  const composing = useRef(false);
  const caret = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (caret.current !== null) departmentInput.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [department]);
  function editDepartment(input: HTMLInputElement, deleting = false) {
    const raw = input.value;
    let next = raw;
    if (!composing.current) {
      if (deleting && /^\d+ · $/.test(department) && /^\d+[ ·]*$/.test(raw)) next = raw.trim().replace(/ *·$/, "");
      else if (!deleting) next = formatDepartment(raw);
    }
    if (raw !== next) caret.current = Math.max(0, (input.selectionStart ?? raw.length) + next.length - raw.length);
    setDepartment(next);
    setSaved(false);
  }
  const [saved, setSaved] = useState(false);
  const dirty = name.trim() !== profile.name || savedDepartment(department) !== profile.department;
  return (
    <form className="profile-fields" onSubmit={event => {
      event.preventDefault();
      const next = { name: name.trim(), department: savedDepartment(department) };
      if (next.name && save(next)) {
        setName(next.name);
        setDepartment(next.department);
        setSaved(true);
      }
    }}>
      <label>이름<input id="settings-profile-name" required maxLength={30} value={name}
        onChange={event => { setName(event.target.value); setSaved(false); }} /></label>
      <label>학번 · 학과<input ref={departmentInput} maxLength={60} value={department} placeholder="선택 입력"
        onCompositionStart={() => { composing.current = true; }}
        onCompositionEnd={event => { composing.current = false; editDepartment(event.currentTarget); }}
        onChange={event => editDepartment(event.currentTarget, (event.nativeEvent as InputEvent).inputType?.startsWith("delete"))} /></label>
      <div className="profile-actions">
        <span role="status">{saved && "저장했어요"}</span>
        <button disabled={!dirty || !name.trim()}>저장</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
export function MenuPage({
  theme,
  onThemeChange,
  themeError,
}: {
  theme: "light" | "dark";
  onThemeChange: (theme: "light" | "dark") => boolean;
  themeError: string;
}) {
  const [params] = useSearchParams();
  const [stored, saveSensitivity, sensitivityError] = useSaved(sensitivityKey, 50, validSensitivity);
  const sensitivity = stored;
  const [profile, save, saveError] = useSaved(
    "chacha-profile",
    { name: isEvaluation ? "체험 참여자" : "사용자", department: isEvaluation ? "밥길 형성평가" : "" },
    (v) =>
      !!v &&
      typeof v === "object" &&
      typeof (v as { name: unknown }).name === "string" &&
      typeof (v as { department: unknown }).department === "string",
  );
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [installHelp, setInstallHelp] = useState(false);
  useEffect(() => {
    const handle = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPrompt);
    };
    window.addEventListener("beforeinstallprompt", handle);
    return () => window.removeEventListener("beforeinstallprompt", handle);
  }, []);
  return (
    <section>
      <div className="profile">
        <div className="avatar" aria-hidden="true" />
        <div>
          <h1>{profile.name}</h1>
          <p>{profile.department}</p>
        </div>

      </div>
      <StackPanel
        root="settings"
        initialPage={params.get("settings")==="home" ? "home" : undefined}
        pages={{
          settings: {
            title: "설정",
            sections: [
              {
                rows: [
                  {
                    id: "profile",
                    label: "프로필",
                    detail: profile.name,
                    to: "profile",
                  },
                  { id: "sensitivity", label: "혼잡도 기준", detail: "(" + sensitivityLabel(sensitivity) + ")", to: "sensitivity" },
                  { id: "home", label: "집 주소", to: "home" },
                  {
                    id: "appearance",
                    label: "화면 모드",
                    detail: theme === "light" ? "라이트" : "다크",
                    to: "appearance",
                  },
                ],
              },
            ],
          },
          sensitivity: {
            title: "혼잡도 기준",
            sections: [{ rows: [{ id: "slider", label: "", trailing: <CongestionSlider saved={sensitivity} save={saveSensitivity} error={sensitivityError} /> }] }],
          },
          home: {
            title: "집 주소",
            sections: [{ rows: [{ id: "home-address", label: "", trailing: <HomeAddressSettings /> }] }],
          },
          profile: {
            title: "프로필",
            sections: [
              {
                rows: [{
                  id: "profile-fields", label: "",
                  trailing: <ProfileFields profile={profile} save={save} error={saveError} />,
                }],
                footer: "프로필은 이 기기에 저장됩니다.",
              },
            ],
          },
          appearance: {
            title: "화면 모드",
            sections: [
              {
                rows: [
                  {
                    id: "theme",
                    label: "",
                    trailing: (
                      <div className="stack-theme">
                        <MorphThemePicker
                          theme={theme}
                          onChange={onThemeChange}
                        />
                      </div>
                    ),
                  },
                ],
                footer:
                  themeError ||
                  "화면 모드는 이 기기에 저장됩니다. 뒤로 버튼이나 오른쪽 스와이프로 설정 목록으로 돌아가세요.",
              },
            ],
          },
        }}
      />

      <button
        className="menu-row"
        onClick={async () => {
          if (prompt) {
            try {
              await prompt.prompt();
              await prompt.userChoice;
              setPrompt(null);
            } catch {
              setInstallHelp(true);
            }
          } else setInstallHelp(!installHelp);
        }}
      >
        <IconDownload size={22} />
        <span>홈 화면에 추가</span>
        <IconChevronRight size={18} />
      </button>
      {installHelp && (
        <p className="notice">
          iPhone: Safari의 공유 → 홈 화면에 추가.
          <br />
          Android: 브라우저 메뉴 → 앱 설치 / 홈 화면에 추가.
          <br />
          이미 설치했다면 홈 화면에서 실행해 주세요.
        </p>
      )}
      <Link className="menu-row" to="/food/places?saved=1">
        <IconStar size={22} />
        <span>즐겨찾는 식사 공간</span>
        <IconChevronRight size={18} />
      </Link>
      <p className="app-info">
        밥길 <span>bapgil</span>
        <br />
        충남대학교 · 어드벤처디자인 5조
      </p>
    </section>
  );
}

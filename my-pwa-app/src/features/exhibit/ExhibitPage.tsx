import {exhibitSpace, exhibitLevels} from "./publicStatus";
import { useEffect, useRef, useState } from "react";
import { FloorPlan } from "../../components/FloorPlan";
import { floorPlans, zoneSymbol, zoneName } from "../status/zones";
import "./exhibit.css";

type Label = "여유" | "보통" | "혼잡";
type Neighbor = {
  xy: number[];
  id: string;
  label: Label;
  vector: number[];
  z: number[];
  distance: number;
};
type Result = {
  vector: number[];
  z: number[];
  k: number;
  label: Label;
  votes: Record<Label, number>;
  ratios: Record<Label, number>;
  nearest: Neighbor[];
  xy: number[];
  ms: number;
  at: number;
  t: number;
  meanH: number;
  neighborH: { id: string; H: number }[];
};
type Zone = {
  id: string;
  hall: number;
  space: string;
  delayed: boolean;
  connected: boolean;
  latest?: { t: number; at: number; label: Label };
  raw?: {
    receiverId: string;
    windowStart: number;
    durationSec: number;
    R: number;
    M: number;
    H: number;
  };
  result?: Result;
  plot: { xy: number[]; label: Label }[];
  history: { t: number; vector: number[] }[];
  mean: number[];
  sd: number[];
};
type Status = {
  mode: string;
  running: boolean;
  serverTime: number;
  interval: number;
  zones: Zone[];
  k: number;
  step: number;
  next: number | null;
  referenceSize: number;
  received: number;
  classified: number;
  lastReceived: number;
  sessions: number;
  source: string;
  panelViews: number;
  adminLogins: number;
  publicUrl: string;
  offline: Record<string, boolean>;
  bias: Record<string, number>;
  logs: { at: number; msg: string }[];
};
const labels: Label[] = ["여유", "보통", "혼잡"];
const features = ["R · 회/초", "M · dBm", "H · 비율", "ΔH · 차이"];
const colors: Record<Label, string> = {
  여유: "#138879",
  보통: "#c07b09",
  혼잡: "#db494b",
};

const when = (v?: number) =>
  v
    ? new Date(v).toLocaleTimeString("ko-KR", {
        timeZone: "Asia/Seoul",
        hour12: false,
      })
    : "—";
const name = (z: Zone) =>
  z.hall +
  "학 " +
  (z.space === "kiosk" ? "키오스크" : z.space === "serving" ? "배식" : "식사");
const fmt = (v: number) => Number(v.toFixed(3)).toString();
const list = (v: number[]) => v.map(fmt).join(" / ");


export default function ExhibitPage({panel = false}: {panel?: boolean}) {
  const title = panel ? "시연 패널" : "운영 관리자";
  const endpoint = "/api/exhibit/";
  const [stream, setStream] = useState("simulation");
  const controls = endpoint + (stream === "simulation" ? "simulation-control" : "control");
  const [key, setKey] = useState(""),
    [input, setInput] = useState("");
  const [data, setData] = useState<Status | null>(null),
    [error, setError] = useState(""),
    [revision, refresh] = useState(0);
  const [zoneId, setZone] = useState("1-serving"),
    [selected, select] = useState<string | null>(null);
  const access = useRef<HTMLDialogElement>(null);
  const presentation = useRef<HTMLElement>(null);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!panel || !key) return;
    const sync = () => setNativeFullscreen(!!presentation.current && document.fullscreenElement === presentation.current);
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("keydown", escape);
      setNativeFullscreen(false);
      setExpanded(false);
    };
  }, [panel, key]);
  async function toggleFullscreen() {
    if (expanded) return setExpanded(false);
    if (document.fullscreenElement) {
      try { await document.exitFullscreen(); }
      catch { setActionError("전체화면을 종료하려면 Esc를 누르세요."); }
      return;
    }
    const element = presentation.current;
    if (!element) return;
    if (document.fullscreenEnabled && element.requestFullscreen) {
      try { await element.requestFullscreen(); return; }
      catch { /* Use the full browser viewport when native presentation is unavailable. */ }
    }
    setExpanded(true);
  }
  const [working, work] = useState(false),
    [qr, setQr] = useState("");
  const [actionError, setActionError] = useState("");
  useEffect(() => {
    setData(null);
    setError("");
    setQr("");
  }, [key]);
  useEffect(() => {
    if (!key) return;
    let active = true,
      timer: ReturnType<typeof setTimeout>;
    const abort = new AbortController();
    async function poll() {
      try {
        const headers = {authorization:"Bearer "+key};
        const r = await fetch(endpoint + (panel ? "panel" : stream === "simulation" ? "admin-simulation" : "admin"), {
          headers,
          signal: abort.signal,
          cache: "no-store",
        });
        if (r.status === 401 && active) {
          setKey("");
          setActionError("관리자 키를 확인하세요.");
          return;
        }
        if (!r.ok) throw Error();
        const next: Status = await r.json();
        if (!next.zones) throw Error();
        if (active) {
          setData(next);
          setError("");
        }
      } catch {
        if (active) setError("서버 연결 지연 · 마지막 수신 결과를 표시합니다.");
      }
      if (active) timer = setTimeout(poll, 2000);
    }
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
      abort.abort();
    };
  }, [key, revision, panel, stream]);
  useEffect(() => {
    if (!key || !data?.publicUrl) return;
    let active = true,
      url = "";
    fetch(endpoint + (panel ? "panel-qr" : "qr"), { headers: { authorization: "Bearer " + key } })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const blob = await r.blob();
        if (active) {
          url = URL.createObjectURL(blob);
          setQr(url);
        }
      })
      .catch(() => {
        if (active) setActionError("QR 이미지를 불러오지 못했습니다.");
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [key, data?.publicUrl, panel]);
  async function control(action: string, value?: unknown, id?: string) {
    work(true);
    setActionError("");
    try {
      const r = await fetch(action === "source" ? endpoint + "control" : controls, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer " + key,
        },
        body: JSON.stringify({ action, value, id }),
      });
      if (!r.ok) throw Error((await r.json()).error);
      if (action === "bias") {
        const tick = await fetch(controls, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: "Bearer " + key,
          },
          body: JSON.stringify({ action: "tick" }),
        });
        if (!tick.ok)
          throw Error("부하를 변경했습니다. 다음 구간에서 반영됩니다.");
      }
      refresh((n) => n + 1);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "제어 요청 실패");
    } finally {
      work(false);
    }
  }
  if (!key)
    return (
      <section className="exhibit">
        <h1>밥길 {title}</h1>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (working) return;
            work(true);
            setActionError("");
            try {
              const response = await fetch(endpoint + (panel ? "panel-login" : "admin-login"), {
                method: "POST", headers: {authorization: "Bearer " + input.trim()}
              });
              if (!response.ok) throw Error(response.status === 401 ? title + " 키를 확인하세요." : "서버 연결을 확인하세요.");
              setKey(input.trim());
              setInput("");
            } catch (error) {
              setActionError(error instanceof Error ? error.message : "로그인 실패");
            } finally {
              work(false);
            }
          }}
        >
          <label>
            {title} 키
            <input
              type="password"
              required
              autoComplete="current-password"
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
          </label>
          <button disabled={working}>{title} 열기</button>
        </form>
        {actionError && <p role="alert">{actionError}</p>}
      </section>
    );
  const zone = data?.zones.find((z) => z.id === zoneId) ?? data?.zones[0];
  return (
    <section ref={presentation} data-expanded={expanded || undefined} className={panel ? "exhibit monitor presentation" : "exhibit monitor"}>
      <header>
        <span>
          밥길 ·{" "}
          {data?.mode === "device"
            ? "ESP32 실측"
            : data
              ? "시뮬레이션"
              : "전시"}
        </span>
        <h1>
          {title} · AI Classification Monitor
        </h1>
        <div className="monitor-actions">
        {panel && <button type="button" aria-pressed={nativeFullscreen || expanded} onClick={toggleFullscreen}>
          {nativeFullscreen || expanded ? "전체화면 종료" : "전체화면"}
        </button>}
        {!panel && <button className="monitor-access" onClick={()=>access.current?.showModal()}>QR · 로그</button>}
        <button className="monitor-exit" onClick={()=>setKey("")}>관제 닫기</button>
        </div>
        {data && (
          <p>
            {data.mode === "device" ? "ESP32-C3 관측" : "시뮬레이션 측정값"} ·
            합성 참조 벡터로 분류한 BLE 신호 혼잡도입니다.
            {data.mode === "simulation" &&
              !data.running &&
              " 모의 측정 일시 정지."}
          </p>
        )}
      </header>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p role="status">서버 연결 중…</p>}
      {actionError && <p role="alert">{actionError}</p>}
      {data && zone && (
          <>
            {[1, 2].map((hall) => {
            const order = ["kiosk", "serving", "dining"];
            const group = data.zones.filter((z) => z.hall === hall).sort((a,b) => order.indexOf(a.space) - order.indexOf(b.space));
            const plan = floorPlans[String(hall)];
            const entries = plan.zones.map((raw) => {
              const symbol = zoneSymbol(plan.id, raw.id);
              const space = exhibitSpace(symbol, data.mode);
              const z = group.find((z) => z.space === space);
              return {
                id: plan.id + "-" + raw.id,
                symbol,
                label: zoneName(symbol, plan.id),
                level: z?.latest ? exhibitLevels[z.latest.label] : "unknown",
                statusLabel: z?.latest
                  ? z.latest.label + (z.delayed ? " · 갱신 지연" : "")
                  : space
                    ? "측정 대기"
                    : "측정 대상 외",
                availability: { open: null },
              };
            });
            const entry = entries.find((e) => e.id === selected);
            return (
              <article className={"monitor-hall hall-"+hall} key={hall}>
                <h2>제{hall}학생회관</h2>
                <div className="exhibit-zones">
                  {group.map((z) => (
                    <div key={z.id}>
                      <small>
                        {z.space === "kiosk"
                          ? "키오스크"
                          : z.space === "serving"
                            ? "배식 공간"
                            : "식사 공간"}
                      </small>
                      <strong
                        style={{ color: z.latest && colors[z.latest.label] }}
                      >
                        {z.latest?.label ?? "측정 대기"}
                      </strong>
                      <small>
                        {z.delayed && z.latest ? "갱신 지연 · " : ""}
                        {when(z.latest?.at)}
                      </small>
                    </div>
                  ))}
                </div>
                <FloorPlan
                  plan={plan}
                  entries={entries}
                  selected={selected}
                  onSelect={key => {
                    select(key);
                    const symbol = entries.find(e=>e.id===key)?.symbol;
                    const z = group.find(z=>symbol && z.space===exhibitSpace(symbol,data.mode));
                    if(z)setZone(z.id);
                  }}
                />
                {entry && (
                  <p role="status">
                    {entry.label} · {entry.statusLabel}
                  </p>
                )}
              </article>
            );
          })}
            {!panel && <>
            <article className="monitor-stats">
              <h2>시스템 현황</h2>
              <dl>
                {Object.entries({
                  서버: error ? "연결 지연" : "연결됨",
                  수신점:
                    data.zones.filter((z) => z.connected).length +
                    " / " +
                    data.zones.length,
                  "관람 세션": data.sessions,
                  ...(!panel && {"패널 열람 수":data.panelViews, "관리자 로그인 횟수":data.adminLogins}),
                  "참조 벡터": data.referenceSize,
                  "수신 / 분류": data.received + " / " + data.classified,
                  "마지막 수신": when(data.lastReceived),
                  "다음 구간 예정": data.next
                    ? Math.max(
                        0,
                        Math.ceil((data.next - data.serverTime) / 1000),
                      ) + "초"
                    : data.mode === "device"
                      ? "기기 전송 대기"
                      : "정지",
                  "시연 경과": data.step + "분",
                  ...(data.mode === "simulation" && {
                    "유입 패턴":
                      Math.floor(Math.max(0, data.step - 1) / 120) % 2 === 0
                        ? "초반 집중"
                        : "두 차례 유입",
                  }),
                  "분류 시간": zone.result ? fmt(zone.result.ms) + " ms" : "—",
                }).map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            </article>
            <article className="monitor-controls">
              <h2>{stream === "simulation" ? "시연 제어" : "실측 관리"}</h2>
              <label>관리할 데이터
                <select value={stream} disabled={working} onChange={e=>{
                  setData(null); select(null); setActionError(""); setStream(e.target.value);
                }}>
                  <option value="simulation">시연 데이터</option>
                  <option value="device">ESP32 실측</option>
                </select>
              </label>
              <fieldset disabled={working}>
                {!panel && <label>관람객 화면에 표시할 데이터
                  <select value={data.source} onChange={e=>control("source",e.target.value)}>
                    <option value="simulation">시연 데이터</option>
                    <option value="device">ESP32 실측</option>
                  </select>
                </label>}
                <label>
                  최근접 이웃 k
                  <select
                    value={data.k}
                    onChange={(e) => control("k", Number(e.target.value))}
                  >
                    {Array.from({ length: 31 }, (_, i) => (
                      <option key={i}>{i + 1}</option>
                    ))}
                  </select>
                </label>
                {data.mode === "simulation" && (
                  <>
                    <label>
                      생성 간격
                      <select
                        value={data.interval}
                        onChange={(e) =>
                          control("interval", Number(e.target.value))
                        }
                      >
                        {[1, 5, 10, 30, 60, 120].map((n) => (
                          <option key={n} value={n}>
                            {n}초
                          </option>
                        ))}
                      </select>
                    </label>
                    <div>
                      <button
                        onClick={() => control(data.running ? "stop" : "start")}
                      >
                        {data.running ? "중지" : "시작"}
                      </button>
                      <button onClick={() => control("tick")}>즉시 생성</button>
                    </div>
                  </>
                )}
                {data.mode === "simulation" && <button
                  onClick={() => {
                    if (window.confirm("현재 회차를 마치고 초기화할까요?"))
                      void control("reset");
                  }}
                >
                  새 회차로 초기화
                </button>}
              </fieldset>
            </article>
            <article className="monitor-analysis">
              <h2>수신점 분석</h2>
              <label>
                구역
                <select
                  value={zone.id}
                  onChange={(e) => setZone(e.target.value)}
                >
                  {data.zones.map((z) => (
                    <option value={z.id} key={z.id}>
                      {name(z)}
                    </option>
                  ))}
                </select>
              </label>
              {data.mode === "simulation" && (
                <fieldset disabled={working}>
                  <div>
                    <button
                      onClick={() =>
                        control(
                          "bias",
                          Math.max(-1, (data.bias[zone.id] || 0) - 0.35),
                          zone.id,
                        )
                      }
                    >
                      혼잡 감소
                    </button>
                    <button
                      onClick={() =>
                        control(
                          "bias",
                          Math.min(1, (data.bias[zone.id] || 0) + 0.35),
                          zone.id,
                        )
                      }
                    >
                      혼잡 증가
                    </button>
                    <button
                      onClick={() =>
                        control("offline", !data.offline[zone.id], zone.id)
                      }
                    >
                      {data.offline[zone.id] ? "연결 복구" : "연결 끊김"}
                    </button>
                  </div>
                </fieldset>
              )}
              <p>
                {zone.delayed ? "새 구간 대기 또는 수신 지연" : "정상 수신"} ·
                최근 분류 {when(zone.latest?.t)}
              </p>
              {zone.result && <p className="monitor-votes"><strong style={{color:colors[zone.result.label]}}>{zone.result.label}</strong> · {labels.map(l=>l+" "+zone.result!.votes[l]+"표").join(" / ")}</p>}

            </article>
            </>}
            {panel ? (
              qr && <a className="presentation-qr" href={data.publicUrl}>
                <img src={qr} width="160" height="160" alt="밥길 메인 페이지 열기 QR 코드" />
              </a>
            ) : <dialog ref={access} className="monitor-detail">
              <button onClick={()=>access.current?.close()}>닫기</button>
              <div className="monitor-qr">
                <h2>관람객 접속</h2>
                {qr && <a href={data.publicUrl}><img src={qr} width="160" height="160" alt="밥길 메인 페이지 열기 QR 코드" /></a>}
              </div>
              <div className="monitor-logs">
              <h2>수신·오류 로그</h2>
              {data.logs.map((l, i) => (
                <p key={i}>
                  {when(l.at)} · {l.msg}
                </p>
              ))}
            </div></dialog>}
            <KnnView key={zone.id} zone={zone} />
            <article className="monitor-pipeline">
              <h2>{name(zone)} 분류 과정</h2>
              <div className="pipeline-columns">
                <section><h3>최근 수신 JSON</h3>
                  {zone.raw ? <pre>{JSON.stringify(zone.raw,null,2)}</pre> : <p>수신 대기 중</p>}
                  {zone.result && zone.raw?.windowStart !== zone.result.t && <small>아래 계산은 마지막으로 분류된 {when(zone.result.t)} 구간 기준입니다.</small>}
                </section>
                {zone.result ? <Analysis key={zone.id} zone={zone}/> : <p>같은 구간의 인접 측정값이 모이면 ΔH, 표준화 값, 이웃 거리가 표시됩니다.</p>}
              </div>
            </article>
          </>
        )}
    </section>
  );
}

function Analysis({ zone }: { zone: Zone }) {
  const r = zone.result!;
  return (
    <>
      <section>
      <h3>인접 수신점과 ΔH</h3>
      <p>
        {r.neighborH.map((n) => n.id + " H " + fmt(n.H)).join(", ")} · ΔH ={" "}
        {fmt(r.vector[2])} − {fmt(r.meanH)} = {fmt(r.vector[3])}
      </p>
      <h3>표준화 · 최근 240구간</h3>
      <div className="feature-table"><table>
        <thead>
          <tr>
            {["특징", "원본", "참조 평균", "표준편차", "Z", "추이"].map((t) => (
              <th key={t}>{t}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {features.map((f, i) => {
            const values = zone.history.map((p) => p.vector[i]),
              min = Math.min(...values),
              span = Math.max(...values) - min || 1;
            return (
              <tr key={f}>
                <th>{f}</th>
                {[r.vector[i], zone.mean[i], zone.sd[i], r.z[i]].map((v, j) => (
                  <td key={j}>{fmt(v)}</td>
                ))}
                <td>
                  <svg
                    viewBox="0 0 90 26"
                    width="65"
                    role="img"
                    aria-label={f + " 추이"}
                  >
                    <polyline
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      points={values
                        .map(
                          (v, n) =>
                            (n * 88) / Math.max(1, values.length - 1) +
                            "," +
                            (24 - ((v - min) / span) * 21),
                        )
                        .join(" ")}
                    />
                  </svg>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table></div>
      </section><section>
      <h3>4차원 거리 · 최근접 {r.k}개</h3>
      <p>
        이 구역의 합성 참조 벡터 1,500개와 표준화 거리를 비교했습니다. 이웃을
        누르면 원본과 표준화 벡터를 볼 수 있어요.
      </p>
      <div className="exhibit-neighbors">
        {r.nearest.map((n) => (
          <details key={n.id}>
            <summary>
              <span>{n.label}</span>
              <meter
                min="0"
                max={r.nearest.at(-1)!.distance || 1}
                value={n.distance}
              />
              {fmt(n.distance)}
            </summary>
            <p>
              {n.id}
              <br />
              원본 {list(n.vector)}
              <br />
              표준화 {list(n.z)}
            </p>
          </details>
        ))}
      </div>
      <h3>최근접 이웃 투표</h3>
      <p>
        {labels
          .map(
            (l) =>
              l +
              " " +
              r.votes[l] +
              "표 (" +
              Math.round(r.ratios[l] * 100) +
              "%)",
          )
          .join(" · ")}
      </p>
      <strong className="exhibit-verdict" style={{ color: colors[r.label] }}>
        {r.label}
      </strong>
      <small> 이웃 투표 비율 · 구간 시작 {when(r.t)}</small>
      </section>
    </>
  );
}

function KnnView({zone}:{zone:Zone}) {
  const [rank,setRank]=useState(0);
  const r=zone.result;
  const neighbors=r?.nearest ?? [];
  const active=Math.min(rank,Math.max(0,neighbors.length-1));
  const n=neighbors[active];
  const extent=Math.max(1,...zone.plot.flatMap(p=>p.xy.map(Math.abs)),...(r?.xy??[]).map(Math.abs),
    ...neighbors.flatMap(p=>p.xy.map(Math.abs)));
  const scale=92/extent;
  const x=(v:number)=>140+scale*v;
  const y=(v:number)=>106-scale*v;
  return <article className="knn-view" aria-label="k-NN 분류 시각화">
    <header><div><h2>k-NN 분류 시각화</h2><small>{name(zone)} · 합성 참조 {zone.plot.length}개 표본 / 1,500개</small></div>
      {r && <strong style={{color:colors[r.label]}}>{zone.delayed?"마지막 판정":"최종 판정"} · {r.label}</strong>}
    </header>
    <div className="knn-layout"><figure>
      <svg viewBox="0 0 280 220" role="img" aria-label="주성분 평면에 투영한 참조 분포, 현재 측정점 및 최근접 이웃">
        <path d="M12 106H266M140 10V202" stroke="var(--muted)" opacity=".4"/>
        <text x="247" y="101">PC1</text><text x="145" y="17">PC2</text>
        {zone.plot.map((p,i)=><circle key={i} cx={x(p.xy[0])} cy={y(p.xy[1])} r="2.5" fill={colors[p.label]} opacity=".52"/>)}
        {r && neighbors.map((p,i)=><g key={p.id}>
          <line x1={x(r.xy[0])} y1={y(r.xy[1])} x2={x(p.xy[0])} y2={y(p.xy[1])} stroke={i===active?"var(--ink)":colors[p.label]} strokeWidth={i===active?2:1}/>
          <circle cx={x(p.xy[0])} cy={y(p.xy[1])} r={i===active?5:3.5} fill={colors[p.label]} stroke="var(--surface)"/>
        </g>)}
        {r && <path transform={`translate(${x(r.xy[0])} ${y(r.xy[1])})`} d="M0 -5L5 0L0 5L-5 0Z" fill="var(--ink)" stroke="var(--surface)" strokeWidth="1.2"/>}
      </svg><figcaption>◆ 현재 입력 · 선은 4차원에서 선택된 이웃</figcaption>
    </figure>
    <div className="knn-evidence"><div className="knn-legend">{labels.map(l=><span key={l}><i style={{background:colors[l]}}/>{l}{r && " "+r.votes[l]+"표"}</span>)}</div>
    {r && n ? <>
      <p>표준화 거리순 · 최근접 {r.k}개</p>
      <div className="knn-ranks" aria-label="거리순 이웃 선택">{neighbors.map((p,i)=><button key={p.id} aria-label={`${i+1}순위 ${p.label}, 거리 ${fmt(p.distance)}`} aria-pressed={i===active} onClick={()=>setRank(i)}>{i+1}</button>)}</div>
      <strong>{active+1}순위 · {n.label} · 거리 {fmt(n.distance)}</strong>
      <table><caption>특징별 표준화 값 비교</caption><thead><tr>{["Z값","R","M","H","ΔH"].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>{[["입력",r.z],["이웃",n.z]].map(([title,values])=><tr key={String(title)}><th>{String(title)}</th>{(values as number[]).map((v,i)=><td key={i}>{fmt(v)}</td>)}</tr>)}</tbody></table>
      <small>거리 = √Σ(입력 Z − 이웃 Z)² · 다수결로 판정</small>
    </> : <p>측정 대기 중입니다. 같은 구간의 인접 데이터가 도착하면 입력점과 이웃 거리, 투표 결과가 표시됩니다.</p>}
    </div></div>
  </article>;
}

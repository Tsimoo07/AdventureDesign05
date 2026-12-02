import { useId, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { snapSensitivity, sensitivityLabel, thresholds } from "../features/status/sensitivity";
import { clamp } from "./motion/spring";
import { useSprings } from "./motion/useSprings";
import "./CongestionSlider.css";

const keySteps: Record<string, number> = {
  ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10,
};

export function CongestionSlider({saved, save, error}: {
  saved: number; save: (next: number) => boolean; error: string;
}) {
  const [value, setValue] = useState(saved);
  const target = useRef(saved);
  const rail = useRef<HTMLDivElement>(null);
  const thumb = useRef<SVGEllipseElement>(null);
  const bubble = useRef<SVGCircleElement>(null);
  const label = useRef<SVGTextElement>(null);
  const fill = useRef<SVGRectElement>(null);
  const pointer = useRef<number | null>(null);
  const focused = useRef(false);
  const hover = useRef(false);
  const width = useRef(24);
  const filter = useId();
  const { values: s, wake, frame } = useSprings({
    x: [12, 900, 50], lag: [12, 260, 18], rise: [22, 420, 22],
    size: [0.5, 420, 22], press: [1, 520, 16],
  });
  const span = () => Math.max(1, width.current - 24);
  useLayoutEffect(() => {
    const resize = () => {
      width.current = rail.current!.clientWidth;
      const x = 12 + target.current / 100 * span();
      for (const spring of [s.x, s.lag]) Object.assign(spring, { x, t: x, v: 0 });
      wake.current();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(rail.current!);
    return () => observer.disconnect();
  }, [s, wake]);

  frame.current = () => {
    const x = s.x.x;
    s.lag.t = x;
    const stretch = 1 + Math.min(Math.abs(s.x.v) / 2400, 0.4);
    thumb.current?.setAttribute("transform", `translate(${x} 22) scale(${stretch * s.press.x} ${s.press.x / stretch})`);
    const drop = `translate(${s.lag.x} ${s.rise.x}) rotate(${clamp((s.lag.x - x) * 0.9, -28, 28)}) scale(${s.size.x})`;
    bubble.current?.setAttribute("transform", drop);
    if (label.current) {
      label.current.setAttribute("transform", drop);
      label.current.style.opacity = String(clamp((s.size.x - 0.7) / 0.25));
      label.current.textContent = String(target.current);
    }
    fill.current?.setAttribute("width", String(clamp(x, 0, width.current) * clamp((x - 12) / 12)));
  };

  function lift() {
    const up = pointer.current !== null || focused.current;
    s.rise.t = up ? -16 : 22;
    s.size.t = up ? 1 : 0.5;
    s.press.t = pointer.current !== null ? 1.16 : hover.current ? 1.08 : 1;
    wake.current();
  }
  function choose(next: number) {
    target.current = next;
    setValue(next);
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
    const bounded = clamp(x, 12, 12 + span());
    const next = snapSensitivity((bounded - 12) / span() * 100);
    s.x.t = 12 + next / 100 * span();
    choose(next);
    wake.current();
  }
  function settle(next: number, stiffness: number, damping: number) {
    const accepted = save(next) ? next : saved;
    choose(accepted);
    Object.assign(s.x, { t: 12 + accepted / 100 * span(), k: stiffness, c: damping });
    wake.current();
  }
  function finish(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerId !== pointer.current) return;
    pointer.current = null;
    settle(target.current, 300, 14);
    lift();
  }
  return <div className="congestion-adjust">
    <strong>{sensitivityLabel(value)} · {value}</strong>
    <p>민감하게 설정할수록 식사 공간을 더 일찍 ‘혼잡’으로 표시해요.</p>
    <div className="jelly-rail" ref={rail} role="slider" tabIndex={0}
      aria-label="혼잡도 민감도" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-valuetext={sensitivityLabel(value) + " " + value}
      onPointerDownCapture={e => {
        if (!e.isPrimary || e.button !== 0) return;
        e.stopPropagation();
        pointer.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.focus({ preventScroll: true });
        focused.current = false;
        Object.assign(s.x, { k: 900, c: 50 });
        move(e); lift();
      }}
      onPointerMove={e => { if (e.pointerId === pointer.current) move(e); }}
      onPointerUp={finish} onLostPointerCapture={finish} onPointerCancel={finish}
      onPointerEnter={e => { hover.current = e.pointerType === "mouse"; lift(); }}
      onPointerLeave={() => { hover.current = false; lift(); }}
      onFocus={e => { focused.current = e.currentTarget.matches(":focus-visible"); lift(); }}
      onBlur={() => { focused.current = false; lift(); }}
      onKeyDown={e => {
        const next = e.key === "Home" ? 0 : e.key === "End" ? 100 : target.current + keySteps[e.key];
        if (!Number.isFinite(next)) return;
        e.preventDefault(); focused.current = true; settle(clamp(next, 0, 100), 420, 34); lift();
      }}>
      <svg width="100%" height="44" aria-hidden="true">
        <defs><filter id={filter} filterUnits="userSpaceOnUse" x="-50" y="-75" width="200%" height="175">
          <feGaussianBlur stdDeviation="8"/><feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -10"/>
        </filter></defs>
        <rect y="19" width="100%" height="6" rx="3" fill="color-mix(in srgb, var(--ink) 22%, var(--field))"/>
        <rect ref={fill} y="19" height="6" rx="3"/>
        <g filter={`url(#${filter})`}><ellipse ref={thumb} rx="14" ry="14"/><circle ref={bubble} r="18"/></g>
        <text ref={label} textAnchor="middle" dy=".35em"/>
      </svg>
    </div>
    <div className="jelly-ticks" aria-hidden="true">{[0, 50, 100].map(stop =>
      <i key={stop} data-lit={stop <= value} />)}</div>
    <div className="jelly-labels"><span>여유롭게</span><span>기본</span><span>민감하게</span></div>
    <p>점수 기반 구역 · 보통 {thresholds(value).moderate}점부터 · 혼잡 {thresholds(value).busy}점부터</p>
    <button type="button" disabled={value === 50} onClick={() => settle(50, 420, 34)}>기본값으로 복원</button>
    <details className="congestion-guide">
      <summary>혼잡도는 어떻게 정하나요?</summary>
      <p>기본값 50에서는 관제 패널과 같은 판정을 보여줘요. 표 차이가 작으면 조금만 조정해도 달라지고, 25 이하 또는 75 이상이면 만장일치여도 선택한 방향으로 최대 한 단계 조정해요. 회관 배지는 최근 수신된 공간의 등급을 같은 비중으로 평균해요.</p>
      <p>점수 기반 화면의 전체 혼잡도는 측정된 구역 점수(0~100)의 평균이에요. 준비 중인 구역은 제외해요.</p>
      <p>기본 기준은 50점 미만이면 원활, 50점 이상 80점 미만이면 보통, 80점 이상이면 혼잡이에요. 점수는 좌석 점유율이나 대기시간과는 달라요.</p>
      <p>개별 구역은 서버가 판정한 단계가 있으면 그 단계를 우선해요.</p>
    </details>
    {error && <p role="alert">{error}</p>}
  </div>;
}

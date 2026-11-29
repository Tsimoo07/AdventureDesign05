import { useLayoutEffect, useRef } from "react";
import { IconStar } from "@tabler/icons-react";
import { useSprings } from "./motion/useSprings";

export function FoodTabs({ saved, onSelect }: { saved: boolean; onSelect: (saved: boolean) => void }) {
  const group = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const previous = useRef<boolean | null>(null);
  const { values, frame, wake } = useSprings({ left: [0, 620, 40], right: [0, 170, 19] });
  frame.current = ({ left, right }) => {
    if (!pill.current) return;
    pill.current.style.transform = `translateX(${left.x}px)`;
    pill.current.style.width = Math.max(0, right.x - left.x) + "px";
  };
  useLayoutEffect(() => {
    const tab = group.current!.querySelector<HTMLButtonElement>('[aria-selected="true"]')!;
    function align(snap: boolean) {
      const { left, right } = values;
      // Tab Pill's tabs.js tunes the leading and trailing edges independently.
      Object.assign(left, { t: tab.offsetLeft, k: saved ? 620 : 170, c: saved ? 40 : 19 });
      Object.assign(right, { t: tab.offsetLeft + tab.offsetWidth, k: saved ? 170 : 620, c: saved ? 19 : 40 });
      if (snap) {
        for (const edge of [left, right]) Object.assign(edge, { x: edge.t, v: 0 });
        frame.current(values);
      }
      wake.current();
    }
    align(previous.current === null);
    previous.current = saved;
    const observer = new ResizeObserver(() => {
      if (tab.offsetLeft !== values.left.t || tab.offsetLeft + tab.offsetWidth !== values.right.t) align(true);
    });
    observer.observe(group.current!);
    observer.observe(tab);
    return () => observer.disconnect();
  }, [saved, values, frame, wake]);
  return <div className="food-tabs" role="tablist" aria-label="식당 목록" ref={group}>
    <span ref={pill} aria-hidden="true" />
    {[true, false].map(favorite => <button type="button" role="tab" key={String(favorite)}
      id={favorite ? "food-saved" : "food-all"} aria-controls="food-results"
      aria-selected={saved === favorite} tabIndex={saved === favorite ? 0 : -1}
      onClick={() => onSelect(favorite)} onKeyDown={e => {
        if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
        e.preventDefault();
        const next = e.key === "Home" || (e.key !== "End" && !favorite);
        onSelect(next);
        group.current!.querySelectorAll("button")[next ? 0 : 1].focus();
      }}>{favorite && <IconStar size={16} aria-hidden="true" />}{favorite ? "즐겨찾기" : "전체"}</button>)}
  </div>;
}

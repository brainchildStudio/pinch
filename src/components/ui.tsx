import { useEffect, useRef, useState, type ReactNode } from "react";
import { clamp } from "../lib/scene.ts";

export function Section({ title, children, open = true }: { title: string; children: ReactNode; open?: boolean }) {
  const [isOpen, setOpen] = useState(open);
  return (
    <section className="section" data-open={isOpen}>
      <header onClick={() => setOpen(!isOpen)} role="button" aria-expanded={isOpen} tabIndex={0} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setOpen(!isOpen)}>
        <svg className="chev" viewBox="0 0 10 10" width="10" height="10" aria-hidden>
          <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
        {title}
      </header>
      {isOpen && <div className="body">{children}</div>}
    </section>
  );
}

type NumProps = { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void; title?: string };

/** 숫자 입력. 글자 칸을 좌우로 끌면 값이 바뀐다. */
export function NumField({ label, value, min, max, step = 1, unit, onChange, title }: NumProps) {
  const [text, setText] = useState(String(value));
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setText(String(value));
  }, [value]);
  const commit = () => {
    editing.current = false;
    const n = Number(text);
    if (Number.isFinite(n)) onChange(clamp(n, min, max));
    else setText(String(value));
  };
  const scrub = (e: React.PointerEvent<HTMLLabelElement>) => {
    const startX = e.clientX;
    const start = value;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const v = start + Math.round((ev.clientX - startX) / 2) * step;
      onChange(clamp(Math.round(v / step) * step, min, max));
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
  };
  return (
    <div className="num" title={title}>
      <label onPointerDown={scrub}>{label}</label>
      <input
        value={text}
        inputMode="decimal"
        aria-label={title ?? label}
        onFocus={() => (editing.current = true)}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            onChange(clamp(value + (e.key === "ArrowUp" ? step : -step), min, max));
          }
        }}
      />
      {unit && <span className="unit">{unit}</span>}
    </div>
  );
}

export function Seg<T extends string | number>({ items, value, onChange }: { items: { id: T; label: string }[]; value: T | null; onChange: (id: T) => void }) {
  return (
    <div className="seg">
      {items.map((i) => (
        <button key={String(i.id)} aria-pressed={value === i.id} onClick={() => onChange(i.id)}>
          {i.label}
        </button>
      ))}
    </div>
  );
}

"use client";

import React from "react";
import { createPortal } from "react-dom";

type Props = {
  label: string;
  children: React.ReactNode;
  className?: string;
  triggerAs?: "button" | "span";
};

export default function Tooltip({
  label,
  children,
  className = "",
  triggerAs = "button",
}: Props) {
  const triggerRef = React.useRef<HTMLElement | null>(null);
  const tooltipRef = React.useRef<HTMLDivElement | null>(null);
  const triggerRectRef = React.useRef<DOMRect | null>(null);
  const [open, setOpen] = React.useState(false);
  const [mounted, setMounted] = React.useState(false);
  const [pos, setPos] = React.useState({ top: 0, left: 0 });

  React.useEffect(() => setMounted(true), []);

  const updatePosition = React.useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    triggerRectRef.current = r;
    const gap = 30;
    setPos({
      top: Math.round(r.bottom + gap / 2),
      left: Math.round(r.left + r.width / 2),
    });
  }, []);

  React.useEffect(() => {
    if (!open) return;
    updatePosition();

    const onScroll = () => updatePosition();
    const onResize = () => updatePosition();

    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);

    const RO: typeof ResizeObserver | undefined = window.ResizeObserver;
    let ro: ResizeObserver | null = null;
    if (RO) {
      try {
        ro = new RO(updatePosition);
        if (triggerRef.current && ro.observe) ro.observe(triggerRef.current);
      } catch (_e) {
        // ignore
      }
    }

    const measureAndAdjust = () => {
      const t = tooltipRef.current;
      const tr = triggerRectRef.current;
      if (!t || !tr) return;
      const tt = t.getBoundingClientRect();
      const desiredGap = 18;
      const currentGap = tt.top - tr.bottom;
      if (currentGap < desiredGap) {
        const delta = Math.ceil(desiredGap - currentGap);
        setPos((prev) => ({ ...prev, top: Math.round(prev.top + delta) }));
      }
    };

    const raf = requestAnimationFrame(() => setTimeout(measureAndAdjust, 0));

    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
      if (ro && typeof ro.disconnect === "function") ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [open, updatePosition]);

  const tooltipPortal =
    mounted &&
    open &&
    createPortal(
      <div
        ref={tooltipRef}
        role="tooltip"
        style={{
          position: "fixed",
          top: pos.top,
          left: pos.left,
          transform: "translateX(-50%)",
          zIndex: 9999,
        }}
        className={
          "pointer-events-none select-none rounded-md bg-[#0c1116] px-4 py-3 text-[length:var(--app-header-chip-font-size)] leading-7 text-[#cfdbe6] shadow-[0_8px_24px_-8px_rgba(0,0,0,0.7)] ring-1 ring-white/10 whitespace-normal break-words inline-block w-auto min-w-0 max-w-[min(95vw,56rem)] animate-[tooltipIn_100ms_ease-out]"
        }
      >
        {label}
      </div>,
      document.body,
    );

  const sharedProps = {
    className: `group relative inline-flex items-center border-0 bg-transparent p-0 text-inherit ${className}`,
    "aria-label": label,
    onMouseEnter: () => setOpen(true),
    onMouseLeave: () => setOpen(false),
    onFocus: () => setOpen(true),
    onBlur: () => setOpen(false),
  } as const;

  if (triggerAs === "span") {
    return (
      <span
        {...sharedProps}
        ref={triggerRef as React.RefObject<HTMLSpanElement>}
      >
        {children}
        {tooltipPortal}
      </span>
    );
  }

  return (
    <button
      type="button"
      {...sharedProps}
      ref={triggerRef as React.RefObject<HTMLButtonElement>}
    >
      {children}
      {tooltipPortal}
    </button>
  );
}

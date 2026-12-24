"use client";

import { recordCommand } from "@/lib/diagnostics";
import { createPortal } from "react-dom";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

export type PlanningCounterHelpItem = {
  id: "candidates" | "repairs" | "compactions" | "continuations";
  label: string;
  accessibleName: string;
  text: string;
};

export const planningCounterHelpItems: PlanningCounterHelpItem[] = [
  {
    id: "candidates",
    label: "Проверено вариантов",
    accessibleName: "Что означает «Проверено вариантов»",
    text: "Сколько разных настроек плана система уже рассчитала и сравнила.",
  },
  {
    id: "repairs",
    label: "Попытки перестроения",
    accessibleName: "Что означает «Попытки перестроения»",
    text: "Сколько раз система заново распределяла задачи, чтобы убрать найденные конфликты.",
  },
  {
    id: "compactions",
    label: "Проходы уплотнения",
    accessibleName: "Что означает «Проходы уплотнения»",
    text: "Сколько раз система сдвигала работы ближе друг к другу, чтобы сократить пустые промежутки.",
  },
  {
    id: "continuations",
    label: "Продолжения расчёта",
    accessibleName: "Что означает «Продолжения расчёта»",
    text: "Сколько раз расчёт запускали дальше с того места, где он остановился.",
  },
];

type MetricHelpTooltipProps = {
  item: PlanningCounterHelpItem;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
};

type TooltipPosition = {
  left: number;
  top: number;
  width: number;
  ready: boolean;
};

const VIEWPORT_GAP = 16;
const TOOLTIP_GAP = 8;
const MAX_WIDTH = 288;

export default function MetricHelpTooltip({
  item,
  open,
  onOpen,
  onClose,
}: MetricHelpTooltipProps) {
  const generatedId = useId();
  const tooltipId = `planning-counter-help-${item.id}-${generatedId.replace(/:/g, "")}`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const pinnedRef = useRef(false);
  const [position, setPosition] = useState<TooltipPosition>({
    left: VIEWPORT_GAP,
    top: VIEWPORT_GAP,
    width: MAX_WIDTH,
    ready: false,
  });

  useLayoutEffect(() => {
    if (!open) return undefined;
    const updatePosition = () => {
      const trigger = triggerRef.current;
      const tooltip = tooltipRef.current;
      if (!trigger) return;
      const triggerRect = trigger.getBoundingClientRect();
      const width = Math.max(
        0,
        Math.min(MAX_WIDTH, window.innerWidth - VIEWPORT_GAP * 2),
      );
      const left = Math.min(
        Math.max(
          VIEWPORT_GAP,
          triggerRect.left + triggerRect.width / 2 - width / 2,
        ),
        Math.max(VIEWPORT_GAP, window.innerWidth - VIEWPORT_GAP - width),
      );
      const tooltipHeight = tooltip?.getBoundingClientRect().height ?? 0;
      const below = triggerRect.bottom + TOOLTIP_GAP;
      const top = tooltipHeight > 0 && below + tooltipHeight > window.innerHeight - VIEWPORT_GAP
        ? Math.max(VIEWPORT_GAP, triggerRect.top - tooltipHeight - TOOLTIP_GAP)
        : below;
      setPosition({ left, top, width, ready: true });
    };
    updatePosition();
    const frame = window.requestAnimationFrame(updatePosition);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (
        triggerRef.current?.contains(target) ||
        tooltipRef.current?.contains(target)
      ) {
        return;
      }
      pinnedRef.current = false;
      onClose();
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      pinnedRef.current = false;
      onClose();
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleEscape, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleEscape, true);
    };
  }, [onClose, open]);

  const popup = open && typeof document !== "undefined"
    ? createPortal(
        <div
          ref={tooltipRef}
          id={tooltipId}
          role="tooltip"
          className="fixed z-[2600] rounded-md border border-brand-black/20 bg-brand-black px-3 py-2 text-[11px] leading-4 text-white shadow-lg"
          style={{
            left: position.left,
            top: position.top,
            width: position.width,
            maxWidth: "min(18rem, calc(100vw - 2rem))",
            visibility: position.ready ? "visible" : "hidden",
          }}
        >
          {item.text}
        </div>,
        document.body,
      )
    : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={item.accessibleName}
        aria-describedby={open ? tooltipId : undefined}
        aria-expanded={open}
        onMouseEnter={() => {
          if (!open) pinnedRef.current = false;
          onOpen();
        }}
        onMouseLeave={() => {
          if (!pinnedRef.current) onClose();
        }}
        onFocus={() => {
          if (!open) pinnedRef.current = false;
          onOpen();
        }}
        onBlur={() => {
          pinnedRef.current = false;
          onClose();
        }}
        onClick={() => {
          if (open && pinnedRef.current) {
            pinnedRef.current = false;
            onClose();
            return;
          }
          recordCommand("metric", "success");
          pinnedRef.current = true;
          onOpen();
        }}
        className="inline-grid h-10 w-10 shrink-0 place-items-center rounded-full border border-current/25 bg-white/75 text-xs font-bold leading-none text-brand-black hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-black focus-visible:ring-offset-2"
      >
        <span aria-hidden="true">?</span>
      </button>
      {popup}
    </>
  );
}

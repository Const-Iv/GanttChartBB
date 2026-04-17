"use client";

import { Check } from "lucide-react";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

type PopupPosition = {
  top: number;
  left: number;
};

type TriggerPropValue = string | number | boolean | undefined;

type ColorPalettePickerProps = {
  value: string;
  onChange: (color: string) => void;
  ariaLabel: string;
  title?: string;
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
  swatchClassName?: string;
  popoverClassName?: string;
  offsetY?: number;
  stopPropagation?: boolean;
  triggerProps?: Record<string, TriggerPropValue>;
};

export const DEFAULT_COLOR_PALETTE_Z_INDEX = 2100;
export const COLOR_PALETTE_LAYER_CLASS = "z-[2100]";

export const COLOR_PALETTE_ROWS = [
  ["#000000", "#434343", "#666666", "#999999", "#B7B7B7", "#CCCCCC", "#D9D9D9", "#EFEFEF", "#F3F3F3", "#FFFFFF"],
  ["#980000", "#FF0000", "#FF9900", "#FFFF00", "#00FF00", "#00FFFF", "#4A86E8", "#0000FF", "#9900FF", "#FF00FF"],
  ["#E6B8AF", "#F4CCCC", "#FCE5CD", "#FFF2CC", "#D9EAD3", "#D0E0E3", "#C9DAF8", "#CFE2F3", "#D9D2E9", "#EAD1DC"],
  ["#DD7E6B", "#EA9999", "#F9CB9C", "#FFE599", "#B6D7A8", "#A2C4C9", "#A4C2F4", "#9FC5E8", "#B4A7D6", "#D5A6BD"],
  ["#CC4125", "#E06666", "#F6B26B", "#FFD966", "#93C47D", "#76A5AF", "#6D9EEB", "#6FA8DC", "#8E7CC3", "#C27BA0"],
  ["#A61C00", "#CC0000", "#E69138", "#F1C232", "#6AA84F", "#45818E", "#3C78D8", "#3D85C6", "#674EA7", "#A64D79"],
  ["#85200C", "#990000", "#B45F06", "#BF9000", "#38761D", "#134F5C", "#1155CC", "#0B5394", "#351C75", "#741B47"],
  ["#5B0F00", "#660000", "#783F04", "#7F6000", "#274E13", "#0C343D", "#1C4587", "#073763", "#20124D", "#4C1130"],
] as const;

export const FREQUENTLY_USED_COLOR_SWATCHES = [
  "#000000",
  "#FFFFFF",
  "#4A86E8",
  "#FF3B30",
  "#FFB300",
  "#34A853",
  "#FF6D00",
  "#46BDC6",
] as const;

const COLOR_PALETTE_MAX_WIDTH = 224;
const COLOR_PALETTE_VIEWPORT_GUTTER = 12;

export const getColorPalettePopoverClassName = (className = "") =>
  [
    "absolute",
    COLOR_PALETTE_LAYER_CLASS,
    "w-[min(14rem,calc(100vw-24px))]",
    "rounded-[18px]",
    "border",
    "border-brand-gray/80",
    "bg-white",
    "p-3",
    "shadow-[0_18px_48px_rgba(15,23,42,0.18)]",
    className,
  ]
    .filter(Boolean)
    .join(" ");

export const normalizeHexColor = (value: string) => {
  const trimmed = value.trim();
  const normalized = trimmed.startsWith("#") ? trimmed.slice(1) : trimmed;

  if (/^[0-9a-fA-F]{3}$/.test(normalized)) {
    return `#${normalized
      .split("")
      .map(char => `${char}${char}`)
      .join("")
      .toUpperCase()}`;
  }

  if (/^[0-9a-fA-F]{6}$/.test(normalized)) {
    return `#${normalized.toUpperCase()}`;
  }

  return trimmed.toUpperCase();
};

const isLightColor = (value: string) => {
  const normalized = normalizeHexColor(value);
  if (!/^#[0-9A-F]{6}$/.test(normalized)) return false;

  const red = Number.parseInt(normalized.slice(1, 3), 16);
  const green = Number.parseInt(normalized.slice(3, 5), 16);
  const blue = Number.parseInt(normalized.slice(5, 7), 16);
  const luminance = (0.299 * red + 0.587 * green + 0.114 * blue) / 255;

  return luminance > 0.72;
};

const getPopupPosition = (trigger: HTMLElement | null, offsetY: number): PopupPosition | null => {
  if (!trigger) return null;

  const rect = trigger.getBoundingClientRect();
  const viewportWidth = typeof window === "undefined" ? COLOR_PALETTE_MAX_WIDTH : window.innerWidth;
  const popupWidth = Math.min(COLOR_PALETTE_MAX_WIDTH, viewportWidth - COLOR_PALETTE_VIEWPORT_GUTTER * 2);
  const minLeft = window.scrollX + COLOR_PALETTE_VIEWPORT_GUTTER;
  const maxLeft = window.scrollX + window.innerWidth - popupWidth - COLOR_PALETTE_VIEWPORT_GUTTER;

  return {
    top: rect.bottom + offsetY + window.scrollY,
    left: Math.max(minLeft, Math.min(rect.left + window.scrollX, maxLeft)),
  };
};

export default function ColorPalettePicker({
  value,
  onChange,
  ariaLabel,
  title,
  disabled = false,
  className = "",
  triggerClassName = "",
  swatchClassName = "",
  popoverClassName = "",
  offsetY = 8,
  stopPropagation = true,
  triggerProps,
}: ColorPalettePickerProps) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [popupPosition, setPopupPosition] = useState<PopupPosition | null>(null);

  const normalizedValue = useMemo(() => normalizeHexColor(value), [value]);

  const updatePopupPosition = useCallback(() => {
    setPopupPosition(getPopupPosition(triggerRef.current, offsetY));
  }, [offsetY]);

  useEffect(() => {
    if (!isOpen) return;

    updatePopupPosition();

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setIsOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };

    const handleViewportChange = () => {
      updatePopupPosition();
    };

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);

    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
    };
  }, [isOpen, updatePopupPosition]);

  const stopEvent = (event: React.MouseEvent) => {
    if (stopPropagation) {
      event.stopPropagation();
    }
  };

  const handleToggle = (event: React.MouseEvent<HTMLButtonElement>) => {
    stopEvent(event);
    if (disabled) return;
    setIsOpen(open => !open);
  };

  const handleSelectColor = (color: string) => {
    onChange(color);
    setIsOpen(false);
  };

  const renderSwatchButton = (
    color: string,
    kind: "palette" | "frequent",
    sizeClassName: string,
    iconClassName: string
  ) => {
    const normalizedColor = normalizeHexColor(color);
    const isSelected = normalizedColor === normalizedValue;
    const lightColor = isLightColor(normalizedColor);

    return (
      <button
        key={`${kind}-${normalizedColor}`}
        type="button"
        data-color-swatch-kind={kind}
        data-color-swatch-value={normalizedColor}
        data-color-swatch-selected={isSelected}
        aria-label={`Выбрать цвет ${normalizedColor}`}
        aria-pressed={isSelected}
        title={normalizedColor}
        onClick={() => handleSelectColor(normalizedColor)}
        className={[
          "relative flex items-center justify-center rounded-full border transition-transform hover:scale-[1.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-yellow/60 focus-visible:ring-offset-2",
          lightColor ? "border-brand-gray/80" : "border-brand-black/10",
          isSelected ? "ring-2 ring-brand-black ring-offset-2" : "",
          sizeClassName,
        ].join(" ")}
        style={{ backgroundColor: normalizedColor }}
      >
        {isSelected && (
          <Check className={[iconClassName, lightColor ? "text-brand-black" : "text-white"].join(" ")} />
        )}
      </button>
    );
  };

  return (
    <div className={`relative inline-flex ${className}`.trim()}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        title={title}
        disabled={disabled}
        onMouseDown={stopEvent}
        onClick={handleToggle}
        data-color-palette-trigger="true"
        {...triggerProps}
        className={[
          "inline-flex items-center justify-center rounded-md border border-brand-gray bg-white shadow-sm transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-yellow/50 disabled:cursor-not-allowed disabled:opacity-60",
          triggerClassName,
        ].join(" ")}
      >
        <span
          aria-hidden="true"
          className={[
            "pointer-events-none block border border-brand-black/15 bg-white",
            isLightColor(normalizedValue) ? "border-brand-gray/80" : "",
            swatchClassName,
          ].join(" ")}
          style={{ backgroundColor: normalizedValue }}
        />
      </button>

      {isOpen &&
        popupPosition &&
        createPortal(
          <div
            ref={popoverRef}
            data-color-palette-popover="true"
            onMouseDown={stopEvent}
            className={getColorPalettePopoverClassName(popoverClassName)}
            style={{ top: popupPosition.top, left: popupPosition.left }}
          >
            <div className="space-y-2">
              <div className="grid grid-cols-10 gap-1">
                {COLOR_PALETTE_ROWS.flatMap((row, rowIndex) =>
                  row.map(color => (
                    <React.Fragment key={`palette-row-${rowIndex}-${color}`}>
                      {renderSwatchButton(color, "palette", "h-4 w-4", "h-2.5 w-2.5")}
                    </React.Fragment>
                  ))
                )}
              </div>

              <div className="border-t border-brand-gray/60 pt-2">
                <div className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-brand-black/65">
                  Часто используемые
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {FREQUENTLY_USED_COLOR_SWATCHES.map(color =>
                    renderSwatchButton(color, "frequent", "h-5 w-5", "h-3 w-3")
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

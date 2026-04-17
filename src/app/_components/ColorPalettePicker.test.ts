import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import ColorPalettePicker, {
  COLOR_PALETTE_LAYER_CLASS,
  COLOR_PALETTE_ROWS,
  DEFAULT_COLOR_PALETTE_Z_INDEX,
  FREQUENTLY_USED_COLOR_SWATCHES,
  getColorPalettePopoverClassName,
  normalizeHexColor,
} from "@/app/_components/ColorPalettePicker";

describe("ColorPalettePicker", () => {
  it("keeps the shared palette above task popups and dialogs", () => {
    expect(DEFAULT_COLOR_PALETTE_Z_INDEX).toBeGreaterThan(1100);
    expect(DEFAULT_COLOR_PALETTE_Z_INDEX).toBeGreaterThan(2000);
    expect(COLOR_PALETTE_LAYER_CLASS).toBe("z-[2100]");
    expect(getColorPalettePopoverClassName()).toContain(COLOR_PALETTE_LAYER_CLASS);
  });

  it("uses a fixed palette matching the shared grid layout", () => {
    expect(COLOR_PALETTE_ROWS).toHaveLength(8);
    expect(COLOR_PALETTE_ROWS.every(row => row.length === 10)).toBe(true);
    expect(FREQUENTLY_USED_COLOR_SWATCHES).toHaveLength(8);
    expect(COLOR_PALETTE_ROWS[0][0]).toBe("#000000");
    expect(COLOR_PALETTE_ROWS[0][9]).toBe("#FFFFFF");
  });

  it("normalizes hex values for stable selection matching", () => {
    expect(normalizeHexColor("#abc")).toBe("#AABBCC");
    expect(normalizeHexColor("ff9900")).toBe("#FF9900");
    expect(normalizeHexColor("#4a86e8")).toBe("#4A86E8");
  });

  it("renders the shared trigger hooks and forwarded trigger props", () => {
    const markup = renderToStaticMarkup(
      React.createElement(ColorPalettePicker, {
        value: "#4a86e8",
        onChange: () => undefined,
        ariaLabel: "Изменить цвет роли",
        title: "Цвет роли",
        triggerClassName: "h-6 w-6",
        swatchClassName: "h-4 w-4 rounded-[4px]",
        triggerProps: {
          "data-group-color-trigger": true,
          "data-group-id": "group-1",
        },
      })
    );

    expect(markup).toContain('data-color-palette-trigger="true"');
    expect(markup).toContain('data-group-color-trigger="true"');
    expect(markup).toContain('data-group-id="group-1"');
    expect(markup).toContain("background-color:#4A86E8");
  });
});

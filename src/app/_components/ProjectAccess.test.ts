import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LockedControl } from "./ProjectAccess";
import { READ_ONLY_MESSAGE } from "@/lib/projectAccess";

describe("locked project controls", () => {
  it("keeps the stored field value readable outside its inert editor", () => {
    const markup = renderToStaticMarkup(React.createElement(LockedControl, {
      locked: true, label: "Название роли", message: READ_ONLY_MESSAGE,
    } as React.ComponentProps<typeof LockedControl>, React.createElement("input", { value: "QA роль", onChange: () => undefined })));
    expect(markup).toContain('<span class="sr-only">Название роли: QA роль</span>');
    expect(markup).toContain('inert=""');
    expect(markup).toContain('aria-label="Название роли: нет доступа"');
    expect(markup).toContain(READ_ONLY_MESSAGE);
  });
  it("leaves an owner's original control untouched", () => {
    const control = React.createElement("button", { type: "button" }, "Создать");
    expect(renderToStaticMarkup(React.createElement(LockedControl, { locked: false, label: "Создать" } as React.ComponentProps<typeof LockedControl>, control)))
      .toBe(renderToStaticMarkup(control));
  });
});

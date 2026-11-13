import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import TimeTrackerConnectDialog, { filterTimeTrackerTaskOptions, getTimeTrackerInitialPeriod } from "./TimeTrackerConnectDialog";
import type { Task } from "@/lib/types";

describe("Time Tracker dialog contract", () => {
  it("keeps the company initial period valid before launch and after 93 days", () => {
    expect(getTimeTrackerInitialPeriod("UTC", new Date("2026-11-10T12:00:00Z"))).toEqual({ from: "2026-11-10", to: "2026-11-10" });
    expect(getTimeTrackerInitialPeriod("UTC", new Date("2026-11-20T12:00:00Z"))).toEqual({ from: "2026-11-11", to: "2026-11-20" });
    expect(getTimeTrackerInitialPeriod("UTC", new Date("2027-02-12T12:00:00Z"))).toEqual({ from: "2026-11-12", to: "2027-02-12" });
    expect(getTimeTrackerInitialPeriod("Pacific/Auckland", new Date("2026-11-10T12:00:00Z"))).toEqual({ from: "2026-11-11", to: "2026-11-11" });
  });
  it("renders a named native dialog and native-key action without any browser credential field", () => {
    const markup = renderToStaticMarkup(React.createElement(TimeTrackerConnectDialog, { onCaptureSnapshot: async () => { throw new Error("not called while rendering"); }, onApply: async () => undefined, onClose: () => undefined }));
    expect(markup).toContain("<dialog");
    expect(markup).toContain('aria-labelledby="time-tracker-title"');
    expect(markup).toContain("Открыть защищённое окно");
    expect(markup).toContain("/settings/api-keys");
    expect(markup).not.toContain('type="password"');
    expect(markup).not.toMatch(/<input[^>]+(?:token|api-key|ключ)/i);
    expect(markup).toContain('role="status"');
  });

  it("filters bounded leaf task choices while keeping the selected target visible", () => {
    const task = (id: string, name: string, isParent = false) => ({ id, name, isParent }) as Task;
    const tasks = [task("selected", "Прежняя задача"), task("parent", "Найти", true), ...Array.from({ length: 100 }, (_, index) => task(String(index), `Найти ${index}`))];
    const filtered = filterTimeTrackerTaskOptions(tasks, "найти", "selected");
    expect(filtered[0].id).toBe("selected");
    expect(filtered).toHaveLength(41);
    expect(filtered.some(item => item.isParent)).toBe(false);
    expect(filterTimeTrackerTaskOptions(tasks, "несуществующее", "selected").map(item => item.id)).toEqual(["selected"]);
  });

  it("keeps modal focus, async authoritative capture and write identity on their explicit paths", () => {
    const source = readFileSync(new URL("./TimeTrackerConnectDialog.tsx", import.meta.url), "utf8");
    expect(source).toContain("dialog.showModal()");
    expect(source).toContain("previousFocus?.focus()");
    expect(source).toContain("controllerRef.current?.abort()");
    expect(source.indexOf("await buildTimeTrackerSourceHash(report)")).toBeLessThan(source.indexOf("await onCaptureSnapshot()"));
    expect(source).toContain("changeId: loaded.snapshot.attempt.changeId");
    expect(source).toContain('codeOf(caught) === "time_tracker_write_unknown"');
    expect(source).toContain("setWriteUnknown(true)");
    expect(source).toContain('currency: "USD"');
    expect(source).toContain("Ставка, $/ч");
    expect(source).not.toMatch(/RUB|₽/);
    expect(source).toContain('"2026-11-11"');
  });
});

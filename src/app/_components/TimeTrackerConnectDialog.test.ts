import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import TimeTrackerConnectDialog, { filterTimeTrackerTaskOptions, getTimeTrackerInitialPeriod, isTimeTrackerMutationOutcomeUnknown } from "./TimeTrackerConnectDialog";
import { TimeTrackerConnectionError } from "@/lib/timeTrackerConnection";
import type { Task } from "@/lib/types";

describe("Time Tracker dialog contract", () => {
  it("defaults to yesterday in the company timezone across day, month and year boundaries", () => {
    expect(getTimeTrackerInitialPeriod("UTC", new Date("2026-11-10T12:00:00Z"))).toEqual({ from: "2026-11-09", to: "2026-11-09" });
    expect(getTimeTrackerInitialPeriod("UTC", new Date("2026-11-20T12:00:00Z"))).toEqual({ from: "2026-11-19", to: "2026-11-19" });
    expect(getTimeTrackerInitialPeriod("UTC", new Date("2027-02-12T12:00:00Z"))).toEqual({ from: "2027-02-11", to: "2027-02-11" });
    expect(getTimeTrackerInitialPeriod("Pacific/Auckland", new Date("2026-11-10T12:00:00Z"))).toEqual({ from: "2026-11-10", to: "2026-11-10" });
    expect(getTimeTrackerInitialPeriod("America/Los_Angeles", new Date("2027-01-01T01:00:00Z"))).toEqual({ from: "2026-12-30", to: "2026-12-30" });
    expect(getTimeTrackerInitialPeriod("UTC", new Date("2027-01-01T12:00:00Z"))).toEqual({ from: "2026-12-31", to: "2026-12-31" });
  });
  it("renders the shared compact dialog while checking the saved connection without a browser credential field", () => {
    const markup = renderToStaticMarkup(React.createElement(TimeTrackerConnectDialog, { onCaptureSnapshot: async () => { throw new Error("not called while rendering"); }, onReportLoaded: () => undefined, onClose: () => undefined }));
    expect(markup).toContain('role="dialog"');
    expect(markup).toContain('aria-labelledby="time-tracker-connect-title"');
    expect(markup).toContain('max-w-[460px]');
    expect(markup).toContain("Проверяю подключение Time Tracker");
    expect(markup).not.toContain("Открыть защищённое окно");
    expect(markup).not.toContain("/settings/api-keys");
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

  it("hands the verified report to the existing wizard after authoritative capture and never writes project data", () => {
    const source = readFileSync(new URL("./TimeTrackerConnectDialog.tsx", import.meta.url), "utf8");
    expect(source).toContain("return <TimeImportConnectDialog");
    expect(source).toContain("controllerRef.current?.abort()");
    expect(source.indexOf("await buildTimeTrackerSourceHash(report)")).toBeLessThan(source.indexOf("await onCaptureSnapshot()"));
    expect(source.indexOf("await onCaptureSnapshot()")).toBeLessThan(source.indexOf("onReportLoaded({ report, snapshot, sourceHash })"));
    expect(source).toContain("if (!isActive(controller)) return;");
    expect(source).toContain("if (busyRef.current || connectionUnknownRef.current) return false;");
    expect(source).toContain("onDisconnect={disconnect}");
    expect(source).toContain('if (["connection", "report", "capture"].includes(busyRef.current || "")) return;');
    expect(source).toContain('accountLabel: connectionStatus.accountLabel || catalog?.company.name || null');
    expect(source).not.toMatch(/nativeConnection|KeyPrompt|keychain|127\.0\.0\.1|localhost/);
    expect(source.indexOf("await getTimeTrackerConnectionStatus(controller.signal)")).toBeLessThan(source.indexOf("await loadTimeTrackerCatalog(controller.signal)"));
    expect(source).toContain('if (nextStatus.status !== "connected")');
    expect(source).not.toMatch(/onApply|buildTimeTrackerPreview|createTimeTrackerDraft|validPeriod|не длиннее 93/);
    expect(source).not.toContain('"2026-11-11"');
  });

  it.each(["server_unavailable", "request_timeout", "request_cancelled", "invalid_response", "response_too_large", "time_tracker_request_failed"])("requires authoritative GET after ambiguous mutation failure %s", code => {
    expect(isTimeTrackerMutationOutcomeUnknown(new TimeTrackerConnectionError(code, "safe"))).toBe(true);
  });

  it.each(["invalid_token", "invalid_account_label", "time_tracker_authorization_failed", "time_tracker_permission_denied", "upstream_rate_limited", "upstream_unavailable", "no_accessible_company"])("preserves existing access after definitive mutation rejection %s", code => {
    expect(isTimeTrackerMutationOutcomeUnknown(new TimeTrackerConnectionError(code, "safe"))).toBe(false);
  });

  it("treats unexpected errors as unknown without reading their messages", () => {
    expect(isTimeTrackerMutationOutcomeUnknown(new Error("private network details"))).toBe(true);
    expect(isTimeTrackerMutationOutcomeUnknown(null)).toBe(true);
  });

  it("masks stale controls, blocks writes and reports, and allows closing after unsuccessful GET read-back", () => {
    const source = readFileSync(new URL("./TimeTrackerConnectDialog.tsx", import.meta.url), "utf8");
    const reconcile = source.slice(source.indexOf("const reconcileConnection ="), source.indexOf("const close ="));
    expect(reconcile).toContain("connectionUnknownRef.current = true");
    expect(reconcile).toContain('setCatalog(null); setProjectId(""); setFrom(""); setTo("")');
    expect(reconcile).toContain("await checkConnection(controller)");
    expect(reconcile).toContain("connectionUnknownRef.current = false");
    expect(reconcile).toContain("if (!isActive(controller)) return;");
    expect(reconcile).not.toMatch(/connectTimeTracker\(|disconnectTimeTracker\(/);
    const catchBranch = reconcile.slice(reconcile.indexOf("} catch"));
    expect(catchBranch).not.toContain("setConnectionUnknown(false)");
    expect(catchBranch).toContain("Закройте и снова откройте окно");
    expect(source).toContain('loadingConnection={connectionUnknown || (busy === "catalog" && !catalog)}');
    expect(source).toContain('loadingCatalog={connectionUnknown || busy === "catalog"}');
    expect(source).toContain('if (busyRef.current || connectionUnknownRef.current || connectionStatus.status !== "connected"');
    const close = source.slice(source.indexOf("const close ="), source.indexOf("const refreshCatalog ="));
    expect(close).not.toContain("connectionUnknownRef");
    expect(source.match(/await reconcileConnection\(controller\)/g)).toHaveLength(2);
    expect(source.match(/connectTimeTracker\(\{ token \}/g)).toHaveLength(1);
    expect(source.match(/await disconnectTimeTracker\(/g)).toHaveLength(1);
    expect(source).toContain("This boolean only clears the entered key; visible status comes exclusively from GET.");
  });
});

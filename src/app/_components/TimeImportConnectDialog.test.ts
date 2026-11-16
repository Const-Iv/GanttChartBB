import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import TimeImportConnectDialog, { type TimeImportConnectDialogProps } from "./TimeImportConnectDialog";

const props = (patch: Partial<TimeImportConnectDialogProps> = {}): TimeImportConnectDialogProps => ({
  source: "time-tracker",
  nativeConnection: { onConnect: async () => true, onCheck: () => {}, blocked: false, message: null },
  connectionStatus: { status: "connected", accountLabel: "Business Booster" },
  companies: [{ id: "company", name: "Business Booster", timezone: "UTC" }],
  projects: [{ id: "project", companyId: "company", name: "MBA Продажи", archived: false }],
  companyId: "company", projectId: "project", from: "2026-11-01", to: "2026-11-16",
  loadingConnection: false, loadingCatalog: false, loadingReport: false, mutatingConnection: false, error: null,
  onCompanyChange: () => {}, onProjectChange: () => {}, onFromChange: () => {}, onToChange: () => {},
  onConnect: async () => true, onRetryCatalog: () => {}, onClose: () => {}, onSubmit: () => {},
  ...patch,
});
const render = (patch: Partial<TimeImportConnectDialogProps> = {}) => renderToStaticMarkup(React.createElement(TimeImportConnectDialog, props(patch)));

describe("shared import connection dialog", () => {
  it("shows the old project and date controls without setup instructions when Time Tracker is connected", () => {
    const markup = render();
    expect(markup).toContain("Connect Time Tracker");
    expect(markup).toContain("Business Booster");
    expect(markup).toContain('role="combobox"');
    expect(markup).toContain('aria-controls="time-tracker-project-search-results"');
    expect(markup).toContain('data-testid="time-tracker-connect-from"');
    expect(markup).toContain('data-testid="time-tracker-connect-to"');
    expect(markup).toContain("Загрузить отчёт");
    expect(markup).toContain("Заменить ключ");
    expect(markup).not.toMatch(/Keychain|связке ключей|company\.read|Открыть защищённое окно|type="password"|Time Doctor|Отключить/);
  });

  it("offers native setup only in disconnected state, with no secret input", () => {
    const markup = render({ connectionStatus: { status: "disconnected" } });
    expect(markup).toContain("Открыть защищённое окно");
    expect(markup).toContain("/settings/api-keys");
    expect(markup).toContain("связке ключей macOS");
    expect(markup).not.toContain("<input");
    expect(markup).not.toContain("time-tracker-connect-project");
  });

  it("blocks a second native prompt after an unknown outcome while allowing connection verification", () => {
    const markup = render({ connectionStatus: { status: "disconnected" }, nativeConnection: { ...props().nativeConnection!, blocked: true, message: "Результат окна неизвестен. Проверьте подключение перед повторным вводом ключа." } });
    expect(markup).toContain("Результат окна неизвестен");
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*data-testid="time-tracker-connect-save-token"/);
    expect(markup).toMatch(/<button(?![^>]*\sdisabled=)[^>]*>Проверить подключение<\/button>/);
  });

  it.each(["missing", "another-company"])("does not submit a %s project", projectId => {
    const markup = render({ projectId, projects: [...props().projects, { id: "archived", companyId: "company", name: "Архив", archived: true }, { id: "another-company", companyId: "other", name: "Другой", archived: false }] });
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*data-testid="time-tracker-connect-submit"/);
  });

  it("keeps archived Time Tracker projects available for historical imports while preserving the old Time Doctor filter", () => {
    const projects = [{ id: "archived", companyId: "company", name: "Архив", archived: true }];
    expect(render({ projectId: "archived", projects })).toContain('<option value="archived" selected="">Архив</option>');
    expect(render({ source: "time-doctor", nativeConnection: undefined, projectId: "archived", projects })).not.toContain('<option value="archived"');
  });

  it("keeps cancellation available during report loading while disabling report submission", () => {
    const markup = render({ loadingReport: true });
    expect(markup).toMatch(/<button(?![^>]*\sdisabled=)[^>]*>Отмена<\/button>/);
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*data-testid="time-tracker-connect-submit"/);
  });

  it("uses the shared project invalidation, aligned dates and focus restoration paths", () => {
    const source = readFileSync(new URL("./TimeImportConnectDialog.tsx", import.meta.url), "utf8");
    expect(source).toContain('if (selectedProject && nextValue !== selectedProject.name) onProjectChange("")');
    expect(source).toContain("projectSearch === selectedProject.name");
    expect(source).toContain("alignDateRangeOnBoundaryChange(");
    expect(source).toContain('applyTimeDoctorDateRangeBoundary("start", value)');
    expect(source).toContain('applyTimeDoctorDateRangeBoundary("end", value)');
    expect(source).toContain("if (calendarOpen) return;");
    expect(source).toContain("previousFocus?.focus()");
  });
});

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import TimeImportConnectDialog, { type TimeImportConnectDialogProps } from "./TimeImportConnectDialog";

const props = (patch: Partial<TimeImportConnectDialogProps> = {}): TimeImportConnectDialogProps => ({
  source: "time-tracker",
  connectionStatus: { status: "connected", accountLabel: "Business Booster" },
  companies: [{ id: "company", name: "Business Booster", timezone: "UTC" }],
  projects: [{ id: "project", companyId: "company", name: "MBA Продажи", archived: false }],
  companyId: "company", projectId: "project", from: "2026-11-01", to: "2026-11-16",
  loadingConnection: false, loadingCatalog: false, loadingReport: false, mutatingConnection: false, error: null,
  onCompanyChange: () => {}, onProjectChange: () => {}, onFromChange: () => {}, onToChange: () => {},
  onConnect: async () => true, onDisconnect: async () => {}, onRetryCatalog: () => {}, onClose: () => {}, onSubmit: () => {},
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
    expect(markup).toContain("Отключить");
    expect(markup).not.toMatch(/Keychain|связке ключей|company\.read|Открыть защищённое окно|type="password"|Time Doctor/);
  });

  it("offers native setup only in disconnected state, with no secret input", () => {
    const markup = render({ connectionStatus: { status: "disconnected" }, nativeConnection: { onConnect: async () => true, onCheck: () => {}, blocked: false, message: null } });
    expect(markup).toContain("Открыть защищённое окно");
    expect(markup).toContain("/settings/api-keys");
    expect(markup).toContain("связке ключей macOS");
    expect(markup).not.toContain("<input");
    expect(markup).not.toContain("time-tracker-connect-project");
  });

  it("blocks a second native prompt after an unknown outcome while allowing connection verification", () => {
    const markup = render({ connectionStatus: { status: "disconnected" }, nativeConnection: { onConnect: async () => true, onCheck: () => {}, blocked: true, message: "Результат окна неизвестен. Проверьте подключение перед повторным вводом ключа." } });
    expect(markup).toContain("Результат окна неизвестен");
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*data-testid="time-tracker-connect-save-token"/);
    expect(markup).toMatch(/<button(?![^>]*\sdisabled=)[^>]*>Проверить подключение<\/button>/);
  });

  it.each(["missing", "another-company"])("does not submit a %s project", projectId => {
    const markup = render({ projectId, projects: [...props().projects, { id: "archived", companyId: "company", name: "Архив", archived: true }, { id: "another-company", companyId: "other", name: "Другой", archived: false }] });
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*data-testid="time-tracker-connect-submit"/);
  });

  it.each(["time-tracker", "time-doctor"] as const)("filters archived projects for %s", source => {
    const projects = [{ id: "archived", companyId: "company", name: "Архив", archived: true }];
    const markup = render({ source, projectId: "archived", projects });
    expect(markup).not.toContain('<option value="archived"');
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*data-testid="(?:time-tracker|time-doctor)-connect-submit"/);
  });

  it.each(["loadingReport", "mutatingConnection"] as const)("blocks cancellation and submission during %s for both providers", operation => {
    for (const source of ["time-tracker", "time-doctor"] as const) {
      const markup = render({ source, [operation]: true });
      expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Отмена<\/button>/);
      expect(markup).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Закрыть подключение/);
      expect(markup).toMatch(/<button[^>]*disabled=""[^>]*data-testid="(?:time-tracker|time-doctor)-connect-submit"/);
    }
  });

  it("uses the personal masked API-key form for server Time Tracker without legacy JWT or native setup", () => {
    const markup = render({ connectionStatus: { status: "disconnected" } });
    expect(markup).toContain("Личный Time Tracker API-ключ");
    expect(markup).toContain('data-testid="time-tracker-connect-token"');
    expect(markup).toContain('type="password"');
    expect(markup).toContain("company.read, projects.read, people.read, tasks.read, time.read");
    expect(markup).toContain("Подключить");
    expect(markup).not.toMatch(/legacy JWT|Time Doctor|macOS|защищённое окно|связке ключей/);
  });

  it("preserves the exact Time Doctor token label and helper", () => {
    const markup = render({ source: "time-doctor", connectionStatus: { status: "disconnected" } });
    expect(markup).toContain("Личный Time Doctor API-токен");
    expect(markup).toContain('data-testid="time-doctor-connect-token"');
    expect(markup).toContain("Нужен legacy JWT пользователя Time Doctor с доступом к Open API. Пароль и код 2FA сюда вводить нельзя.");
    expect(markup).not.toContain("company.read");
  });

  it("offers reconnect with the same API-key form", () => {
    const markup = render({ connectionStatus: { status: "reconnect_required" } });
    expect(markup).toContain("Требуется переподключение");
    expect(markup).toContain("Переподключить");
    expect(markup).toContain("Личный Time Tracker API-ключ");
    expect(markup).not.toContain("time-tracker-connect-project-search");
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

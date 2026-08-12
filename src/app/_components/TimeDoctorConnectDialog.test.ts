import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import TimeDoctorConnectDialog, {
  filterTimeDoctorProjects,
  formatTimeDoctorDateKey,
  parseTimeDoctorDateKey,
  TIME_DOCTOR_PROJECT_SEARCH_LIMIT,
} from "./TimeDoctorConnectDialog";
import type { TimeDoctorConnectionStatus } from "@/lib/timeDoctorConnection";

const renderDialog = (connectionStatus: TimeDoctorConnectionStatus) => renderToStaticMarkup(
  React.createElement(TimeDoctorConnectDialog, {
    connectionStatus,
    companies: [{ id: "company-1", name: "Company", timezone: "UTC" }],
    projects: [{ id: "project-1", name: "Project", companyId: "company-1", archived: false }],
    companyId: "company-1",
    projectId: "project-1",
    from: "2026-07-28",
    to: "2026-07-28",
    loadingConnection: false,
    loadingCatalog: false,
    loadingReport: false,
    mutatingConnection: false,
    error: null,
    onCompanyChange: () => {},
    onProjectChange: () => {},
    onFromChange: () => {},
    onToChange: () => {},
    onConnect: async () => true,
    onDisconnect: async () => {},
    onRetryCatalog: () => {},
    onClose: () => {},
    onSubmit: () => {},
  }),
);

describe("TimeDoctorConnectDialog connection states", () => {
  it("shows a masked personal-token form while disconnected", () => {
    const markup = renderDialog({ status: "disconnected" });
    expect(markup).toContain("Не подключено");
    expect(markup).toContain('data-testid="time-doctor-connect-token"');
    expect(markup).toContain('type="password"');
    expect(markup).toContain("Подключить");
    expect(markup).not.toContain("time-doctor-connect-project");
    expect(markup).not.toContain("локальному companion");
  });

  it("shows safe status and replacement controls without rendering a token", () => {
    const markup = renderDialog({
      status: "connected",
      authType: "legacy_jwt",
      accountLabel: "Рабочий аккаунт",
      lastVerifiedAt: "2026-07-29T12:00:00.000Z",
    });
    expect(markup).toContain("Подключено");
    expect(markup).toContain("Рабочий аккаунт");
    expect(markup).toContain("Заменить токен");
    expect(markup).toContain("Отключить");
    expect(markup).toContain('data-testid="time-doctor-connect-project"');
    expect(markup).toContain('data-testid="time-doctor-connect-project-search"');
    expect(markup).toContain('role="combobox"');
    expect(markup).toContain('aria-autocomplete="list"');
    expect(markup).toContain('aria-controls="time-doctor-project-search-results"');
    expect(markup).not.toContain('data-testid="time-doctor-connect-token"');
  });

  it("requests a replacement token when reconnect is required", () => {
    const markup = renderDialog({
      status: "reconnect_required",
      authType: "legacy_jwt",
      accountLabel: null,
      lastVerifiedAt: "2026-07-29T12:00:00.000Z",
    });
    expect(markup).toContain("Требуется переподключение");
    expect(markup).toContain('data-testid="time-doctor-connect-token"');
    expect(markup).toContain("Переподключить");
    expect(markup).not.toContain("time-doctor-connect-project");
  });
});

describe("filterTimeDoctorProjects", () => {
  const projects = [
    { id: "1", name: "  MBA   Продажи", companyId: "company-1", archived: false },
    { id: "2", name: "Практикум MBA Продажи", companyId: "company-1", archived: false },
    { id: "3", name: "mba Маркетинг", companyId: "company-1", archived: false },
    { id: "4", name: "Другой проект", companyId: "company-1", archived: false },
  ];

  it("normalizes case and whitespace and ranks prefix matches before substring matches", () => {
    expect(filterTimeDoctorProjects(projects, "  MBA   ПРОДАЖИ  ").map(project => project.id)).toEqual(["1", "2"]);
    expect(filterTimeDoctorProjects(projects, "mBa").map(project => project.id)).toEqual(["1", "3", "2"]);
  });

  it("preserves catalog order inside the same rank and limits visible suggestions", () => {
    const manyProjects = Array.from({ length: TIME_DOCTOR_PROJECT_SEARCH_LIMIT + 3 }, (_, index) => ({
      id: `project-${index}`,
      name: `Курс ${index}`,
      companyId: "company-1",
      archived: false,
    }));

    expect(filterTimeDoctorProjects(manyProjects, "курс").map(project => project.id)).toEqual(
      manyProjects.slice(0, TIME_DOCTOR_PROJECT_SEARCH_LIMIT).map(project => project.id)
    );
  });

  it("returns no suggestions for an empty or unmatched query", () => {
    expect(filterTimeDoctorProjects(projects, "   ")).toEqual([]);
    expect(filterTimeDoctorProjects(projects, "нет совпадений")).toEqual([]);
  });
});

describe("Time Doctor project date keys", () => {
  it.each(["Pacific/Kiritimati", "America/Los_Angeles"])(
    "keeps the selected calendar day in browser timezone %s",
    browserTimeZone => {
      const originalTimeZone = process.env.TZ;
      process.env.TZ = browserTimeZone;
      try {
        const selected = parseTimeDoctorDateKey("2026-08-11");

        expect(selected?.toISOString()).toBe("2026-08-11T12:00:00.000Z");
        expect(formatTimeDoctorDateKey(selected)).toBe("2026-08-11");
      } finally {
        if (originalTimeZone === undefined) delete process.env.TZ;
        else process.env.TZ = originalTimeZone;
      }
    },
  );

  it("rejects empty and impossible calendar dates", () => {
    expect(parseTimeDoctorDateKey("")).toBeNull();
    expect(parseTimeDoctorDateKey("2026-02-31")).toBeNull();
    expect(formatTimeDoctorDateKey(null)).toBe("");
  });
});

import { describe, expect, it } from "vitest";
import {
  buildTimeDoctorApiVirtualFileName,
  serializeTimeDoctorApiReportToCsv,
  type TimeDoctorApiReport,
} from "./timeDoctorApiSource";
import { buildTimeDoctorImportPreview } from "./timeDoctorImportPlanner";

const report: TimeDoctorApiReport = {
  companyId: "company-1",
  companyTimezone: "Asia/Qatar",
  projectId: "project-1",
  projectName: "Разработка, нового \"ББ\"",
  from: "2026-07-22",
  to: "2026-07-22",
  rows: [
    {
      projectId: "project-1",
      projectName: "Разработка, нового \"ББ\"",
      userId: "user-1",
      userName: "Иван, Иванов",
      taskId: "task-1",
      taskName: "Анализ \"API\"",
      date: "2026-07-22",
      timeSeconds: 3661,
    },
  ],
};

describe("timeDoctorApiSource", () => {
  it("serializes companion rows into the existing Time Doctor CSV contract", () => {
    expect(serializeTimeDoctorApiReportToCsv(report)).toBe(
      [
        "Project,User,Task,Date,Time Tracked (Digital)",
        '"Разработка, нового ""ББ""","Иван, Иванов","Анализ ""API""",07/22/2026,1:01:01',
      ].join("\n")
    );
    expect(buildTimeDoctorApiVirtualFileName(report)).toBe("time-doctor-api_2026-07-22_2026-07-22.csv");
  });

  it("feeds the same planner as a canonical CSV file", () => {
    const csvText = serializeTimeDoctorApiReportToCsv(report);
    const preview = buildTimeDoctorImportPreview({
      csvText,
      fileName: buildTimeDoctorApiVirtualFileName(report),
      tasks: [],
      assignments: [],
      groups: [],
      resources: [],
      timeDoctorProjectName: report.projectName,
      importGroupLabel: "Импорт 22.07.2026",
      getMappedGroupName: () => null,
    });

    expect(preview.decisions).toHaveLength(1);
    expect(preview.decisions[0]).toMatchObject({
      sourceProjectName: report.projectName,
      resourceName: "Иван, Иванов",
      sourceTaskName: 'Анализ "API"',
      isForeignProject: false,
    });
    expect(preview.decisions[0].totalHours).toBeCloseTo(3661 / 3600, 4);

    const manualPreview = buildTimeDoctorImportPreview({
      csvText: [
        "Project,User,Task,Date,Time Tracked (Digital)",
        '"Разработка, нового ""ББ""","Иван, Иванов","Анализ ""API""",07/22/2026,1:01:01',
      ].join("\n"),
      fileName: "manual.csv",
      tasks: [],
      assignments: [],
      groups: [],
      resources: [],
      timeDoctorProjectName: report.projectName,
      importGroupLabel: "Импорт 22.07.2026",
      getMappedGroupName: () => null,
    });
    const selectPlannerOutcome = (value: typeof preview) =>
      value.decisions.map(decision => ({
        sourceProjectName: decision.sourceProjectName,
        sourceTaskName: decision.sourceTaskName,
        resourceName: decision.resourceName,
        incomingDaily: decision.incomingDaily,
        totalHours: decision.totalHours,
        include: decision.include,
        isForeignProject: decision.isForeignProject,
        autoSkipKind: decision.autoSkipKind,
      }));
    expect(selectPlannerOutcome(preview)).toEqual(selectPlannerOutcome(manualPreview));
  });

  it("uses the selected catalog name even when a worklog row has a stale name", () => {
    const csv = serializeTimeDoctorApiReportToCsv({
      ...report,
      projectName: "Новое имя",
      rows: [{ ...report.rows[0], projectName: "Старое имя" }],
    });
    expect(csv).toContain("Новое имя");
    expect(csv).not.toContain("Старое имя");
  });

  it("rejects rows from another project before they reach the planner", () => {
    expect(() =>
      serializeTimeDoctorApiReportToCsv({
        ...report,
        rows: [{ ...report.rows[0], projectId: "project-2" }],
      })
    ).toThrow("different project");
  });

  it("rejects invalid ranges and non-positive durations", () => {
    expect(() => serializeTimeDoctorApiReportToCsv({ ...report, from: "2026-07-23" })).toThrow(
      "must not exceed"
    );
    expect(() =>
      serializeTimeDoctorApiReportToCsv({
        ...report,
        rows: [{ ...report.rows[0], timeSeconds: 0 }],
      })
    ).toThrow("positive integer");
  });
});

import { describe, expect, it } from "vitest";

import {
  hasBlockingColumnIssues,
  parseImportDate,
  resolveImportColumns,
  type ImportSchemaProfile,
} from "@/lib/import/columnResolver";

const profile: ImportSchemaProfile = {
  id: "resolver-test",
  minHeaderMatches: 2,
  roles: [
    {
      role: "project",
      required: true,
      canonicalIndex: 0,
      standardHeaders: ["project"],
    },
    {
      role: "task",
      required: true,
      canonicalIndex: 1,
      standardHeaders: ["task"],
    },
    {
      role: "date",
      required: true,
      canonicalIndex: 2,
      standardHeaders: ["date"],
      sampleScore: ({ columnValues }) => {
        const nonEmpty = columnValues.filter(Boolean);
        if (nonEmpty.length === 0) return 0;
        const matches = nonEmpty.filter((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)).length;
        return matches / nonEmpty.length;
      },
    },
    {
      role: "time",
      required: true,
      canonicalIndex: 3,
      standardHeaders: ["time"],
      sampleScore: ({ columnValues }) => {
        const nonEmpty = columnValues.filter(Boolean);
        if (nonEmpty.length === 0) return 0;
        const matches = nonEmpty.filter((value) => /^\d+:\d{2}$/.test(value)).length;
        return matches / nonEmpty.length;
      },
    },
  ],
};

describe("columnResolver", () => {
  it("разруливает двусмысленные import-даты по separator-aware правилу", () => {
    expect(parseImportDate("4/6/26")).toEqual(new Date(2026, 5, 4));
    expect(parseImportDate("4/6/26", { slashOrder: "mdy" })).toEqual(new Date(2026, 3, 6));
    expect(parseImportDate("06.04.2026")).toEqual(new Date(2026, 3, 6));
    expect(parseImportDate("24/3/26")).toEqual(new Date(2026, 2, 24));
    expect(parseImportDate("2026-04-06")).toEqual(new Date(2026, 3, 6));
  });

  it("определяет переставленные колонки по заголовкам", () => {
    const rows = [
      ["Time", "Task", "Project", "Date"],
      ["1:30", "Подготовка ТЗ", "Разработка нового ББ", "2026-03-10"],
    ];

    const result = resolveImportColumns({ rows, profile });

    expect(result.hasHeader).toBe(true);
    expect(result.resolvedColumnMap.project).toBe(2);
    expect(result.resolvedColumnMap.task).toBe(1);
    expect(result.resolvedColumnMap.date).toBe(3);
    expect(result.resolvedColumnMap.time).toBe(0);
    expect(hasBlockingColumnIssues(result.issues)).toBe(false);
  });

  it("не молча принимает fallback без явного подтверждения", () => {
    const rows = [
      ["Разработка нового ББ", "Подготовка ТЗ", "2026-03-10", "1:30"],
      ["Разработка нового ББ", "Подготовка ТЗ", "2026-03-11", "2:00"],
    ];

    const result = resolveImportColumns({ rows, profile });

    expect(result.hasHeader).toBe(false);
    expect(result.resolvedColumnMap.project).toBe(0);
    expect(result.resolvedColumnMap.task).toBe(1);
    expect(result.resolvedColumnMap.date).toBe(2);
    expect(result.resolvedColumnMap.time).toBe(3);
    expect(hasBlockingColumnIssues(result.issues)).toBe(true);
    expect(result.issues.some((issue) => issue.code === "low-confidence")).toBe(true);
  });

  it("снимает blocking issue после явного override даже при fallback-сценарии", () => {
    const rows = [
      ["Разработка нового ББ", "Подготовка ТЗ", "2026-03-10", "1:30"],
      ["Разработка нового ББ", "Подготовка ТЗ", "2026-03-11", "2:00"],
    ];

    const result = resolveImportColumns({
      rows,
      profile,
      overrides: {
        project: 0,
        task: 1,
        date: 2,
        time: 3,
      },
    });

    expect(result.columns.project?.source).toBe("override");
    expect(result.columns.task?.source).toBe("override");
    expect(result.columns.date?.source).toBe("override");
    expect(result.columns.time?.source).toBe("override");
    expect(hasBlockingColumnIssues(result.issues)).toBe(false);
  });

  it("помечает неоднозначный заголовок как blocking ambiguity, а не выбирает его молча", () => {
    const rows = [
      ["Project", "Task", "Date", "Date", "Time"],
      ["Разработка нового ББ", "Подготовка ТЗ", "2026-03-10", "2026-03-10", "1:30"],
    ];

    const result = resolveImportColumns({ rows, profile });

    expect(result.resolvedColumnMap.date).toBe(2);
    expect(
      result.issues.some(
        (issue) =>
          issue.role === "date" &&
          issue.code === "ambiguous" &&
          issue.severity === "blocking" &&
          issue.candidateIndexes.includes(2) &&
          issue.candidateIndexes.includes(3),
      ),
    ).toBe(true);
    expect(hasBlockingColumnIssues(result.issues)).toBe(true);
  });

  it("понимает синонимы заголовков и не требует fallback для стандартного кейса", () => {
    const synonymProfile: ImportSchemaProfile = {
      id: "resolver-synonym-test",
      minHeaderMatches: 2,
      roles: [
        {
          role: "task",
          required: true,
          canonicalIndex: 0,
          standardHeaders: ["task"],
          synonymHeaders: ["задача"],
        },
        {
          role: "amount",
          required: true,
          canonicalIndex: 1,
          standardHeaders: ["amount"],
          synonymHeaders: ["стоимость", "cost"],
        },
      ],
    };
    const rows = [
      ["Задача", "Стоимость"],
      ["Подготовка ТЗ", "1250"],
    ];

    const result = resolveImportColumns({ rows, profile: synonymProfile });

    expect(result.hasHeader).toBe(true);
    expect(result.columns.task?.source).toBe("header-synonym");
    expect(result.columns.amount?.source).toBe("header-synonym");
    expect(result.resolvedColumnMap.task).toBe(0);
    expect(result.resolvedColumnMap.amount).toBe(1);
    expect(hasBlockingColumnIssues(result.issues)).toBe(false);
  });
});

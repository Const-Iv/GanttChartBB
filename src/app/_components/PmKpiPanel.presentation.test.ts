import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  formatPmKpiReportingPeriodLabel,
  resolveInitialPmKpiScope,
} from "@/app/_components/PmKpiPanel";
import { parseProjectDateKey } from "@/lib/schedule/projectTimeZone";

describe("PmKpiPanel presentation", () => {
  it("shows execution and spent hours as three distinct columns with a trusted source line", () => {
    const source = readFileSync(path.resolve(process.cwd(), "src/app/_components/PmKpiPanel.tsx"), "utf8");

    expect(source).toContain("Выполнение проекта");
    expect(source).toContain("План выполнения");
    expect(source).toContain("Факт выполнения");
    expect(source).toContain("Затрачено часов");
    expect(source).toContain('const displayResult = scopeKind === "project" ? projectResult : result');
    expect(source).toContain("displayResult.sources.taskPlan.sourceProjectRevision ?? displayResult.revision.projectRevision");
    expect(source).toContain("displayResult.cutoff");
    expect(source).toContain("недостаточно исторических данных");
    expect(source).toContain('{ value: "custom", label: "Свои даты" }');
    expect(source).toContain('`custom:${startDate}:${endDate}`');
    expect(source).toContain('data-testid="pm-kpi-custom-range"');
    expect(source).toContain("const requestId = ++refreshRequestRef.current");
    expect(source).toContain("if (requestId === refreshRequestRef.current) setResult(nextResult)");
    expect(source).toContain('if (scopeKind !== "project") setResult(null)');
    expect(source).toContain("const refreshProjectRef = useRef(onRefreshProject)");
    expect(source).toContain('if (scopeKind !== "project" || stale) return');
    expect(source).toContain("void refreshProjectRef.current()");
    expect(source).not.toContain("UTC+3");
  });

  it("shows canonical inclusive dates in every configured period option", () => {
    expect(formatPmKpiReportingPeriodLabel({
      id: "week-26",
      kind: "week",
      label: "Неделя ОГ 26/27 · 2.2.1",
      startDate: parseProjectDateKey("2026-08-18"),
      endDate: parseProjectDateKey("2026-08-24"),
      order: 1,
    })).toBe("Неделя ОГ 26/27 · 2.2.1 · 18.08.2026–24.08.2026");

    const source = readFileSync(path.resolve(process.cwd(), "src/app/_components/PmKpiPanel.tsx"), "utf8");
    expect(source).toContain("formatPmKpiReportingPeriodLabel(period)");
    expect(source).toContain("Даты «с» и «по» включены.");
    expect(source).toContain('data-testid="pm-kpi-custom-range"');
  });

  it("opens the canonical week containing today and falls back to the project", () => {
    const weeks = [
      {
        id: "week-current",
        kind: "week" as const,
        label: "Текущая неделя",
        startDate: parseProjectDateKey("2026-08-19"),
        endDate: parseProjectDateKey("2026-08-25"),
        order: 2,
      },
      {
        id: "week-next",
        kind: "week" as const,
        label: "Следующая неделя",
        startDate: parseProjectDateKey("2026-08-26"),
        endDate: parseProjectDateKey("2026-09-01"),
        order: 3,
      },
    ];

    expect(resolveInitialPmKpiScope(weeks, parseProjectDateKey("2026-08-19"))).toEqual({
      scopeKind: "week",
      scopeKey: "week-current",
    });
    expect(resolveInitialPmKpiScope(weeks, parseProjectDateKey("2026-08-25"))).toEqual({
      scopeKind: "week",
      scopeKey: "week-current",
    });
    expect(resolveInitialPmKpiScope(weeks, parseProjectDateKey("2026-08-18"))).toEqual({
      scopeKind: "project",
      scopeKey: "project",
    });
  });

  it("initializes the selected scope once so later user choices are not overwritten", () => {
    const source = readFileSync(path.resolve(process.cwd(), "src/app/_components/PmKpiPanel.tsx"), "utf8");

    expect(source).toContain("const [initialScope] = useState(() => resolveInitialPmKpiScope(reportingPeriods))");
    expect(source).not.toMatch(/useEffect\(\(\) => \{[\s\S]*resolveInitialPmKpiScope/);
  });
});

import { buildLargeProjectFixture } from "@/lib/perf/largeProjectFixture";
import type { ProjectSnapshot } from "@/lib/types";

export const buildProjectOpenPerformanceFixture = (): ProjectSnapshot => {
  const fixture = buildLargeProjectFixture();
  return {
    projectName: "QA Large Project Open Performance",
    projectStartDate: new Date("2026-01-05T00:00:00.000Z"),
    tasksData: fixture.tasks,
    groups: fixture.groups,
    roles: [],
    taskTypes: [{ id: "large-task-type", name: "Large task", preferredRoleIds: [] }],
    workNorms: fixture.workNorms,
    epicTemplates: [],
    resources: fixture.resources,
    resourceRates: [],
    resourceLoads: [],
    resourcePayments: [],
    importHistory: [],
    serviceExpenses: [],
    assignments: fixture.assignments,
    resourceCalendars: fixture.resourceCalendars,
    reportingPeriods: [],
    weeklyProfile: null,
    weeklyReportHistory: [],
    weeklyReportLineConfig: [],
  };
};

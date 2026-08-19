import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const pageSource = () => readFileSync(path.resolve(process.cwd(), "src/app/page.tsx"), "utf8");

describe("Gantt task name readability contracts", () => {
  it("renders a full-name popover for clipped Gantt labels", () => {
    const source = pageSource();

    expect(source).toContain('"data-gantt-full-name-trigger": "true"');
    expect(source).toContain('data-testid="gantt-full-name-popover"');
    expect(source).toContain("openGanttFullNamePopover");
  });

  it("lets users resize the sticky task-name column and persists the width in view state", () => {
    const source = pageSource();

    expect(source).toContain('data-testid="gantt-name-width-resize-handle"');
    expect(source).toContain('updateWorkspaceViewField("ganttTaskNameWidth"');
    expect(source).toContain("ganttTaskNameWidthPx");
  });

  it("keeps period Preview comparison optional and indexes task deltas once", () => {
    const source = pageSource();

    expect(source).toContain("const [showPeriodPlanningComparison, setShowPeriodPlanningComparison] = useState(false)");
    expect(source).toContain("periodPlanningTaskDeltaById = useMemo");
    expect(source).toContain('data-testid="period-planning-gantt-comparison-toggle"');
    expect(source).toContain('data-testid="period-planning-gantt-comparison-legend"');
    expect(source).toContain('data-period-planning-comparison-bar="baseline"');
    expect(source).toContain('data-period-planning-comparison-bar="candidate"');
    expect(source).toContain("comparison.sourceProjectRevision !== projectRevisionRef.current");
    expect(source).toContain('data-testid="period-planning-gantt-reveal-rows"');
    expect(source).toContain("comparisonDateTimes");
    expect(source).toContain('setActiveTab("gantt")');
  });

  it("keeps a returnable Preview session above Gantt and restores it from the project draft", () => {
    const source = pageSource();

    expect(source).toContain("periodPlanningComparisonSession");
    expect(source).toContain("periodPlanningPreviewParked");
    expect(source).toContain("readPeriodPlanningComparisonDraftSession");
    expect(source).not.toContain("writePeriodPlanningDraft(patchPeriodPlanningDraftUi");
    expect(source).toContain('data-testid="period-planning-gantt-comparison-session"');
    expect(source).toContain("Сравнение с Preview ·");
    expect(source).toContain("Вернуться в Preview");
    expect(source).toContain('aria-label="Вернуться в Preview планирования периода с сохранённым черновиком"');
    expect(source).toContain('setActiveTab("planning")');
    expect(source).not.toContain("returningToPeriodPlanningPreviewRef");
    expect(source).toContain('(activeTab === "planning" && !workspaceBackgroundTabBlocked) ||');
    expect(source).toContain("periodPlanningComparisonSession || periodPlanningPreviewParked");
    expect(source).toContain("calculationStatus={projectCalculationState.status}");
    expect(source).not.toContain("}, [periodPlanningComparisonSession, projectId]);");
    expect(source).not.toContain("Черновик планирования сохранён локально");
    expect(source).not.toContain('}, [projectId, snapshotRevision]);');
  });

  it("keeps secondary Gantt controls visible without an empty More disclosure", () => {
    const source = pageSource();

    expect(source).toContain('data-testid="gantt-toolbar-secondary-row"');
    expect(source).toContain('data-testid="gantt-timeline-scale-switch"');
    expect(source).toContain('data-testid="gantt-collapse-controls"');
    expect(source).toContain('data-testid="gantt-toolbar-checkboxes"');
    expect(source).not.toContain('data-testid="gantt-more-menu"');
    expect(source).not.toMatch(/<summary[^>]*>Ещё<\/summary>/);
  });

  it("maps canonical UTC+3 reporting boundaries to project calendar dates before UI positioning", () => {
    const source = pageSource();

    expect(source).toContain("toLocalReportingDate");
    expect(source).toContain("toReportingUiDate(period.startDate)");
    expect(source).toContain("toReportingUiDate(period.endDate)");
    expect(source).not.toMatch(/getDayIndexFromDate\(new Date\(period\.(?:startDate|endDate)\)\)/);
  });

  it("serializes scenario transfer behind pending writes and applies the final revision first", () => {
    const source = pageSource();
    const transferStart = source.indexOf("const convertScenarioToProject = async");
    const transferEnd = source.indexOf("const requestScenarioToProjectConvert", transferStart);
    const transferBlock = source.slice(transferStart, transferEnd);
    const drainIndex = transferBlock.indexOf("await drainPendingProjectWrites()");
    const commitIndex = transferBlock.indexOf("await commitScenarioTransferPlan(");
    const revisionIndex = transferBlock.indexOf(
      "projectRevisionRef.current = result.acknowledgment.projectRevision"
    );
    const localStateIndex = transferBlock.indexOf("setGroups(groupsNext)");

    expect(transferStart).toBeGreaterThanOrEqual(0);
    expect(transferEnd).toBeGreaterThan(transferStart);
    expect(drainIndex).toBeGreaterThanOrEqual(0);
    expect(commitIndex).toBeGreaterThan(drainIndex);
    expect(revisionIndex).toBeGreaterThan(commitIndex);
    expect(localStateIndex).toBeGreaterThan(revisionIndex);
  });
});

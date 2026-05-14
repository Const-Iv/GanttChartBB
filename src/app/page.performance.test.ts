import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const pageSource = () => readFileSync(path.resolve(process.cwd(), "src/app/page.tsx"), "utf8");
const expectSourceToInclude = (source: string, snippet: string) => {
  expect(source.includes(snippet), `missing source snippet: ${snippet}`).toBe(true);
};

describe("app page performance contracts", () => {
  it("gates heavy budget models behind the active Budget tab", () => {
    const source = pageSource();

    expectSourceToInclude(source, 'const isBudgetTabActive = activeTab === "budget";');
    expectSourceToInclude(source, "if (!isBudgetTabActive) return [];");
    expectSourceToInclude(source, "if (!isBudgetTabActive) return createEmptyBudgetSummary();");
    expectSourceToInclude(source, "if (!isBudgetTabActive) return createEmptyPaymentReconciliationSummary();");
  });

  it("memoizes Budget assignment sort and filter work", () => {
    const source = pageSource();

    expectSourceToInclude(source, "const budgetDetailRows = useMemo(");
    expectSourceToInclude(source, "applyTableSortAndFilter(");
  });

  it("renders Budget assignment details in bounded batches", () => {
    const source = pageSource();

    expectSourceToInclude(source, "BUDGET_DETAIL_ROW_RENDER_BATCH_SIZE");
    expectSourceToInclude(source, "const visibleBudgetDetailRows = useMemo(");
    expectSourceToInclude(source, "budgetDetailHasMoreRows");
  });

  it("renders large Gantt task lists progressively", () => {
    const source = pageSource();

    expectSourceToInclude(source, "GANTT_GROUPED_ROW_RENDER_INITIAL_LIMIT");
    expectSourceToInclude(source, "GANTT_GROUPED_ROOT_RENDER_INITIAL_LIMIT");
    expectSourceToInclude(source, "GANTT_FLAT_ROW_RENDER_INITIAL_LIMIT");
    expectSourceToInclude(source, "childrenByParentId: renderedChildrenByParentId");
    expectSourceToInclude(source, "rootTasksByGroupId: renderedRootTasksByGroupId");
    expectSourceToInclude(source, "const renderedTimelineTasks = useMemo(");
    expectSourceToInclude(source, "ganttGroupedRenderedRowCount");
    expectSourceToInclude(source, "ganttGroupedRenderComplete");
    expectSourceToInclude(source, "ganttGroupedHasMoreRows");
    expectSourceToInclude(source, "ganttFlatHasMoreRows");
  });

  it("does not rebuild full history snapshots for view-only changes", () => {
    const source = pageSource();

    expectSourceToInclude(source, "workspaceDomainRevision");
    expectSourceToInclude(source, "createSnapshotRef.current()");
    expectSourceToInclude(source, "[activeHistoryScope, workspaceDomainRevision]");
  });
});

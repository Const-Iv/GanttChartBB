import { describe, expect, it } from "vitest";
import { buildPlanningDataReviewPrompt, defaultPlanningDataSelection, normalizePlanningDataSelection } from "./planningDataReview";
import evidence from "./planningDataReviewEvidence.json";

describe("planning data review scope", () => {
  it("requires an explicit opt-in and drops unknown decisions", () => {
    expect(buildPlanningDataReviewPrompt(defaultPlanningDataSelection())).not.toContain("явной командой");
    expect(normalizePlanningDataSelection({ enabled: ["unknown", "issue-priority", "issue-priority"], comments: { "issue-priority": "мой выбор", unknown: "чужое" } })).toEqual({
      enabled: ["issue-priority"], options: { "issue-priority": "recommended", "issue-destination": "recommended" }, comments: { "issue-priority": "мой выбор" },
    });
  });
  it("binds the prompt to selected decisions, comments, worktree and shared safety boundaries", () => {
    const prompt = buildPlanningDataReviewPrompt({ enabled: ["issue-destination"], options: {}, comments: { "issue-destination": "Фокус на остатке" } });
    expect(prompt).toContain("Переход должен объяснять доступное действие");
    expect(prompt).not.toContain("Показывать то, что мешает расчёту");
    expect(prompt).toContain("Комментарий владельца: Фокус на остатке");
    expect(prompt).toContain("20261007-141551-4fc0/gantt-bb-plan");
    expect(prompt).toContain("Не создавай новый worktree");
    expect(prompt).toContain("не принимать историю автоматически");
    const headings = ["Контекст выполнения", "Связь с charter", "Цель", "Выбранные решения", "Границы", "Definition of Done", "Порядок работы", "явной командой"];
    expect(headings.map(title => prompt.indexOf(title))).toEqual(headings.map(title => prompt.indexOf(title)).sort((a, b) => a - b));
  });
  it("has runtime evidence that distinguishes unfinished blockers from completed history", () => {
    expect(evidence.blockers).toHaveLength(8);
    expect(evidence.blockers.every(row => row.status === "in-progress" && row.code === "missing_remaining_estimate")).toBe(true);
    expect(Object.values(evidence.historyGroups).reduce((a, b) => a + b, 0)).toBe(evidence.warningCount);
    expect(evidence.historySample.status).toBe("done");
    expect(evidence.validation).toMatchObject({ afterQuestions: 8, afterWarnings: 0, protectedFieldsUnchanged: true, idempotent: true });
  });
});

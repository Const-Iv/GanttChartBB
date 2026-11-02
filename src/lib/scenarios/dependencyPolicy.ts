import { shiftWorkingDays } from "@/lib/schedule/dates";
import { addProjectCalendarDays, normalizeProjectDate, parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import type { DependencyType, ScenarioCalculatedSlot, ScenarioLine } from "@/lib/types";
import { getScenarioLineUnits } from "./lineMath";
import { getScenarioUnitKey } from "./scenarioSchedulingOrder";

export type ScenarioUnitDependency = { key: string; type: DependencyType; lag: number };
export type ScenarioDependencyWindow = Pick<ScenarioCalculatedSlot, "startDate" | "endDate">;
export const isSupportedScenarioDependencyLag = (lag: number | null | undefined): boolean =>
  Number.isInteger(lag ?? 0) && Math.abs(lag ?? 0) <= 10000;

export const buildScenarioUnitDependencies = (lines: ScenarioLine[]): Map<string, ScenarioUnitDependency[]> => {
  const counts = new Map(lines.map(line => [line.id, Math.max(0, Math.round(getScenarioLineUnits(line)))]));
  const result = new Map<string, ScenarioUnitDependency[]>();
  for (const line of lines) for (let index = 0; index < (counts.get(line.id) ?? 0); index += 1) {
    const edges = (line.dependencies ?? []).flatMap(dependency => {
      const count = counts.get(dependency.predecessorLineId) ?? 0;
      return count > 0 ? [{ key: getScenarioUnitKey(dependency.predecessorLineId, Math.min(index, count - 1)),
        type: dependency.type, lag: dependency.lag ?? 0 }] : [];
    });
    if (index > 0) edges.push({ key: getScenarioUnitKey(line.id, index - 1), type: "FS", lag: 0 });
    result.set(getScenarioUnitKey(line.id, index), edges);
  }
  return result;
};

export const getScenarioDependencyBoundary = (
  edge: Pick<ScenarioUnitDependency, "type" | "lag">,
  predecessor: ScenarioDependencyWindow,
): { side: "startDate" | "endDate"; date: Date } => {
  if (!isSupportedScenarioDependencyLag(edge.lag)) throw new RangeError("Unsupported scenario dependency lag.");
  return {
    side: edge.type[1] === "S" ? "startDate" : "endDate",
    date: shiftWorkingDays(parseProjectDateKey(edge.type[0] === "S" ? predecessor.startDate : predecessor.endDate), edge.lag),
  };
};

export const getScenarioDependencyEarliestStart = (
  edge: Pick<ScenarioUnitDependency, "type" | "lag">,
  predecessor: ScenarioDependencyWindow,
  hours: number,
  capacity: (date: Date) => number,
): Date => {
  const boundary = getScenarioDependencyBoundary(edge, predecessor);
  if (boundary.side === "startDate" || hours <= 0) return boundary.date;
  // Finish bounds permit work before the bound; walk the successor's own calendar backwards.
  let cursor = boundary.date;
  for (let guard = 0; guard < 4000 && capacity(cursor) <= 0; guard += 1) {
    cursor = addProjectCalendarDays(cursor, 1)!;
  }
  let remaining = hours;
  for (let guard = 0; guard < 4000; guard += 1) {
    remaining -= Math.max(0, capacity(cursor));
    if (remaining <= 0) return normalizeProjectDate(cursor)!;
    cursor = addProjectCalendarDays(cursor, -1)!;
  }
  return boundary.date;
};

export const isScenarioDependencySatisfied = (
  edge: Pick<ScenarioUnitDependency, "type" | "lag">,
  predecessor: ScenarioDependencyWindow,
  successor: ScenarioDependencyWindow,
): boolean => {
  const boundary = getScenarioDependencyBoundary(edge, predecessor);
  return parseProjectDateKey(successor[boundary.side]).getTime() >= boundary.date.getTime();
};

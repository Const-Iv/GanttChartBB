import { buildScenarioUnitOrderPlan } from "@/lib/scenarios/scenarioSchedulingOrder";
import type { ScenarioLine } from "@/lib/types";

export const PERIOD_QUEUE_SEARCH_VERSION = "period-queues-v1";

export interface PeriodQueue {
  id: string;
  label: string;
  lineIds: string[];
}

/** Priorities are search inputs, never edits to project hierarchy or dependencies. */
export const applyPeriodQueue = (lines: ScenarioLine[], lineIds: string[]): ScenarioLine[] => {
  const byId = new Map(lines.map(line => [line.id, line]));
  if (lineIds.length !== lines.length || new Set(lineIds).size !== lines.length || lineIds.some(id => !byId.has(id))) {
    throw new Error("Period queue must contain each movable work item exactly once.");
  }
  const blockRanks = new Map<string, number>();
  return lineIds.map((id, index) => {
    const line = byId.get(id)!;
    if (!line.epicId) return line;
    if (!blockRanks.has(line.epicId)) blockRanks.set(line.epicId, index);
    return { ...line, epicGroupOrder: blockRanks.get(line.epicId)!, epicTypeOrder: 0 };
  });
};

export const buildPeriodQueues = ({
  lines,
  latestStartByLineId = new Map<string, string>(),
}: {
  lines: ScenarioLine[];
  latestStartByLineId?: Map<string, string>;
}): PeriodQueue[] => {
  const byId = new Map(lines.map(line => [line.id, line]));
  const sourceRank = new Map(lines.map((line, index) => [line.id, index]));
  const successors = new Map(lines.map(line => [line.id, [] as string[]]));
  const indegree = new Map(lines.map(line => [line.id, 0]));
  const hours = new Map(lines.map(line => [line.id, Math.max(0, line.customHoursPerUnit ?? 0) * line.units]));
  const resourceHours = new Map<string, number>();
  lines.forEach(line => {
    line.assignments?.forEach(assignment => resourceHours.set(assignment.resourceId,
      (resourceHours.get(assignment.resourceId) ?? 0) + (hours.get(line.id) ?? 0)));
    line.dependencies?.forEach(dependency => {
      if (!byId.has(dependency.predecessorLineId)) return;
      successors.get(dependency.predecessorLineId)!.push(line.id);
      indegree.set(line.id, indegree.get(line.id)! + 1);
    });
  });
  const topological: string[] = [];
  const ready = lines.filter(line => indegree.get(line.id) === 0).map(line => line.id);
  for (let cursor = 0; cursor < ready.length; cursor += 1) {
    const id = ready[cursor];
    topological.push(id);
    successors.get(id)!.forEach(next => {
      indegree.set(next, indegree.get(next)! - 1);
      if (indegree.get(next) === 0) ready.push(next);
    });
  }
  const current: PeriodQueue = { id: "current", label: "Исходный порядок", lineIds: lines.map(line => line.id) };
  // Cycles belong to the independent validator; a reordered cycle is not a repair.
  if (topological.length !== lines.length) return [current];
  const chainHours = new Map(hours);
  [...topological].reverse().forEach(id => chainHours.set(id,
    (hours.get(id) ?? 0) + Math.max(0, ...successors.get(id)!.map(next => chainHours.get(next) ?? 0))));
  const load = (id: string): number => Math.max(0, ...(byId.get(id)!.assignments ?? [])
    .map(assignment => resourceHours.get(assignment.resourceId) ?? 0));
  const stable = (left: string, right: string) => sourceRank.get(left)! - sourceRank.get(right)! || left.localeCompare(right);
  const critical = [...current.lineIds].sort((a, b) => chainHours.get(b)! - chainHours.get(a)! || stable(a, b));
  const bottleneck = [...current.lineIds].sort((a, b) => load(b) - load(a) || chainHours.get(b)! - chainHours.get(a)! || stable(a, b));
  const slack = (id: string): number => {
    const bound = latestStartByLineId.get(id);
    return bound ? new Date(`${bound}T12:00:00Z`).getTime() / 86400000 - (chainHours.get(id) ?? 0) / 8 : Infinity;
  };
  const proposed: PeriodQueue[] = [current,
    { id: "critical-chain", label: "Длинная цепочка первой", lineIds: critical },
    { id: "bottleneck", label: "Загруженный исполнитель первым", lineIds: bottleneck },
    { id: "least-slack", label: "Меньший запас по дате первым", lineIds: [...current.lineIds].sort((a, b) => slack(a) - slack(b) || stable(a, b)) },
  ];
  // Adjacent nodes in a topological order cannot have a transitive path with an intermediate node.
  let swaps = 0;
  for (let index = 0; index < topological.length - 1 && swaps < 2; index += 1) {
    const left = topological[index];
    const right = topological[index + 1];
    if (successors.get(left)!.includes(right)) continue;
    const lineIds = [...topological];
    [lineIds[index], lineIds[index + 1]] = [right, left];
    proposed.push({ id: `swap-${swaps + 1}`, label: `Перестановка независимых работ ${swaps + 1}`, lineIds });
    swaps += 1;
  }
  const seen = new Set<string>();
  return proposed.filter(queue => {
    const ordered = queue.id === "current" ? lines : applyPeriodQueue(lines, queue.lineIds);
    const metadata = buildScenarioUnitOrderPlan(ordered, () => 1).metadataByUnitKey;
    const signature = JSON.stringify(ordered.map(line => ({ id: line.id, order: metadata.get(`${line.id}-0`) })));
    if (seen.has(signature)) return false;
    seen.add(signature);
    return true;
  });
};

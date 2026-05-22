import type { Dependency, Task } from "@/lib/types";

export type DependencyBoundaryEdge = {
  predecessorId: string;
  successorId: string;
  dependency: Dependency;
};

export type DependencyBridgeProposal = {
  predecessorId: string;
  successorId: string;
  dependency: Dependency;
};

export type DependencyRemovalImpact = {
  removedTaskIds: string[];
  removedDependencyEdges: DependencyBoundaryEdge[];
  incomingBoundaryEdges: DependencyBoundaryEdge[];
  bridgeProposals: DependencyBridgeProposal[];
  hasRisk: boolean;
  canBridge: boolean;
};

export type DependencyMoveContextImpact = {
  crossContextEdges: DependencyBoundaryEdge[];
  hasRisk: boolean;
};

const boundaryEdgeKey = (edge: DependencyBoundaryEdge) =>
  `${edge.successorId}::${edge.predecessorId}::${edge.dependency.type}::${edge.dependency.lag || 0}`;

const dependencyKey = (dependency: Dependency) =>
  `${dependency.predecessorId}::${dependency.type}::${dependency.lag || 0}`;

const bridgeKey = (proposal: DependencyBridgeProposal) =>
  `${proposal.predecessorId}::${proposal.successorId}::${proposal.dependency.type}::${proposal.dependency.lag || 0}`;

const isSafeBridgeBoundary = (edge: DependencyBoundaryEdge) =>
  edge.dependency.type === "FS" && (edge.dependency.lag || 0) === 0;

const taskDependsOn = (
  tasksById: Map<string, Task>,
  startTaskId: string,
  targetTaskId: string,
  removedIds: Set<string>,
  visited = new Set<string>()
): boolean => {
  if (startTaskId === targetTaskId) return true;
  if (visited.has(startTaskId)) return false;
  visited.add(startTaskId);

  const task = tasksById.get(startTaskId);
  if (!task) return false;

  return task.dependencies.some((dependency) => {
    if (removedIds.has(dependency.predecessorId)) return false;
    return taskDependsOn(tasksById, dependency.predecessorId, targetTaskId, removedIds, visited);
  });
};

const buildRemovedComponentResolver = (tasks: Task[], removedIds: Set<string>) => {
  const parent = new Map<string, string>();
  removedIds.forEach((id) => parent.set(id, id));

  const find = (id: string): string => {
    const current = parent.get(id) ?? id;
    if (current === id) return current;
    const root = find(current);
    parent.set(id, root);
    return root;
  };

  const union = (left: string, right: string) => {
    const leftRoot = find(left);
    const rightRoot = find(right);
    if (leftRoot !== rightRoot) {
      parent.set(rightRoot, leftRoot);
    }
  };

  tasks.forEach((task) => {
    if (!removedIds.has(task.id)) return;
    task.dependencies.forEach((dependency) => {
      if (removedIds.has(dependency.predecessorId)) {
        union(task.id, dependency.predecessorId);
      }
    });
  });

  return find;
};

export const analyzeTaskRemovalDependencyImpact = (
  tasks: Task[],
  removedTaskIds: Iterable<string>
): DependencyRemovalImpact => {
  const removedIds = new Set([...removedTaskIds].filter(Boolean));
  const tasksById = new Map(tasks.map((task) => [task.id, task]));
  const remainingTasks = tasks.filter((task) => !removedIds.has(task.id));
  const getRemovedComponentId = buildRemovedComponentResolver(tasks, removedIds);
  const incomingBoundaryEdges: Array<DependencyBoundaryEdge & { componentId: string }> = [];
  const removedDependencyEdges: Array<DependencyBoundaryEdge & { componentId: string }> = [];

  tasks.forEach((task) => {
    task.dependencies.forEach((dependency) => {
      const predecessorIsRemoved = removedIds.has(dependency.predecessorId);
      const successorIsRemoved = removedIds.has(task.id);

      if (successorIsRemoved && !predecessorIsRemoved && tasksById.has(dependency.predecessorId)) {
        incomingBoundaryEdges.push({
          predecessorId: dependency.predecessorId,
          successorId: task.id,
          dependency,
          componentId: getRemovedComponentId(task.id),
        });
      }

      if (!successorIsRemoved && predecessorIsRemoved) {
        removedDependencyEdges.push({
          predecessorId: dependency.predecessorId,
          successorId: task.id,
          dependency,
          componentId: getRemovedComponentId(dependency.predecessorId),
        });
      }
    });
  });

  const existingDependenciesBySuccessorId = new Map(
    remainingTasks.map((task) => [
      task.id,
      new Set(
        task.dependencies
          .filter((dependency) => !removedIds.has(dependency.predecessorId))
          .map(dependencyKey)
      ),
    ])
  );
  const bridgeProposalsByKey = new Map<string, DependencyBridgeProposal>();

  incomingBoundaryEdges.forEach((incoming) => {
    if (!isSafeBridgeBoundary(incoming)) return;

    removedDependencyEdges.forEach((outgoing) => {
      if (incoming.componentId !== outgoing.componentId) return;
      if (!isSafeBridgeBoundary(outgoing)) return;
      if (incoming.predecessorId === outgoing.successorId) return;

      const dependency: Dependency = {
        predecessorId: incoming.predecessorId,
        type: "FS",
        lag: 0,
      };
      const existingKeys = existingDependenciesBySuccessorId.get(outgoing.successorId);
      if (existingKeys?.has(dependencyKey(dependency))) return;
      if (taskDependsOn(tasksById, incoming.predecessorId, outgoing.successorId, removedIds)) return;

      const proposal: DependencyBridgeProposal = {
        predecessorId: incoming.predecessorId,
        successorId: outgoing.successorId,
        dependency,
      };
      bridgeProposalsByKey.set(bridgeKey(proposal), proposal);
    });
  });

  const bridgeProposals = [...bridgeProposalsByKey.values()];

  return {
    removedTaskIds: [...removedIds],
    removedDependencyEdges: removedDependencyEdges.map(({ predecessorId, successorId, dependency }) => ({
      predecessorId,
      successorId,
      dependency,
    })),
    incomingBoundaryEdges: incomingBoundaryEdges.map(({ predecessorId, successorId, dependency }) => ({
      predecessorId,
      successorId,
      dependency,
    })),
    bridgeProposals,
    hasRisk: removedDependencyEdges.length > 0,
    canBridge: bridgeProposals.length > 0,
  };
};

export const applyTaskRemovalDependencyDecision = (
  tasks: Task[],
  removedTaskIds: Iterable<string>,
  decision: "remove" | "bridge"
): Task[] => {
  const impact = analyzeTaskRemovalDependencyImpact(tasks, removedTaskIds);
  const removedIds = new Set(impact.removedTaskIds);
  const proposalsBySuccessorId = new Map<string, DependencyBridgeProposal[]>();

  if (decision === "bridge") {
    impact.bridgeProposals.forEach((proposal) => {
      const existing = proposalsBySuccessorId.get(proposal.successorId) ?? [];
      existing.push(proposal);
      proposalsBySuccessorId.set(proposal.successorId, existing);
    });
  }

  return tasks
    .filter((task) => !removedIds.has(task.id))
    .map((task) => {
      const cleanedDependencies = task.dependencies.filter(
        (dependency) => !removedIds.has(dependency.predecessorId)
      );
      const proposals = proposalsBySuccessorId.get(task.id) ?? [];
      if (proposals.length === 0) {
        return cleanedDependencies.length === task.dependencies.length
          ? task
          : { ...task, dependencies: cleanedDependencies };
      }

      const existingKeys = new Set(cleanedDependencies.map(dependencyKey));
      const bridgedDependencies = [...cleanedDependencies];
      proposals.forEach((proposal) => {
        if (existingKeys.has(dependencyKey(proposal.dependency))) return;
        existingKeys.add(dependencyKey(proposal.dependency));
        bridgedDependencies.push({ ...proposal.dependency });
      });

      return {
        ...task,
        dependencies: bridgedDependencies,
      };
    });
};

export const analyzeTaskMoveContextDependencyImpact = (
  beforeTasks: Task[],
  afterTasks: Task[],
  movedTaskIds: Iterable<string>
): DependencyMoveContextImpact => {
  const movedIds = new Set([...movedTaskIds].filter(Boolean));
  const beforeTasksById = new Map(beforeTasks.map((task) => [task.id, task]));
  const afterTasksById = new Map(afterTasks.map((task) => [task.id, task]));
  const getContextKey = (task: Task) => `${task.groupId}::${task.parentId ?? "__root__"}`;
  const isCrossContext = (tasksById: Map<string, Task>, predecessorId: string, successorId: string) => {
    const predecessor = tasksById.get(predecessorId);
    const successor = tasksById.get(successorId);
    if (!predecessor || !successor) return false;
    return getContextKey(predecessor) !== getContextKey(successor);
  };
  const crossContextEdges: DependencyBoundaryEdge[] = [];

  afterTasks.forEach((successor) => {
    successor.dependencies.forEach((dependency) => {
      const touchesMovedTask = movedIds.has(successor.id) || movedIds.has(dependency.predecessorId);
      if (!touchesMovedTask) return;

      const beforeCrossContext = isCrossContext(beforeTasksById, dependency.predecessorId, successor.id);
      const afterCrossContext = isCrossContext(afterTasksById, dependency.predecessorId, successor.id);
      if (!afterCrossContext || beforeCrossContext) return;

      crossContextEdges.push({
        predecessorId: dependency.predecessorId,
        successorId: successor.id,
        dependency,
      });
    });
  });

  return {
    crossContextEdges,
    hasRisk: crossContextEdges.length > 0,
  };
};

export const applyTaskMoveContextDependencyDecision = (
  afterTasks: Task[],
  impact: DependencyMoveContextImpact,
  decision: "keep" | "remove"
): Task[] => {
  if (decision === "keep" || impact.crossContextEdges.length === 0) return afterTasks;

  const removeKeys = new Set(impact.crossContextEdges.map(boundaryEdgeKey));
  return afterTasks.map((task) => {
    const dependencies = task.dependencies.filter((dependency) => {
      const key = boundaryEdgeKey({
        predecessorId: dependency.predecessorId,
        successorId: task.id,
        dependency,
      });
      return !removeKeys.has(key);
    });
    return dependencies.length === task.dependencies.length ? task : { ...task, dependencies };
  });
};

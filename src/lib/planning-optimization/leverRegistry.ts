import { buildSemanticHash } from "@/lib/planning-optimization/stableHash";
import { PLANNING_OPTIMIZATION_REGISTRY_VERSION } from "@/lib/planning-optimization/types";

export type PlanningLeverCode =
  | "assignment"
  | "wip"
  | "budget"
  | "deadline"
  | "start"
  | "schedule_policy";

export type PlanningLeverDefinition = {
  code: PlanningLeverCode;
  label: string;
  changesImmutableFacts: false;
  requiresExplicitPermission: boolean;
  complementaryWith: PlanningLeverCode[];
};

export const PLANNING_LEVER_REGISTRY: readonly PlanningLeverDefinition[] = [
  {
    code: "assignment",
    label: "Назначения внутри разрешённой роли",
    changesImmutableFacts: false,
    requiresExplicitPermission: false,
    complementaryWith: ["wip", "deadline", "budget"],
  },
  {
    code: "wip",
    label: "Ограничение одновременно активных блоков",
    changesImmutableFacts: false,
    requiresExplicitPermission: false,
    complementaryWith: ["assignment", "schedule_policy"],
  },
  {
    code: "budget",
    label: "Бюджетный предел",
    changesImmutableFacts: false,
    requiresExplicitPermission: true,
    complementaryWith: ["assignment", "wip"],
  },
  {
    code: "deadline",
    label: "Целевой срок",
    changesImmutableFacts: false,
    requiresExplicitPermission: true,
    complementaryWith: ["assignment"],
  },
  {
    code: "start",
    label: "Дата начала будущей части",
    changesImmutableFacts: false,
    requiresExplicitPermission: true,
    complementaryWith: ["schedule_policy"],
  },
  {
    code: "schedule_policy",
    label: "Политика порядка запуска",
    changesImmutableFacts: false,
    requiresExplicitPermission: false,
    complementaryWith: ["wip", "start"],
  },
] as const;

const registryByCode = new Map(PLANNING_LEVER_REGISTRY.map(lever => [lever.code, lever]));

export const getPlanningLever = (code: string): PlanningLeverDefinition | null =>
  registryByCode.get(code as PlanningLeverCode) ?? null;

export const normalizeAllowedPlanningLevers = (codes: string[]): PlanningLeverCode[] =>
  [...new Set(codes)]
    .filter((code): code is PlanningLeverCode => registryByCode.has(code as PlanningLeverCode))
    .sort();

export const isPlanningLeverAllowed = (code: string, allowedCodes: string[]): boolean =>
  normalizeAllowedPlanningLevers(allowedCodes).includes(code as PlanningLeverCode);

export const getPlanningLeverRegistryFingerprint = (): string =>
  buildSemanticHash({
    version: PLANNING_OPTIMIZATION_REGISTRY_VERSION,
    levers: PLANNING_LEVER_REGISTRY,
  });

export const getEffectiveWipValues = (params: {
  minimum?: number;
  maximum: number;
  scopeSize: number;
}): number[] => {
  const minimum = Math.max(1, Math.floor(params.minimum ?? 1));
  const maximum = Math.max(minimum, Math.floor(params.maximum));
  const semanticMaximum = Math.max(minimum, Math.min(maximum, Math.max(1, Math.floor(params.scopeSize))));
  return Array.from({ length: semanticMaximum - minimum + 1 }, (_, index) => minimum + index);
};

import { normalizeScenarioActiveBlockLimit } from "@/lib/scenarios/scenarioSchedulingOrder";
import type {
  ProjectPlanningPolicy,
  ProjectPlanningPolicySource,
  ScenarioPlanningConstraint,
} from "@/lib/types";

const PROJECT_PLANNING_POLICY_SOURCES = new Set<ProjectPlanningPolicySource>([
  "project_default",
  "legacy_default",
  "scenario",
  "period_replan",
]);

const normalizeSource = (
  value: unknown,
  fallback: ProjectPlanningPolicySource
): ProjectPlanningPolicySource =>
  typeof value === "string" && PROJECT_PLANNING_POLICY_SOURCES.has(value as ProjectPlanningPolicySource)
    ? (value as ProjectPlanningPolicySource)
    : fallback;

export const normalizeProjectPlanningPolicy = (
  value: unknown,
  missingSource: ProjectPlanningPolicySource = "legacy_default"
): ProjectPlanningPolicy => {
  const record = value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  const source = normalizeSource(record?.source, missingSource);
  const sourceScenarioId = source === "scenario" && typeof record?.sourceScenarioId === "string"
    ? record.sourceScenarioId.trim() || null
    : null;

  return {
    activeBlockLimitPerResource: normalizeScenarioActiveBlockLimit(
      record?.activeBlockLimitPerResource
    ),
    source,
    sourceScenarioId,
  };
};

export const createDefaultProjectPlanningPolicy = (): ProjectPlanningPolicy =>
  normalizeProjectPlanningPolicy(null, "project_default");

export const createProjectPlanningPolicyFromScenario = ({
  scenarioId,
  planningConstraint,
}: {
  scenarioId: string;
  planningConstraint: Pick<ScenarioPlanningConstraint, "activeBlockLimitPerResource"> | null;
}): ProjectPlanningPolicy =>
  normalizeProjectPlanningPolicy({
    activeBlockLimitPerResource: planningConstraint?.activeBlockLimitPerResource,
    source: "scenario",
    sourceScenarioId: scenarioId,
  });

export const createProjectPlanningPolicyFromPeriodReplan = (
  activeBlockLimitPerResource: number | null | undefined
): ProjectPlanningPolicy =>
  normalizeProjectPlanningPolicy({
    activeBlockLimitPerResource,
    source: "period_replan",
    sourceScenarioId: null,
  });

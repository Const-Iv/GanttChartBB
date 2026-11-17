import sharedPolicy from "../../backend/src/lib/projectPlanningPolicy";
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
const DEADLINE_BUFFER_MODES = new Set<ProjectPlanningPolicy["deadlineBufferMode"]>([
  "none",
  "percent",
  "days",
]);

const normalizeSource = (
  value: unknown,
  fallback: ProjectPlanningPolicySource
): ProjectPlanningPolicySource =>
  typeof value === "string" && PROJECT_PLANNING_POLICY_SOURCES.has(value as ProjectPlanningPolicySource)
    ? (value as ProjectPlanningPolicySource)
    : fallback;

const normalizeDeadlineBufferMode = (value: unknown) =>
  typeof value === "string" && DEADLINE_BUFFER_MODES.has(value as ProjectPlanningPolicy["deadlineBufferMode"])
    ? (value as ProjectPlanningPolicy["deadlineBufferMode"])
    : "none";

const normalizeDeadlineBufferValue = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

export const normalizeProjectPlanningPolicy = (
  value: unknown,
  missingSource: ProjectPlanningPolicySource = "legacy_default"
): ProjectPlanningPolicy => {
  const record = value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  const source = normalizeSource(record?.source, missingSource);
  const deadlineBufferMode = normalizeDeadlineBufferMode(record?.deadlineBufferMode);
  const sourceScenarioId = source === "scenario" && typeof record?.sourceScenarioId === "string"
    ? record.sourceScenarioId.trim() || null
    : null;

  return {
    ...(typeof record?.budgetReservePercent === "number" && Number.isFinite(record.budgetReservePercent)
      && record.budgetReservePercent > 0 ? { budgetReservePercent: record.budgetReservePercent } : {}),
    activeBlockLimitPerResource: normalizeScenarioActiveBlockLimit(
      record?.activeBlockLimitPerResource
    ),
    deadlineBufferMode,
    deadlineBufferValue: normalizeDeadlineBufferValue(
      deadlineBufferMode === "none" ? 0 : record?.deadlineBufferValue
    ),
    source,
    sourceScenarioId,
  };
};

export const createDefaultProjectPlanningPolicy = (): ProjectPlanningPolicy =>
  normalizeProjectPlanningPolicy(null, "project_default");

export const applyPlanningDeadlineBuffer = sharedPolicy.applyPlanningDeadlineBuffer as (
  baseDeadline: Date, projectDaysCalendar: number, policy?: ProjectPlanningPolicy
) => Date;

export const createProjectPlanningPolicyFromScenario = ({
  scenarioId,
  planningConstraint,
  previousPolicy,
}: {
  scenarioId: string;
  planningConstraint: Pick<ScenarioPlanningConstraint, "activeBlockLimitPerResource"> | null;
  previousPolicy?: ProjectPlanningPolicy;
}): ProjectPlanningPolicy =>
  normalizeProjectPlanningPolicy({
    budgetReservePercent: previousPolicy?.budgetReservePercent,
    activeBlockLimitPerResource: planningConstraint?.activeBlockLimitPerResource,
    source: "scenario",
    sourceScenarioId: scenarioId,
  });

export const createProjectPlanningPolicyFromPeriodReplan = (
  activeBlockLimitPerResource: number | null | undefined,
  previousPolicy?: ProjectPlanningPolicy
): ProjectPlanningPolicy =>
  normalizeProjectPlanningPolicy({
    budgetReservePercent: previousPolicy?.budgetReservePercent,
    activeBlockLimitPerResource,
    deadlineBufferMode: previousPolicy?.deadlineBufferMode,
    deadlineBufferValue: previousPolicy?.deadlineBufferValue,
    source: "period_replan",
    sourceScenarioId: null,
  });

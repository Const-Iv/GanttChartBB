import sharedValidator from "../../../backend/src/lib/periodPlanValidation";
import sharedVerification from "../../../backend/src/lib/periodPlanVerification";
import type { ProjectSnapshot, ScheduleValidationError } from "@/lib/types";
import type { PeriodPlanningRequest } from "./types";

export interface PeriodPlanViolation {
  code: string;
  taskId: string | null;
  resourceId?: string;
  date?: string;
  expected?: number | string | null;
  actual?: number | string;
  budgetId?: string;
  budgetLabel?: string;
}

export const PERIOD_PLAN_VALIDATOR_VERSION = sharedValidator.PERIOD_VALIDATOR_VERSION;

export interface PeriodPlanValidation {
  version: string;
  valid: boolean;
  violations: PeriodPlanViolation[];
  warnings?: Array<{ code: string; taskId: string | null; severity: "warning"; date?: string;
    expectedDate?: string; constraintType?: string; predecessorId?: string; dependencyType?: string }>;
}

type ValidationInput = {
  source: ProjectSnapshot;
  candidate: ProjectSnapshot;
  request: PeriodPlanningRequest;
  activeBlockLimitPerResource: number;
  baseline?: boolean;
};

const verification = sharedVerification as unknown as {
  verifyPeriodPlan: (input: ValidationInput) => PeriodPlanValidation;
};

export const validatePeriodPlan = (input: ValidationInput): PeriodPlanValidation => verification.verifyPeriodPlan(input);

export const periodViolationToScheduleError = (violation: PeriodPlanViolation): ScheduleValidationError => ({
  type: violation.code === "dependency_cycle" ? "cyclic_dependency"
    : violation.code === "dependency_violation" ? "dependency_violation"
      : violation.code === "resource_overload" ? "overload" : "constraint_violation",
  lineId: violation.taskId ? `period-task-${violation.taskId}` : "",
  resourceId: violation.resourceId,
  message: violation.code === "budget_exceeded"
    ? `Бюджет ${violation.budgetLabel ?? violation.budgetId} превышен: ${violation.actual} при лимите ${violation.expected}`
    : `Проверка расписания: ${violation.code}${violation.taskId ? ` (${violation.taskId})` : ""}${violation.date ? `, ${violation.date}` : ""}`,
  fixable: false,
  details: {},
});

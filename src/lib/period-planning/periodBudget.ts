import type { ProjectSnapshot } from "@/lib/types";
import type { PeriodPlanningBudgetDiagnostic, PeriodPlanningRequest } from "./types";
import type { PeriodWorkLedger } from "./workLedger";
import sharedVerification from "../../../backend/src/lib/periodPlanVerification";

type BudgetInput = {
  snapshot: ProjectSnapshot;
  source?: ProjectSnapshot;
  request: PeriodPlanningRequest;
};
const verification = sharedVerification as unknown as {
  buildPeriodBudgetDiagnostics: (input: BudgetInput) => PeriodPlanningBudgetDiagnostic[];
  buildPeriodFixedBudgetDiagnostics: (input: BudgetInput) => PeriodPlanningBudgetDiagnostic[];
};
export const buildPeriodBudgetDiagnostics = (input: BudgetInput): PeriodPlanningBudgetDiagnostic[] =>
  verification.buildPeriodBudgetDiagnostics(input);

export const buildPeriodFixedBudgetCosts = ({ snapshot, request }: {
  snapshot: ProjectSnapshot;
  request: PeriodPlanningRequest;
  ledger: PeriodWorkLedger;
}): PeriodPlanningBudgetDiagnostic[] => verification.buildPeriodFixedBudgetDiagnostics({ snapshot, request });

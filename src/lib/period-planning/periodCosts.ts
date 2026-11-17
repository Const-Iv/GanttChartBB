import sharedCosts from "../../../backend/src/lib/periodCosts";
import type { ProjectSnapshot } from "@/lib/types";

export interface PeriodCostTotals {
  hours: number;
  laborCost: number;
  serviceCost: number;
  reserveCost?: number;
  reserveBaseCost?: number;
  totalCost: number;
}

export interface PeriodCostIssue {
  code: string;
  kind: "planned" | "actual" | "all";
  taskId?: string | null;
  resourceId?: string;
  date?: string;
  hours?: number;
  serviceId?: string;
}

export interface PeriodCosts {
  version: string;
  planned: PeriodCostTotals | null;
  actual: PeriodCostTotals | null;
  issues: PeriodCostIssue[];
}

type CostInput = { snapshot: ProjectSnapshot; startDate: Date | string; endDate: Date | string };
const costs = sharedCosts as unknown as { calculatePeriodCosts: (input: CostInput) => PeriodCosts };
export const calculatePeriodCosts = (input: CostInput): PeriodCosts => costs.calculatePeriodCosts(input);

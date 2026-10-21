import fixedCostModel from "../../../backend/src/lib/planningFixedCosts";
import pricingModel from "../../../backend/src/lib/periodPricing";
import type { ScenarioCalculatedSchedule, ScenarioCatalog, ServiceExpense } from "@/lib/types";
import type { PeriodCostIssue } from "@/lib/period-planning/periodCosts";

export interface ScenarioCostTotals {
  hours: number;
  laborCost: number;
  serviceCost: number;
  totalCost: number | null;
  issues: PeriodCostIssue[];
  administrativeLaborCosts?: Record<string, number>;
  taskLaborCosts?: Array<{ lineId: string; resourceId: string | null; hours: number; cost: number }>;
}

const fixedCosts = fixedCostModel as unknown as {
  calculatePlanningFixedCosts: (input: { snapshot: ScenarioCatalog & { serviceExpenses: ServiceExpense[] };
    startDate: Date | string; endDate: Date | string }) => ScenarioCostTotals;
  roundMoney: (value: number) => number;
};
const pricing = pricingModel as unknown as {
  createPeriodRateResolver: (catalog: ScenarioCatalog) => (resourceId: string, date: string) => number | null;
};
export const roundScenarioMoney = fixedCosts.roundMoney;
export const createScenarioRateResolver = pricing.createPeriodRateResolver;

/** Keep the displayed parts additive after rounding, without introducing negative costs. */
export const reconcileScenarioMoneyParts = (parts: number[], total: number): number[] => {
  if (!Number.isFinite(total) || parts.some(part => !Number.isFinite(part))) return parts;
  const cents = parts.map(part => Math.round(roundScenarioMoney(part) * 100));
  let remainder = Math.round(total * 100) - cents.reduce((sum, part) => sum + part, 0);
  for (let index = cents.length - 1; index >= 0 && remainder !== 0; index -= 1) {
    const change = remainder > 0 ? remainder : Math.max(remainder, -cents[index]);
    cents[index] += change;
    remainder -= change;
  }
  return cents.map(part => part / 100);
};

export const calculateScenarioFixedCosts = ({ catalog, serviceExpenses, startDate, endDate }: {
  catalog: ScenarioCatalog; serviceExpenses: ServiceExpense[]; startDate: Date | string; endDate: Date | string;
}): ScenarioCostTotals => fixedCosts.calculatePlanningFixedCosts({
  snapshot: { ...catalog, serviceExpenses }, startDate, endDate,
});

export const calculateScenarioCosts = ({ schedule, catalog, serviceExpenses = [],
  startDate = schedule.forecastStart, endDate = schedule.forecastFinish }: {
  schedule: ScenarioCalculatedSchedule; catalog: ScenarioCatalog; serviceExpenses?: ServiceExpense[];
  startDate?: string; endDate?: string;
}): ScenarioCostTotals => {
  const fixed = calculateScenarioFixedCosts({ catalog, serviceExpenses, startDate, endDate });
  const issues = [...fixed.issues];
  const rateAt = createScenarioRateResolver(catalog);
  let laborCost = fixed.laborCost;
  let hours = fixed.hours;
  const taskLaborCosts: NonNullable<ScenarioCostTotals["taskLaborCosts"]> = [];
  for (const slot of schedule.slots) {
    let slotCost = 0;
    let slotHours = 0;
    for (const [date, amount] of Object.entries(slot.hoursPerDay)) {
      if (date < startDate || date > endDate || amount <= 0) continue;
      if (!Number.isFinite(amount)) { issues.push({ kind: "planned", code: "invalid_planned_hours", date }); continue; }
      const rate = slot.resourceId ? rateAt(slot.resourceId, date) : null;
      if (rate === null) issues.push({ kind: "planned", code: "unknown_rate", resourceId: slot.resourceId ?? undefined, date });
      else { laborCost += amount * rate; slotCost += amount * rate; }
      hours += amount;
      slotHours += amount;
    }
    taskLaborCosts.push({ lineId: slot.lineId, resourceId: slot.resourceId, hours: slotHours, cost: slotCost });
  }
  laborCost = roundScenarioMoney(laborCost);
  return { hours, laborCost, serviceCost: fixed.serviceCost,
    totalCost: issues.length ? null : roundScenarioMoney(laborCost + fixed.serviceCost), issues,
    administrativeLaborCosts: fixed.administrativeLaborCosts, taskLaborCosts };
};

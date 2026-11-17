import sharedReserve from "../../backend/src/lib/budgetReserve";

export const parseBudgetReservePercent = (input: string): number | null => {
  const text = input.trim().replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= 0 ? value : null;
};

export const calculateBudgetReserve = sharedReserve.calculateBudgetReserve as (
  base: number, percent: number, administrativeCost?: number
) => { reserve: number; total: number } | null;

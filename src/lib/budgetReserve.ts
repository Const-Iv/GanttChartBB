export const parseBudgetReservePercent = (input: string): number | null => {
  const text = input.trim().replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= 0 ? value : null;
};

const roundMoney = (value: number) =>
  Math.round((value + Number.EPSILON * Math.max(1, Math.abs(value))) * 100) / 100;

export const calculateBudgetReserve = (base: number, percent: number) => {
  if (!Number.isFinite(base) || !Number.isFinite(percent) || percent < 0) return null;
  const reserve = roundMoney(base * percent / 100);
  const total = roundMoney(base + reserve);
  if (!Number.isSafeInteger(Math.round(reserve * 100)) || !Number.isSafeInteger(Math.round(total * 100))) {
    return null;
  }
  return { reserve, total };
};

"use strict";

const roundMoney = (value) =>
  Math.round((value + Number.EPSILON * Math.max(1, Math.abs(value))) * 100) / 100;

// Administration stays in the total, but is never part of the reserve base.
const calculateBudgetReserve = (base, percent, administrativeCost = 0) => {
  if (![base, percent, administrativeCost].every(Number.isFinite) || percent < 0 || administrativeCost < 0) return null;
  const reserve = roundMoney((base - administrativeCost) * percent / 100);
  const total = roundMoney(base + reserve);
  if (!Number.isSafeInteger(Math.round(reserve * 100)) || !Number.isSafeInteger(Math.round(total * 100))) return null;
  return { reserve, total };
};

module.exports = { calculateBudgetReserve };

export const roundMoneyAmount = (value: number, precision = 2) => {
  const safeValue = Number.isFinite(value) ? value : 0;
  const sign = safeValue < 0 ? -1 : 1;
  const factor = 10 ** precision;
  const rounded = sign * Math.round((Math.abs(safeValue) + Number.EPSILON) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
};

export const roundMoneyForDisplay = (value: number, fractionDigits = 1) =>
  roundMoneyAmount(roundMoneyAmount(value, 2), fractionDigits);

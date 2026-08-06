export const formatPaymentOperationCount = (count: number) => {
  const normalizedCount = Math.max(0, Math.trunc(count));
  const lastTwoDigits = normalizedCount % 100;
  const lastDigit = normalizedCount % 10;
  const label =
    lastTwoDigits >= 11 && lastTwoDigits <= 14
      ? "операций"
      : lastDigit === 1
        ? "операция"
        : lastDigit >= 2 && lastDigit <= 4
          ? "операции"
          : "операций";

  return `${normalizedCount} ${label}`;
};

import { describe, expect, it } from "vitest";

import { formatPaymentOperationCount } from "@/lib/resourceUsagePresentation";

describe("resource usage presentation", () => {
  it.each([
    [0, "0 операций"],
    [1, "1 операция"],
    [2, "2 операции"],
    [5, "5 операций"],
    [11, "11 операций"],
    [21, "21 операция"],
    [22, "22 операции"],
  ])("formats %i payment operations", (count, expected) => {
    expect(formatPaymentOperationCount(count)).toBe(expected);
  });
});

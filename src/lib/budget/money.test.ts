import { describe, expect, it } from "vitest";

import { roundMoneyAmount, roundMoneyForDisplay } from "@/lib/budget/money";

describe("budget money rounding", () => {
  it("rounds monetary amounts to cents before one-decimal display", () => {
    expect(roundMoneyAmount(97.6498)).toBe(97.65);
    expect(roundMoneyForDisplay(97.6498)).toBe(97.7);
  });

  it("keeps negative money rounding symmetric", () => {
    expect(roundMoneyAmount(-21_726.654)).toBe(-21_726.65);
    expect(roundMoneyForDisplay(-21_726.654)).toBe(-21_726.7);
  });
});

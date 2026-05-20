import { describe, expect, it } from "vitest";

import {
  buildTableMultiFilterOptions,
  decodeTableFilter,
  encodeTableDateRangeFilter,
  encodeTableMultiFilter,
  filterTableMultiFilterOptions,
  matchesTableFilterValue,
  toggleTableMultiFilterValue,
} from "@/lib/tableFilters";

describe("tableFilters", () => {
  it("normalizes a two-click date range regardless of click order", () => {
    const encoded = encodeTableDateRangeFilter("2026-09-16", "2026-09-15");

    expect(decodeTableFilter(encoded)).toEqual({
      kind: "dateRange",
      start: "2026-09-15",
      end: "2026-09-16",
    });
    expect(matchesTableFilterValue("2026-09-15", encoded)).toBe(true);
    expect(matchesTableFilterValue("2026-09-16", encoded)).toBe(true);
    expect(matchesTableFilterValue("2026-09-17", encoded)).toBe(false);
  });

  it("matches several exact values selected across different searches", () => {
    let selected: string[] = [];
    selected = toggleTableMultiFilterValue(selected, "4.8 Коррекция документов");
    selected = toggleTableMultiFilterValue(selected, "6.1 Проверка документов");
    const encoded = encodeTableMultiFilter(selected);

    expect(decodeTableFilter(encoded)).toEqual({
      kind: "multi",
      values: ["4.8 Коррекция документов", "6.1 Проверка документов"],
    });
    expect(matchesTableFilterValue("4.8 Коррекция документов", encoded)).toBe(true);
    expect(matchesTableFilterValue("6.1 Проверка документов", encoded)).toBe(true);
    expect(matchesTableFilterValue("5.1 Проверка задач", encoded)).toBe(false);
  });

  it("filters option lists by search without mutating selected values", () => {
    const options = buildTableMultiFilterOptions([
      "4.8 Коррекция документов",
      "5.1 Проверка задач",
      "6.1 Проверка документов",
      "4.8 Коррекция документов",
    ]);
    const selected = toggleTableMultiFilterValue(["4.8 Коррекция документов"], "6.1 Проверка документов");

    expect(filterTableMultiFilterOptions(options, "6")).toEqual(["6.1 Проверка документов"]);
    expect(selected).toEqual(["4.8 Коррекция документов", "6.1 Проверка документов"]);
  });
});

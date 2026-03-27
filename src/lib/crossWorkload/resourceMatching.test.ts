import { describe, it, expect } from "vitest";
import { buildResourceMatchKey } from "./resourceMatching";

describe("buildResourceMatchKey", () => {
  it("uses telegram tag when present", () => {
    expect(buildResourceMatchKey("Иван", "Иванов", "@ivan_dev")).toBe("tg:ivan_dev");
  });

  it("strips leading @ from telegram tag", () => {
    expect(buildResourceMatchKey("A", "B", "@myTag")).toBe("tg:mytag");
  });

  it("lowercases telegram tag", () => {
    expect(buildResourceMatchKey("A", "B", "MyTag")).toBe("tg:mytag");
  });

  it("falls back to name when telegram is empty", () => {
    expect(buildResourceMatchKey("Иван", "Иванов", "")).toBe("иван иванов");
  });

  it("falls back to name when telegram is null", () => {
    expect(buildResourceMatchKey("Иван", "Иванов", null)).toBe("иван иванов");
  });

  it("falls back to name when telegram is undefined", () => {
    expect(buildResourceMatchKey("Иван", "Иванов")).toBe("иван иванов");
  });

  it("trims and lowercases name parts", () => {
    expect(buildResourceMatchKey("  Иван  ", "  Иванов  ")).toBe("иван иванов");
  });

  it("returns empty string when all inputs are empty", () => {
    expect(buildResourceMatchKey("", "", "")).toBe("");
  });

  it("handles whitespace-only telegram tag as empty", () => {
    expect(buildResourceMatchKey("A", "B", "   ")).toBe("a b");
  });
});

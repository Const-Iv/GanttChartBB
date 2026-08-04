import { describe, it, expect } from "vitest";
import {
  HIGH_CONFIDENCE_MATCH_SCORE,
  SIMILAR_MATCH_SCORE,
  matchPersonIdentity,
  matchPersonNames,
  resolveUniquePersonIdentity,
} from "./nameMatch";

describe("matchPersonNames", () => {
  const expectHighConfidence = (left: string, right: string) => {
    const result = matchPersonNames(left, right);
    expect(result.score).toBeGreaterThanOrEqual(HIGH_CONFIDENCE_MATCH_SCORE);
  };

  const expectSimilar = (left: string, right: string) => {
    const result = matchPersonNames(left, right);
    expect(result.score).toBeGreaterThanOrEqual(SIMILAR_MATCH_SCORE);
  };

  it("находит высокую уверенность для RU/EN вариантов", () => {
    const highPairs: Array<[string, string]> = [
      ["Наталья Лаврик", "Nataliya Lavryk"],
      ["Константин Ившин", "Constantine Ivshin"],
      ["Никита Киселёв", "Nikita Kiselev"],
      ["Полина Ефремова", "Polina Efremova"],
      ["Евгения Баварова", "Evgeniya Bavarova"],
      ["Дарья Булатова", "Darya Bulatova"],
      ["Илья Чернышов", "Ilya Chernyshov"],
      ["Анастасия Борсук", "Anastasiya Borsuk"],
      ["Элина Самадинова", "Elina Samadinova"],
      ["Артем Кайсон", "Artem Kaysin"],
    ];

    highPairs.forEach(([left, right]) => expectHighConfidence(left, right));
  });

  it("подсвечивает совпадения для сокращенных имен", () => {
    expectSimilar("Влад Мазовка", "Vladislav Mazovka");
  });

  it("возвращает exact для одинаковых строк", () => {
    const result = matchPersonNames("Elina Samadinova", "Elina Samadinova");
    expect(result.isExact).toBe(true);
    expect(result.score).toBe(1);
  });

  it("сохраняет высокую уверенность для переставленных RU/EN токенов без генерации перестановок", () => {
    const result = matchPersonNames("Гудзовский Игорь", "Igor Gudzovkiy");
    const resolution = resolveUniquePersonIdentity("Igor Gudzovkiy", [
      { id: "resource-igor", firstName: "Гудзовский", lastName: "Игорь" },
    ]);

    expect(result.score).toBeGreaterThanOrEqual(HIGH_CONFIDENCE_MATCH_SCORE);
    expect(resolution.matchedIdentity?.id).toBe("resource-igor");
  });

  it("использует сохраненные aliases как часть identity", () => {
    const result = matchPersonIdentity("Igor Gudzovkiy", {
      id: "resource-igor",
      firstName: "Гудзовский",
      lastName: "Игорь",
      aliases: ["Igor Gudzovkiy"],
    });

    expect(result).toEqual({ score: 1, isExact: true });
  });

  it("не выбирает identity при неоднозначном exact alias", () => {
    const resolution = resolveUniquePersonIdentity("Alex Smith", [
      { id: "alex-1", firstName: "Alex", lastName: "Smith" },
      { id: "alex-2", firstName: "Alexander", lastName: "Smith", aliases: ["Alex Smith"] },
    ]);

    expect(resolution.matchedIdentity).toBeNull();
    expect(resolution.isAmbiguous).toBe(true);
  });
});

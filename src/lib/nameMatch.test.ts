import { describe, it, expect } from "vitest";
import { HIGH_CONFIDENCE_MATCH_SCORE, SIMILAR_MATCH_SCORE, matchPersonNames } from "./nameMatch";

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
});

import { describe, expect, it } from "vitest";
import { buildTimeDoctorTitleMatchKeys, matchTimeDoctorTitleRule } from "@/lib/import/timeDoctorTitleRules";

describe("timeDoctorTitleRules", () => {
  it.each([
    ["ст 1 К 17.6 Написание тезисов", "theses", "17.6 тезисы"],
    ["Ст. 1 К17.6 тезисы", "theses", "17.6 тезисы"],
    ["ст 1 К17.6 ТЗ на слайды", "slides-brief", "17.6 ТЗ слайды"],
    ["ст 1 К17.6 готовые сл", "slides-brief", "17.6 ТЗ слайды"],
    ["ст 1 К17.6 Создание слайдов", "slides", "Курс 17.6 Слайды"],
    ["ст 1 К17.6 Просмотр слайды", "slides-review", "Курс 17.6 Проверка слайды"],
    ["ст 1 К17.6 Правки по слайдам", "slides-rework", "Курс 17.6 Доработка слайды"],
    ["ст 1 К17.6 Черновой монтаж", "video-edit", "Курс 17.6 Монтаж"],
    ["ст 1 К17.6 Доработка видео Методист", "video-rework-methodist", "Курс 17.6 Доработка монтаж Мет."],
    ["ст 1 К17.6 Правки эксперта", "video-rework-expert", "Курс 17.6 Доработка монтаж Эксп."],
    ["ст 1 К17.6 контроль монтажа", "video-review", "Курс 17.6 Проверка видео"],
    ["  Курс  17.6   Слайды ", "slides", "Курс 17.6 Слайды"],
    ["17.6    тезисы", "theses", "17.6 тезисы"],
    ["Ст. 1 К17.6 ТЕЗИСЫ", "theses", "17.6 тезисы"],
    ["Ст. 1 К17.6 Просмотр гот. видео", "video-review", "Курс 17.6 Проверка видео"],
  ])("нормализует %s", (input, expectedFamily, expectedTaskName) => {
    const ruleMatch = matchTimeDoctorTitleRule(input);

    expect(ruleMatch).not.toBeNull();
    expect(ruleMatch?.taskFamily).toBe(expectedFamily);
    expect(ruleMatch?.canonicalTaskName).toBe(expectedTaskName);
    expect(ruleMatch?.canonicalGroupName).toBe("Курс 17");
  });

  it("добавляет canonical и legacy alias keys в match keys", () => {
    const keys = buildTimeDoctorTitleMatchKeys("ст 1 К17.6 Доработка видео Эксперт");

    expect(keys).toContain("курс 17 6 доработка монтаж эксп");
    expect(keys).toContain("ст 1 к17 6 доработка монтаж эксп");
  });

  it("делает generic-нормализацию для структурного unknown title", () => {
    const ruleMatch = matchTimeDoctorTitleRule("ст 1 К17.6 Проверка ТЗ");

    expect(ruleMatch).not.toBeNull();
    expect(ruleMatch?.taskFamily).toBe("generic");
    expect(ruleMatch?.canonicalTaskName).toBe("Курс 17.6 Проверка ТЗ");
    expect(ruleMatch?.canonicalGroupName).toBe("Курс 17");
    expect(ruleMatch?.taskTailKey).toBe("проверка тз");
    expect(ruleMatch?.matchConfidence).toBe("medium");
  });

  it("распознает трехчастный курс-урок-задача как локальный task prefix", () => {
    const ruleMatch = matchTimeDoctorTitleRule("2.1.1 Актуализация скрипт");

    expect(ruleMatch).not.toBeNull();
    expect(ruleMatch?.taskFamily).toBe("generic");
    expect(ruleMatch?.courseNumber).toBe("2");
    expect(ruleMatch?.lessonNumber).toBe("1");
    expect(ruleMatch?.localTaskNumber).toBe("1");
    expect(ruleMatch?.canonicalGroupName).toBe("Курс 2.1");
    expect(ruleMatch?.taskTailKey).toBe("1 1 актуализация скрипт");
  });

  it("добавляет generic canonical и alias keys в match keys", () => {
    const keys = buildTimeDoctorTitleMatchKeys("ст 1 К17.6 Проверка ТЗ");

    expect(keys).toContain("курс 17 6 проверка тз");
    expect(keys).toContain("ст 1 к17 6 проверка тз");
    expect(keys).toContain("17 6 проверка тз");
  });

  it("возвращает null для title без структуры course.lesson", () => {
    expect(matchTimeDoctorTitleRule("Кастомная активность")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import {
  buildTimeDoctorTitleMatchKeys,
  matchTimeDoctorTitleRule,
  normalizeTimeDoctorTitleMatchKey,
} from "@/lib/import/timeDoctorTitleRules";

describe("timeDoctorTitleRules", () => {
  it.each([
    ["ст 1 К 17.6 Написание тезисов", "theses", "17.6 тезисы"],
    ["Ст. 1 К17.6 тезисы", "theses", "17.6 тезисы"],
    ["ст 1 К17.6 ТЗ на слайды", "slides-brief", "17.6 ТЗ слайды"],
    ["ст 1 К17.6 готовые сл", "slides-brief", "17.6 ТЗ слайды"],
    ["ст 1 К17.6 Создание слайдов", "slides", "17.6 Слайды"],
    ["ст 1 К17.6 Просмотр слайды", "slides-review", "17.6 Проверка слайды"],
    ["ст 1 К17.6 Правки по слайдам", "slides-rework", "17.6 Доработка слайды"],
    ["ст 1 К17.6 Черновой монтаж", "video-edit", "17.6 Монтаж"],
    ["ст 1 К17.6 Доработка видео Методист", "video-rework-methodist", "17.6 Доработка монтаж Мет."],
    ["ст 1 К17.6 Правки эксперта", "video-rework-expert", "17.6 Доработка монтаж Эксп."],
    ["ст 1 К17.6 контроль монтажа", "video-review", "17.6 Проверка видео"],
    ["  Курс  17.6   Слайды ", "slides", "17.6 Слайды"],
    ["17.6    тезисы", "theses", "17.6 тезисы"],
    ["Ст. 1 К17.6 ТЕЗИСЫ", "theses", "17.6 тезисы"],
    ["Ст. 1 К17.6 Просмотр гот. видео", "video-review", "17.6 Проверка видео"],
  ])("нормализует %s", (input, expectedFamily, expectedTaskName) => {
    const ruleMatch = matchTimeDoctorTitleRule(input);

    expect(ruleMatch).not.toBeNull();
    expect(ruleMatch?.taskFamily).toBe(expectedFamily);
    expect(ruleMatch?.canonicalTaskName).toBe(expectedTaskName);
    expect(ruleMatch?.canonicalGroupName).toBe("Курс 17");
    const keys = buildTimeDoctorTitleMatchKeys(input);
    expect(keys).toContain(normalizeTimeDoctorTitleMatchKey(expectedTaskName));
    expect(keys).toContain(normalizeTimeDoctorTitleMatchKey(`Курс ${expectedTaskName}`));
  });

  it("добавляет canonical и legacy alias keys в match keys", () => {
    const keys = buildTimeDoctorTitleMatchKeys("ст 1 К17.6 Доработка видео Эксперт");

    expect(keys).toContain("курс 17 6 доработка монтаж эксп");
    expect(keys).toContain("17 6 доработка монтаж эксп");
    expect(keys).toContain("ст 1 к17 6 доработка монтаж эксп");
  });

  it.each([
    "3.3.4 Проверка видео",
    "Курс 3.3.4 Проверка видео",
    "Ст. 1 К3.3.4 Проверка видео",
  ])("сводит совместимую форму %s к имени задачи без префикса", input => {
    const ruleMatch = matchTimeDoctorTitleRule(input);
    const keys = buildTimeDoctorTitleMatchKeys(input);

    expect(ruleMatch?.canonicalTaskName).toBe("3.3.4 Проверка видео");
    expect(ruleMatch?.canonicalGroupName).toBe("Курс 3.3");
    expect(ruleMatch?.legacyAliasKeys).toContain("курс 3 3 4 проверка видео");
    expect(keys).toContain("3 3 4 проверка видео");
  });

  it("делает generic-нормализацию для структурного unknown title", () => {
    const ruleMatch = matchTimeDoctorTitleRule("ст 1 К17.6 Проверка ТЗ");

    expect(ruleMatch).not.toBeNull();
    expect(ruleMatch?.taskFamily).toBe("generic");
    expect(ruleMatch?.canonicalTaskName).toBe("17.6 Проверка ТЗ");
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

  it("разделяет strict exact и review variants для ТЗ на слайды", () => {
    expect(normalizeTimeDoctorTitleMatchKey("2.1.12 ТЗ: слайды")).toBe(
      normalizeTimeDoctorTitleMatchKey("2 1 12 ТЗ слайды")
    );
    expect(normalizeTimeDoctorTitleMatchKey("2.1.12 ТЗ на слайды")).not.toBe(
      normalizeTimeDoctorTitleMatchKey("2.1.12 ТЗ слайды")
    );
  });

  it("сохраняет локальный номер трехчастного ТЗ на слайды в canonical keys", () => {
    const ruleMatch = matchTimeDoctorTitleRule("2.1.12 ТЗ на слайды");
    const keys = buildTimeDoctorTitleMatchKeys("2.1.12 ТЗ на слайды");

    expect(ruleMatch).not.toBeNull();
    expect(ruleMatch?.taskFamily).toBe("slides-brief");
    expect(ruleMatch?.courseNumber).toBe("2");
    expect(ruleMatch?.lessonNumber).toBe("1");
    expect(ruleMatch?.localTaskNumber).toBe("12");
    expect(ruleMatch?.canonicalTaskName).toBe("2.1.12 ТЗ слайды");
    expect(ruleMatch?.canonicalGroupName).toBe("Курс 2.1");
    expect(keys).toContain("2 1 12 тз слайды");
    expect(keys).not.toContain("2 1 тз слайды");
  });

  it("не добавляет course-less tail в global exact keys для трехчастных задач", () => {
    const ruleMatch = matchTimeDoctorTitleRule("4.1.6 ТЗ на слайды");
    const keys = buildTimeDoctorTitleMatchKeys("4.1.6 ТЗ на слайды");

    expect(ruleMatch).not.toBeNull();
    expect(ruleMatch?.taskTailKey).toBe("1 6 тз на слайды");
    expect(ruleMatch?.legacyAliasKeys).not.toContain("1 6 тз на слайды");
    expect(keys).toContain("4 1 6 тз на слайды");
    expect(keys).toContain("4 1 6 тз слайды");
    expect(keys).not.toContain("1 6 тз на слайды");
    expect(keys).not.toContain("1 6 тз слайды");
  });

  it("сохраняет трехчастный номер в generic canonical display", () => {
    const ruleMatch = matchTimeDoctorTitleRule("1.3.6 Актуализация слайды");

    expect(ruleMatch).not.toBeNull();
    expect(ruleMatch?.taskFamily).toBe("generic");
    expect(ruleMatch?.courseNumber).toBe("1");
    expect(ruleMatch?.lessonNumber).toBe("3");
    expect(ruleMatch?.localTaskNumber).toBe("6");
    expect(ruleMatch?.canonicalTaskName).toBe("1.3.6 Актуализация слайды");
    expect(ruleMatch?.canonicalGroupName).toBe("Курс 1.3");
    expect(ruleMatch?.taskTailKey).toBe("3 6 актуализация слайды");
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

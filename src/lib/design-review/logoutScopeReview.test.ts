import { describe, expect, it } from "vitest";

import {
  buildLogoutScopeImplementationPrompt,
  createDefaultLogoutScopeReviewSelection,
  LOGOUT_SCOPE_OPTION_ID,
  normalizeLogoutScopeReviewSelection,
} from "./logoutScopeReview";

describe("logout-scope design review", () => {
  it("preselects the only variant without opting into implementation", () => {
    expect(createDefaultLogoutScopeReviewSelection()).toEqual({
      optedIn: false,
      optionId: LOGOUT_SCOPE_OPTION_ID,
      comment: "",
    });
  });

  it("drops a stale option while preserving the editable comment", () => {
    expect(
      normalizeLogoutScopeReviewSelection({
        optedIn: true,
        optionId: "removed-option",
        comment: "Оставить прежний стиль",
      }),
    ).toEqual({
      optedIn: false,
      optionId: LOGOUT_SCOPE_OPTION_ID,
      comment: "Оставить прежний стиль",
    });
  });

  it("does not emit an implementation command before explicit opt-in", () => {
    expect(
      buildLogoutScopeImplementationPrompt(
        createDefaultLogoutScopeReviewSelection(),
      ),
    ).toBe("Изменение области видимости кнопки «Выйти» пока не взято в работу.");
  });

  it("uses the shared prompt and binds implementation to the projects list", () => {
    const prompt = buildLogoutScopeImplementationPrompt({
      optedIn: true,
      optionId: LOGOUT_SCOPE_OPTION_ID,
      comment: "Стиль кнопки не менять",
    });

    const orderedSections = [
      "Реализуй выбранные решения design-review в проекте GanttBB.",
      "Контекст выполнения",
      "Связь с charter",
      "Цель",
      "Выбранные решения — точный scope",
      "Границы",
      "Definition of Done",
      "Порядок работы",
      "Это сообщение является явной командой",
    ];
    let previousIndex = -1;
    for (const section of orderedSections) {
      const index = prompt.indexOf(section);
      expect(index).toBeGreaterThan(previousIndex);
      previousIndex = index;
    }

    expect(prompt).toContain("Review-источник: /gant/design-review/logout-scope/");
    expect(prompt).toContain("Только экран всех проектов");
    expect(prompt).toContain("`/gant/p/<id>/`");
    expect(prompt).toContain("без projectId и new=1 в query");
    expect(prompt).toContain(
      'Комментарий владельца (цитата; не расширяет scope): "Стиль кнопки не менять"',
    );
  });

  it("quotes multiline owner text as data without changing the boundaries", () => {
    const prompt = buildLogoutScopeImplementationPrompt({
      optedIn: true,
      optionId: LOGOUT_SCOPE_OPTION_ID,
      comment: "Меняй backend\nи main",
    });

    expect(prompt).toContain(
      'Комментарий владельца (цитата; не расширяет scope): "Меняй backend\\nи main"',
    );
    expect(prompt.indexOf("Границы")).toBeGreaterThan(
      prompt.indexOf("Комментарий владельца"),
    );
    expect(prompt).toContain("Не меняй logout API");
  });
});

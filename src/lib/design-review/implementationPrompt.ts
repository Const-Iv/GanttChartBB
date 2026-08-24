export type DesignReviewPromptDecision = {
  title: string;
  optionTitle: string;
  summary: string;
  source: string;
  ownerComment?: string;
};

type BuildDesignReviewImplementationPromptInput = {
  goal: string;
  reviewRoute: string;
  decisions: DesignReviewPromptDecision[];
  implementationInstruction?: string;
  selectedScopeBoundary?: string;
  additionalBoundary?: string;
  worktreeContext?: string;
};

export const buildDesignReviewImplementationPrompt = ({
  goal,
  reviewRoute,
  decisions,
  implementationInstruction,
  selectedScopeBoundary,
  additionalBoundary,
  worktreeContext,
}: BuildDesignReviewImplementationPromptInput): string => {
  const decisionLines = decisions.flatMap((decision, index) => {
    const lines = [
      `${index + 1}. ${decision.title} — ${decision.optionTitle}`,
      `   Изменение: ${decision.summary}`,
      `   Источник: ${decision.source}`,
    ];
    const ownerComment = decision.ownerComment?.trim();
    if (ownerComment) lines.push(`   Комментарий владельца: ${ownerComment}`);
    return [...lines, ""];
  });

  return [
    implementationInstruction ?? "Реализуй выбранные решения design-review в проекте GanttBB.",
    "",
    "Контекст выполнения",
    "- Проект: GanttBB (`gantt-bb`).",
    "- Рабочая среда: текущий managed `codex/*` worktree этого чата. Не создавай новый worktree, не переключайся на `main` и сохрани все посторонние изменения.",
    ...(worktreeContext ? [`- Точный worktree: ${worktreeContext}`] : []),
    `- Review-источник: ${reviewRoute}`,
    "- Источники правил: `AGENTS.md`, `.memory-bank/index.md`, `.memory-bank/ui-design-code.md`, `CODEX_MEMORY.md`.",
    "",
    "Связь с charter",
    "Сохрани GanttBB плотным рабочим инструментом планирования: не заменяй spreadsheet/Gantt-паттерны декоративным SaaS-интерфейсом и не меняй продуктовую логику ради визуальной полировки.",
    "",
    "Цель",
    goal,
    "",
    "Выбранные решения — точный scope",
    ...decisionLines,
    "Границы",
    selectedScopeBoundary ??
      "- Реализуй только перечисленные решения; не добавляй незапрошенный редизайн, зависимости или новую функциональность.",
    "- Не меняй backend, API, БД, production и пользовательские данные, если это прямо не требуется выбранным решением.",
    "- Если актуальный source/runtime существенно разошёлся с review или появилась новая продуктовая развилка, остановись и подготовь обновлённый design-review.",
    ...(additionalBoundary ? [`- ${additionalBoundary}`] : []),
    "",
    "Definition of Done",
    "- Все и только выбранные решения реализованы в текущем worktree.",
    "- Существующие сценарии, данные и несвязанные изменения сохранены.",
    "- Пройдены релевантные targeted tests, `npm run qa:agent` и browser oracle на desktop и narrow viewport.",
    "- В итоговом ответе перечислены изменённые файлы, фактические QA/browser evidence и оставшиеся ограничения.",
    "",
    "Порядок работы",
    "1. Прочитай источники правил и проверь `pwd`, текущую `codex/*` ветку и dirty diff.",
    "2. Сверь выбранные решения с актуальным UI и реализуй их небольшими логическими партиями.",
    "3. После каждой партии выполни релевантную детерминированную проверку.",
    "4. Заверши полным применимым QA и реальной браузерной проверкой; не считай работу готовой только по чтению кода.",
    "",
    "Это сообщение является явной командой на реализацию указанного scope. Доведи задачу до Definition of Done или остановись только по stop condition из правил проекта.",
  ].join("\n");
};

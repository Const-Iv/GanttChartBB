import evidence from "./planningSearchProgressEvidence.json";
import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export const searchProgressReviewRoute = "/gant/design-review/planning-search-progress/";
export const searchProgressReviewStorageKey = "ganttbb:review:planning-search-progress:20260921:v1";
export const searchProgressEvidence = evidence;
export const searchProgressWorktree = "/Users/constantine.ivshin/.codex/worktrees/20260821-111528-63a7/gantt-bb-avtoplan";

// Review-only projection of the actual ordered candidate list; never used by the optimizer.
export function getSearchProgressReviewFrame(completed: number, continuation = false) {
  const planned = evidence.candidates;
  const visited = Math.max(0, Math.min(Math.floor(completed), planned.length));
  const checked = Math.max(0, visited - (continuation ? 1 : 0));
  const finished = planned.slice(0, checked);
  const wipValues = [...new Set(planned.map(item => item.activeBlockLimitPerResource))];
  const completedIds = new Set(finished.map(item => item.candidateId));
  const completeWip = wipValues.filter(wip => planned.filter(item => item.activeBlockLimitPerResource === wip)
    .every(item => completedIds.has(item.candidateId))).length;
  const complete = checked === planned.length && !continuation;
  return { checked, total: planned.length, valid: finished.filter(item => item.valid && item.complete).length,
    completeWip, totalWip: wipValues.length, complete,
    percent: complete ? 100 : Math.min(99, Math.floor(checked / planned.length * 100)) };
}

export function buildSearchProgressReviewPrompt(comment: string) {
  return buildDesignReviewImplementationPrompt({
    goal: "Исправь неверный прогресс расчёта плана: руководитель должен понимать, насколько завершена проверка вариантов перед выбором и применением плана.",
    reviewRoute: searchProgressReviewRoute,
    worktreeContext: searchProgressWorktree,
    decisions: [{
      title: "Три независимых счётчика и общий прогресс по вариантам",
      optionTitle: "Проверено вариантов / Допустимых результатов / Полностью проверено WIP",
      summary: "В блоке прогресса показывай три компактных счётчика. «Проверено вариантов: X из N» — завершённые проверки всех запланированных вариантов, включая контрольные. «Допустимых результатов: Y» — полностью проверенные результаты, прошедшие проверку расписания и причин. «Полностью проверено WIP: A из B» — значения WIP, для которых завершены все связанные запланированные варианты, включая связанные контрольные. Полоса отражает X/N, до завершения всех продолжений остаётся ниже 100%. После остановки и reload счётчики сохраняются. Тексты состояний: «Поиск продолжается», «Поиск остановлен. Результаты сохранены», «Проверка всех вариантов завершена». WIP означает допустимое число одновременно открытых блоков работ у исполнителя. Не сообщай о запуске следующего WIP, пока продолжаются варианты текущего. В основной строке статуса сохраняй существующее описание пригодности выбранного результата, но не объявляй общий поиск завершённым при незавершённых проверках.",
      source: `Скриншот владельца: 89 допустимых результатов при полном индикаторе 15/15. Сохранённый run ${evidence.runId}, revision ${evidence.projectRevision}: фактический состав поиска доступен в planningSearchProgressEvidence.json. Тесты воспроизведения: tmp/plan-progress-20260921/regression.patch и regression-before-final.log.`,
      ownerComment: comment,
    }],
    additionalBoundary: "Не применяй расписание, не публикуй изменения и не изменяй данные проекта, бюджет, ограничения или выбор лучшего плана. Выполни все шесть требований прямого запроса владельца. Сначала примени сохранённую регрессию и подтверди её падение, затем исправь общий источник счётчиков. Не фиксируй число вариантов в коде: состав поиска берётся из реально запланированных кандидатов. Не считай отсутствие сведений в старом checkpoint доказательством завершения. Проверь начало, промежуточный шаг, дополнительный контрольный вариант, незавершённое продолжение, остановку, resume и reload на изолированных данных в реальном браузере. Выполни обязательные проверки проекта и объясни смысл всех трёх счётчиков. Приёмка: повторные очереди не увеличивают число полностью проверенных WIP; 100% и статус завершения появляются только после всех вариантов и продолжений. Метрики: ноль преждевременных завершений и одинаковые счётчики до/после reload.",
  });
}

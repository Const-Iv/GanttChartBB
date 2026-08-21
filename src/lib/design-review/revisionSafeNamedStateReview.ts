import type { InterfaceReviewOption } from "./interfaceReview";
import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type RevisionSafeNamedStateReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const REVISION_SAFE_NAMED_STATE_REVIEW_STORAGE_KEY =
  "gantt-bb:design-review:revision-safe-named-state:20260821:v2";
export const REVISION_SAFE_NAMED_STATE_REVIEW_ROUTE =
  "/gant/design-review/revision-safe-named-state/";
export const REVISION_SAFE_NAMED_STATE_PLAN =
  "plans/2026-08-21-1142-revision-safe-named-state-capture.md";
export const REVISION_SAFE_NAMED_STATE_WORKTREE =
  "`codex/20260821-095004-66f8-bagi` at `/Users/constantine.ivshin/.codex/worktrees/20260821-095004-66f8/gantt-bb-bagi`";

export const revisionSafeNamedStateReviewItem = {
  id: "time-doctor-import-revision-preflight",
  title: "Как проверить состояние перед импортом Time Doctor",
  current:
    "Кнопка «Импорт Time Doctor» сразу открывает выбор CSV. Соответствие локальной и серверной ревизий до этого не проверяется, поэтому пользователь может начать стандартный импорт в уже устаревшей вкладке.",
  why:
    "Нужно отделить проверку актуальности от стандартного импорта: сначала убедиться, что вкладка работает с текущей серверной версией, и только затем открывать существующий импорт.",
  scope:
    "Точка входа «Импорт Time Doctor», общий revision/write preflight и существующие recovery actions. Разбор CSV, сопоставление, preview, подтверждение и сохранение импорта после успешной проверки не меняются.",
  source:
    "src/app/page.tsx:2031,3161-3198,3798-3903,7086-7146,22470-22476,27296-27327; src/app/_components/StaleProjectDataBanner.tsx:1-66",
  evidence:
    "Source 21.08.2026: file input открывается напрямую из onClick, server revision уже доступна через projectRevisionRef/loadProjectRevision, а безопасные действия реализованы общей плашкой конфликта.",
  options: [
    {
      id: "two-stage-import-preflight",
      title: "Два этапа: проверка → обычный импорт",
      summary:
        "По нажатию «Импорт Time Doctor» приложение сначала завершает текущие записи и сверяет projectRevision. При совпадении без дополнительного подтверждения открывается текущий выбор CSV. При расхождении импорт не открывается: доступны «Скачать локальную копию» и «Загрузить актуальную версию». После загрузки актуальной версии пользователь повторно нажимает «Импорт Time Doctor».",
      tradeoff:
        "Перед открытием файла появляется короткая проверка и возможна небольшая задержка. Скачивание сохраняет локальную работу, но намеренно не снимает конфликт и не запускает импорт автоматически.",
      recommended: true,
    },
  ] satisfies InterfaceReviewOption[],
};

export const createDefaultRevisionSafeNamedStateReviewSelection =
  (): RevisionSafeNamedStateReviewSelection => ({
    enabledItemIds: [],
    optionByItemId: {
      [revisionSafeNamedStateReviewItem.id]:
        revisionSafeNamedStateReviewItem.options.find((option) => option.recommended)?.id ??
        revisionSafeNamedStateReviewItem.options[0].id,
    },
    commentByItemId: { [revisionSafeNamedStateReviewItem.id]: "" },
  });

export const normalizeRevisionSafeNamedStateReviewSelection = (
  value: unknown,
): RevisionSafeNamedStateReviewSelection => {
  const defaults = createDefaultRevisionSafeNamedStateReviewSelection();
  if (!value || typeof value !== "object") return defaults;
  const candidate = value as Partial<RevisionSafeNamedStateReviewSelection>;
  const enabledItemIds = Array.isArray(candidate.enabledItemIds) &&
      candidate.enabledItemIds.includes(revisionSafeNamedStateReviewItem.id)
    ? [revisionSafeNamedStateReviewItem.id]
    : [];
  const candidateOption = candidate.optionByItemId?.[revisionSafeNamedStateReviewItem.id];
  const optionId = typeof candidateOption === "string" &&
      revisionSafeNamedStateReviewItem.options.some((option) => option.id === candidateOption)
    ? candidateOption
    : defaults.optionByItemId[revisionSafeNamedStateReviewItem.id];
  const candidateComment = candidate.commentByItemId?.[revisionSafeNamedStateReviewItem.id];
  return {
    enabledItemIds,
    optionByItemId: { [revisionSafeNamedStateReviewItem.id]: optionId },
    commentByItemId: {
      [revisionSafeNamedStateReviewItem.id]:
        typeof candidateComment === "string" ? candidateComment.slice(0, 2000) : "",
    },
  };
};

export const buildRevisionSafeNamedStateReviewPrompt = (
  selection: RevisionSafeNamedStateReviewSelection,
): string => {
  const normalized = normalizeRevisionSafeNamedStateReviewSelection(selection);
  if (!normalized.enabledItemIds.includes(revisionSafeNamedStateReviewItem.id)) {
    return "По design-review пока не выбрано ни одного решения.";
  }
  const option = revisionSafeNamedStateReviewItem.options.find(
    (candidate) =>
      candidate.id === normalized.optionByItemId[revisionSafeNamedStateReviewItem.id],
  ) ?? revisionSafeNamedStateReviewItem.options[0];

  return buildDesignReviewImplementationPrompt({
    goal:
      "Реализовать двухэтапный вход в стандартный импорт Time Doctor: до открытия выбора CSV завершить pending writes и проверить projectRevision; при совпадении продолжить существующий импорт, при расхождении остановиться на безопасных recovery actions.",
    reviewRoute: REVISION_SAFE_NAMED_STATE_REVIEW_ROUTE,
    worktreeContext: REVISION_SAFE_NAMED_STATE_WORKTREE,
    decisions: [{
      title: revisionSafeNamedStateReviewItem.title,
      optionTitle: option.title,
      summary: option.summary,
      source: revisionSafeNamedStateReviewItem.source,
      ownerComment: normalized.commentByItemId[revisionSafeNamedStateReviewItem.id],
    }],
    additionalBoundary:
      `Главный согласованный product/API/core scope и скорректированные критерии находятся в \`${REVISION_SAFE_NAMED_STATE_PLAN}\` и остаются обязательными. Не создавай второй worktree и не меняй user-owned \`tsconfig.json\`. Preflight применяется к кнопке \`Импорт Time Doctor\`: до успешной сверки file picker, чтение CSV и стандартный import flow не запускаются. Скачивание локальной копии не снимает конфликт; продолжение разрешено только после загрузки актуальной серверной версии и повторного запуска импорта. Не добавляй автоматический reload/auto-resume. В браузере докажи current/stale/pending-write/error states, focus/keyboard, desktop и 390 px, отсутствие overflow/console errors; production не изменяй и не деплой.`,
  });
};

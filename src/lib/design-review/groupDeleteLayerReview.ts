import type { InterfaceReviewOption } from "./interfaceReview";
import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type GroupDeleteLayerReviewItem = {
  id: string;
  title: string;
  current: string;
  why: string;
  scope: string;
  source: string;
  evidence: string;
  options: InterfaceReviewOption[];
};

export type GroupDeleteLayerReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const GROUP_DELETE_LAYER_REVIEW_STORAGE_KEY =
  "gantt-bb:design-review:group-delete-layer:20260810:v1";
export const GROUP_DELETE_LAYER_REVIEW_ROUTE =
  "/gant/design-review/group-delete-layer/";
export const GROUP_DELETE_LAYER_WORKTREE =
  "`codex/20260810-100749-3b10-bag-ui` at `/Users/constantine.ivshin/.codex/worktrees/20260810-100749-3b10/gantt-bb-bag-ui`";

export const groupDeleteLayerReviewItems: GroupDeleteLayerReviewItem[] = [
  {
    id: "group-delete-modal-layer",
    title: "Диалог удаления группы всегда выше Gantt",
    current:
      "Sticky-шапка дат проходит поверх затемнения и белой поверхности диалога, скрывая часть вариантов удаления.",
    why:
      "Пользователь не видит destructive choice целиком и может подтвердить необратимое действие без полного контекста.",
    scope:
      "Только слой и modal-поведение подтверждения удаления группы в Gantt. Состав вариантов, тексты, обработчики удаления, задачи, группы, backend и SQLite не меняются.",
    source:
      "скрин пользователя 10.08.2026; src/app/page.tsx:21227-21334; GANTT_LAYER_HEADER=50 at src/app/page.tsx:988; group overlay z-50 at src/app/page.tsx:21237",
    evidence:
      "На реальном экране горизонтальная шапка 23.04–03.05 пересекает диалог между заголовком и radio-вариантами. В source оба слоя имеют z-index 50, а sticky header расположен позже в DOM.",
    options: [
      {
        id: "canonical-modal-layer",
        title: "Общий modal-layer",
        summary:
          "Поднять весь overlay подтверждения на канонический слой диалогов выше Gantt header; затемнение и белая поверхность остаются одним слоем, визуал и действия не меняются.",
        tradeoff:
          "Самый маленький и безопасный diff. Focus trap/Escape остаются такими же, как сейчас; задача исправляет именно подтверждённое перекрытие.",
        recommended: true,
      },
      {
        id: "native-dialog-top-layer",
        title: "Native dialog top layer",
        summary:
          "Перевести подтверждение удаления группы на существующий native `<dialog>` primitive, чтобы браузерный top layer, focus trap, Escape и возврат фокуса были частью контракта.",
        tradeoff:
          "Надёжнее как modal primitive, но это больший interaction diff: нужны lifecycle/focus проверки всех трёх вариантов и возврата к кнопке удаления.",
      },
    ],
  },
];

export const createDefaultGroupDeleteLayerReviewSelection =
  (): GroupDeleteLayerReviewSelection => ({
    enabledItemIds: [],
    optionByItemId: Object.fromEntries(
      groupDeleteLayerReviewItems.map((item) => [
        item.id,
        item.options.find((option) => option.recommended)?.id ??
          item.options[0]?.id ??
          "",
      ]),
    ),
    commentByItemId: Object.fromEntries(
      groupDeleteLayerReviewItems.map((item) => [item.id, ""]),
    ),
  });

export const normalizeGroupDeleteLayerReviewSelection = (
  value: unknown,
): GroupDeleteLayerReviewSelection => {
  const defaults = createDefaultGroupDeleteLayerReviewSelection();
  if (!value || typeof value !== "object") return defaults;

  const candidate = value as Partial<GroupDeleteLayerReviewSelection>;
  const validItemIds = new Set(groupDeleteLayerReviewItems.map((item) => item.id));
  const enabledItemIds = Array.isArray(candidate.enabledItemIds)
    ? [
        ...new Set(
          candidate.enabledItemIds.filter(
            (id): id is string =>
              typeof id === "string" && validItemIds.has(id),
          ),
        ),
      ]
    : [];
  const optionByItemId = { ...defaults.optionByItemId };
  const commentByItemId = { ...defaults.commentByItemId };

  for (const item of groupDeleteLayerReviewItems) {
    const optionId = candidate.optionByItemId?.[item.id];
    if (
      typeof optionId === "string" &&
      item.options.some((option) => option.id === optionId)
    ) {
      optionByItemId[item.id] = optionId;
    }
    const comment = candidate.commentByItemId?.[item.id];
    if (typeof comment === "string") {
      commentByItemId[item.id] = comment.slice(0, 2000);
    }
  }

  return { enabledItemIds, optionByItemId, commentByItemId };
};

export const buildGroupDeleteLayerReviewPrompt = (
  selection: GroupDeleteLayerReviewSelection,
): string => {
  const normalized = normalizeGroupDeleteLayerReviewSelection(selection);
  const enabledItemIds = new Set(normalized.enabledItemIds);
  const selectedItems = groupDeleteLayerReviewItems.filter((item) =>
    enabledItemIds.has(item.id),
  );

  if (selectedItems.length === 0) {
    return "По design-review пока не выбрано ни одного решения.";
  }

  return buildDesignReviewImplementationPrompt({
    goal:
      "Исправить подтверждённый UI-баг: диалог удаления группы и его затемнение должны целиком оставаться выше sticky-шапки Gantt на desktop и narrow viewport.",
    reviewRoute: GROUP_DELETE_LAYER_REVIEW_ROUTE,
    worktreeContext: GROUP_DELETE_LAYER_WORKTREE,
    decisions: selectedItems.map((item) => {
      const option =
        item.options.find(
          (candidate) =>
            candidate.id === normalized.optionByItemId[item.id],
        ) ?? item.options[0];
      return {
        title: item.title,
        optionTitle: option.title,
        summary: option.summary,
        source: item.source,
        ownerComment: normalized.commentByItemId[item.id],
      };
    }),
    additionalBoundary:
      "Сохрани все три текущих destructive-flow варианта и их данные без изменений. Browser oracle: открыть удаление группы, убедиться, что header не пересекает overlay/dialog; проверить clickability, keyboard focus/close, desktop и 390 px, zero page overflow и отсутствие console/runtime errors.",
  });
};

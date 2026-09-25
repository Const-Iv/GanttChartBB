import type {
  PlanningContribution,
  PlanningOptimizationMode,
  PlanningOptimizationReceipt,
  PlanningRiskFactor,
  PlanningStopCode,
} from "@/lib/planning-optimization/types";
import { roundProjectPlanMoney } from "@/lib/period-planning/projectPlanComparison";

export type PlanningOptimizationCardRole =
  | "current"
  | "recommended"
  | "fastest"
  | "cheapest";

export type PlanningOptimizationCardStatus =
  | "baseline"
  | "partial"
  | "ready"
  | "stale"
  | "invalid";

export type PlanningOptimizationCardMoney = {
  forecastAtCompletion?: number | null;
  forecastAtCompletionDelta?: number | null;
  projectPlannedCost: number | null;
  projectPlannedCostDelta: number | null;
  remainingScopeCost: number | null;
  periodBudgetLimit: number | null;
};

export type PlanningOptimizationCard = {
  id: string;
  semanticKey?: string;
  sourceCandidateIds: string[];
  roles: PlanningOptimizationCardRole[];
  label: string;
  summary: string;
  finishDate: string | null;
  finishDeltaDays: number | null;
  money: PlanningOptimizationCardMoney;
  status: PlanningOptimizationCardStatus;
  details: {
    durationDays: number | null;
    hardErrorCount: number | null;
    wipValues: number[];
    changeCount: number | null;
  };
  risk: PlanningRiskFactor[];
  contribution: PlanningContribution[];
};

export type PlanningOptimizationCardSet = {
  firstScreenCards: PlanningOptimizationCard[];
  allCards: PlanningOptimizationCard[];
  candidateCount: number;
  hasRecommendation: boolean;
};

const roleOrder: PlanningOptimizationCardRole[] = [
  "current",
  "recommended",
  "fastest",
  "cheapest",
];

const isFiniteNumber = (value: number | null | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

const getFinishTime = (card: PlanningOptimizationCard): number | null => {
  if (!card.finishDate) return null;
  const parsed = new Date(card.finishDate).getTime();
  return Number.isFinite(parsed) ? parsed : null;
};

const isEligibleCandidate = (card: PlanningOptimizationCard): boolean =>
  card.status === "ready" || (!card.semanticKey && card.status === "partial");

const comparisonCost = (card: PlanningOptimizationCard) =>
  Object.hasOwn(card.money, "forecastAtCompletion") ? card.money.forecastAtCompletion : card.money.projectPlannedCost;

const compareFastest = (
  left: PlanningOptimizationCard,
  right: PlanningOptimizationCard,
): number => {
  const leftFinish = getFinishTime(left) ?? Number.POSITIVE_INFINITY;
  const rightFinish = getFinishTime(right) ?? Number.POSITIVE_INFINITY;
  return leftFinish - rightFinish ||
    (left.details.durationDays ?? Number.POSITIVE_INFINITY) -
      (right.details.durationDays ?? Number.POSITIVE_INFINITY) ||
    (comparisonCost(left) ?? Number.POSITIVE_INFINITY) -
      (comparisonCost(right) ?? Number.POSITIVE_INFINITY) ||
    left.id.localeCompare(right.id);
};

const compareCheapest = (
  left: PlanningOptimizationCard,
  right: PlanningOptimizationCard,
): number =>
  (comparisonCost(left) ?? Number.POSITIVE_INFINITY) -
    (comparisonCost(right) ?? Number.POSITIVE_INFINITY) ||
  (getFinishTime(left) ?? Number.POSITIVE_INFINITY) -
    (getFinishTime(right) ?? Number.POSITIVE_INFINITY) ||
  left.id.localeCompare(right.id);

const getCardSignature = (card: PlanningOptimizationCard): string =>
  card.semanticKey ?? JSON.stringify({
    finishDate: card.finishDate,
    projectPlannedCost: isFiniteNumber(card.money.projectPlannedCost)
      ? roundProjectPlanMoney(card.money.projectPlannedCost).toFixed(2)
      : null,
    status: card.status,
    hardErrorCount: card.details.hardErrorCount,
  });

export const formatPlanningWipValues = (values: number[]): string => {
  const sorted = [...new Set(values.filter((value) => Number.isFinite(value)))]
    .sort((left, right) => left - right);
  const ranges: string[] = [];
  let start = sorted[0];
  let end = sorted[0];
  for (let index = 1; index <= sorted.length; index += 1) {
    const value = sorted[index];
    if (value === end + 1) {
      end = value;
      continue;
    }
    if (start !== undefined && end !== undefined) {
      ranges.push(start === end ? String(start) : `${start}–${end}`);
    }
    start = value;
    end = value;
  }
  return ranges.join(", ");
};

const mergeCards = (
  cards: PlanningOptimizationCard[],
  selectedIds: Partial<Record<PlanningOptimizationCardRole, string | null>>,
): PlanningOptimizationCard => {
  const sourceCandidateIds = [...new Set(cards.flatMap((card) => card.sourceCandidateIds))]
    .sort((left, right) => left.localeCompare(right));
  const roles = roleOrder.filter((role) => cards.some((card) => card.roles.includes(role)));
  const representativeId = roleOrder
    .map((role) => selectedIds[role])
    .find((candidateId): candidateId is string =>
      Boolean(candidateId && sourceCandidateIds.includes(candidateId))) ?? sourceCandidateIds[0];
  const representative = cards.find((card) => card.id === representativeId) ?? cards[0];
  const wipValues = [...new Set(cards.flatMap((card) => card.details.wipValues))]
    .sort((left, right) => left - right);
  const wipLabel = formatPlanningWipValues(wipValues);
  return {
    ...representative,
    id: representativeId,
    sourceCandidateIds,
    roles,
    label: wipLabel ? `План с WIP ${wipLabel}` : representative.label,
    details: {
      ...representative.details,
      wipValues,
    },
  };
};

export const buildPlanningOptimizationCardSet = ({
  cards,
  mode,
  selectedByMode,
  selectedCardId,
}: {
  cards: PlanningOptimizationCard[];
  mode: PlanningOptimizationMode;
  selectedByMode?: Partial<Record<PlanningOptimizationMode, string | null>> | null;
  selectedCardId?: string;
}): PlanningOptimizationCardSet => {
  const baseline = cards.find((card) => card.status === "baseline") ?? null;
  const candidates = cards.filter((card) => card.status !== "baseline");
  const eligibleCandidates = candidates.filter(isEligibleCandidate);
  const recommendedId = selectedByMode?.[mode] ?? null;
  const recommended = recommendedId
    ? eligibleCandidates.find((card) => card.sourceCandidateIds.includes(recommendedId)) ?? null
    : null;
  const fastest = eligibleCandidates
    .filter((card) => getFinishTime(card) !== null)
    .sort(compareFastest)[0] ?? null;
  const cheapest = eligibleCandidates
    .filter((card) =>
      isFiniteNumber(comparisonCost(card)) &&
      getFinishTime(card) !== null &&
      isFiniteNumber(card.details.durationDays)
    )
    .sort(compareCheapest)[0] ?? null;
  const selectedIds: Partial<Record<PlanningOptimizationCardRole, string | null>> = {
    current: baseline?.id ?? null,
    recommended: recommended?.id ?? null,
    fastest: fastest?.id ?? null,
    cheapest: cheapest?.id ?? null,
  };
  const roleByCandidateId = new Map<string, PlanningOptimizationCardRole[]>();
  for (const role of roleOrder.slice(1)) {
    const candidateId = selectedIds[role];
    if (!candidateId) continue;
    roleByCandidateId.set(candidateId, [
      ...(roleByCandidateId.get(candidateId) ?? []),
      role,
    ]);
  }
  const candidatesWithRoles = candidates.map((card) => ({
    ...card,
    roles: roleByCandidateId.get(card.id) ?? [],
  }));
  const groups = new Map<string, PlanningOptimizationCard[]>();
  for (const card of candidatesWithRoles) {
    const signature = getCardSignature(card);
    groups.set(signature, [...(groups.get(signature) ?? []), card]);
  }
  const groupedCandidates = [...groups.values()].map((group) => {
    const merged = mergeCards(group, selectedIds);
    const selected = group.find(card => card.id === selectedCardId && card.semanticKey);
    return selected ? { ...merged, id: selected.id } : merged;
  });
  const firstScreenCards: PlanningOptimizationCard[] = baseline
    ? [{ ...baseline, roles: ["current"] }]
    : [];
  for (const role of roleOrder.slice(1)) {
    const group = groupedCandidates.find((card) => card.roles.includes(role));
    if (group && !firstScreenCards.some((card) => card.id === group.id)) {
      firstScreenCards.push(group);
    }
  }
  return {
    firstScreenCards,
    allCards: [
      ...(baseline ? [{ ...baseline, roles: ["current"] as PlanningOptimizationCardRole[] }] : []),
      ...(candidates.some(card => card.semanticKey) ? groupedCandidates : candidatesWithRoles),
    ],
    candidateCount: candidates.some(card => card.semanticKey) ? groupedCandidates.length : candidates.length,
    hasRecommendation: Boolean(recommended),
  };
};

export type PlanningOptimizationStatusCopy = {
  title: string;
  detail: string;
  tone: "info" | "ok" | "warning" | "blocked";
};

const stopCodeCopy: Record<PlanningStopCode, string> = {
  resource_capacity_shortage: "не хватает доступной мощности команды",
  required_role_unavailable: "нет доступного исполнителя нужной роли",
  deadline_unreachable_in_checked_space: "срок недостижим в проверенном пространстве",
  budget_deficit: "расчёт выходит за подтверждённый бюджет",
  wip_too_low: "лимит незавершённой работы слишком низкий",
  wip_contention: "лимит незавершённой работы создаёт конкуренцию задач",
  dependency_cycle: "обнаружен цикл зависимостей",
  calendar_no_working_intervals: "в календаре нет доступных рабочих интервалов",
  fixed_scope_conflict: "неизменяемая часть плана конфликтует с расчётом",
  objective_plateau: "в проверенном пространстве улучшений больше нет",
};

const getStopReason = (stopCode: PlanningStopCode | null): string | null =>
  stopCode ? stopCodeCopy[stopCode] : null;

export const isPlanningOptimizationReceiptStale = (
  receipt: PlanningOptimizationReceipt | null,
  externalStale = false,
): boolean => externalStale || Boolean(
  receipt && (receipt.executionState === "stale" || receipt.validity === "stale")
);

export const getPlanningOptimizationStatusCopy = (
  receipt: PlanningOptimizationReceipt | null,
  loading: boolean,
  forceStale = false,
  mode?: PlanningOptimizationMode,
): PlanningOptimizationStatusCopy => {
  if (isPlanningOptimizationReceiptStale(receipt, forceStale)) return {
    title: "Расчёт устарел",
    detail: "Проект или правила изменились. Этот результат нельзя продолжить или применить.",
    tone: "blocked",
  };
  if (loading) return {
    title: "Расчёт идёт",
    detail: "Проверяем варианты и сохраняем контрольную точку после каждого блока.",
    tone: "info",
  };
  if (!receipt) return {
    title: "Расчёт ещё не запускался",
    detail: "Текущий план уже показан. Запустите расчёт, чтобы проверить альтернативы.",
    tone: "info",
  };
  if (
    receipt.executionState === "complete" &&
    receipt.validity === "complete_valid" &&
    receipt.completeness === "complete"
  ) {
    const hasRecommendation = mode
      ? Boolean(receipt.selectedByMode?.[mode])
      : Object.values(receipt.selectedByMode ?? {}).some(Boolean);
    if (!hasRecommendation) {
      return {
        title: "Расчёт завершён без проверенного варианта",
        detail: "Ни один рассчитанный вариант не прошёл условия выбора. Текущий план остаётся основой сравнения.",
        tone: "warning",
      };
    }
    return {
      title: "Расчёт завершён",
      detail: "Показан лучший среди проверенных вариантов. Результат полностью проверен и может быть применён.",
      tone: "ok",
    };
  }
  if (receipt.executionState === "paused_progress" && receipt.capWasPauseReason) {
    return {
      title: "Пауза: достигнут лимит текущего блока",
      detail: `Проверено ${receipt.runCounters.uniqueCandidates} вариантов. Результат сохранён; следующий блок можно запустить с этой точки.`,
      tone: "warning",
    };
  }
  if (receipt.executionState === "paused_progress") return {
    title: "Расчёт можно продолжить",
    detail: getStopReason(receipt.stopCode)
      ? `Промежуточный результат сохранён. Подтверждённая причина: ${getStopReason(receipt.stopCode)}.`
      : "Промежуточный результат сохранён. Подтверждённого лимита текущего блока в receipt нет.",
    tone: "warning",
  };
  if (receipt.executionState === "repeated_state" || receipt.executionState === "stalled_no_progress") {
    return {
      title: "В проверенном пространстве улучшений больше нет",
      detail: getStopReason(receipt.stopCode)
        ? `Дополнительные одинаковые проходы не помогут. Подтверждённая причина: ${getStopReason(receipt.stopCode)}.`
        : "Дополнительные одинаковые проходы не помогут. Ниже показана подтверждённая причина.",
      tone: "warning",
    };
  }
  if (receipt.validity === "invalid") return {
    title: "Расчёт содержит ошибки",
    detail: "Результат нельзя применить. Ниже показаны подтверждённые ограничения.",
    tone: "blocked",
  };
  return {
    title: "Расчёт остановлен",
    detail: getStopReason(receipt.stopCode)
      ? `Последняя контрольная точка сохранена. Подтверждённая причина: ${getStopReason(receipt.stopCode)}.`
      : "Последняя контрольная точка сохранена; незавершённый результат нельзя применить.",
    tone: "warning",
  };
};

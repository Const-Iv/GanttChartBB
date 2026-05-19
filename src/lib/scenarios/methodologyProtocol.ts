import type { ScenarioLine } from "@/lib/types";

export type ScenarioMethodologyScopeSummary = {
  lineCount: number;
  totalUnits: number;
  dependencyCount: number;
  taskTypeCount: number;
  workNormCount: number;
  epicCount: number;
  milestoneCount: number;
};

export type ScenarioMethodologyScopeLine = {
  position: number;
  title: string;
  taskTypeId: string;
  units: number;
  workNormId: string | null;
  customHoursPerUnit: number | null;
  isMilestone: boolean;
  epicId: string | null;
  epicName: string | null;
  epicGroupId: string | null;
  epicGroupName: string | null;
  epicGroupOrder: number | null;
  epicTypeOrder: number | null;
  dependencies: Array<{
    predecessorPosition: number | null;
    predecessorLineId: string | null;
    type: string;
    lag: number;
  }>;
};

export type ScenarioMethodologyScopeFingerprint = {
  hash: string;
  summary: ScenarioMethodologyScopeSummary;
  lines: ScenarioMethodologyScopeLine[];
};

export type ScenarioMethodologyCandidate = {
  id: string;
  label: string;
  scopeHash: string;
  durationDays: number;
  totalBudget: number;
  finishDate: Date | string | null;
  balanceScore?: number | null;
};

export type ScenarioMethodologyDecision = ScenarioMethodologyCandidate & {
  isParetoOptimal: boolean;
  dominatedById: string | null;
  normalizedBalanceScore: number;
};

export type ScenarioMethodologyFrontier = {
  baselineScopeHash: string | null;
  candidates: ScenarioMethodologyDecision[];
  comparableCandidates: ScenarioMethodologyDecision[];
  rejectedCandidates: ScenarioMethodologyCandidate[];
  paretoIds: string[];
  dominatedIds: string[];
  fastestId: string | null;
  cheapestId: string | null;
  balancedId: string | null;
  warnings: string[];
};

const roundForFingerprint = (value: number | null | undefined): number | null => {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.round(value * 1000) / 1000;
};

const stableText = (value: string | null | undefined): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const hashStringFNV1a32 = (input: string): string => {
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `scenario-scope-${hash.toString(16).padStart(8, "0")}`;
};

const getFinishTime = (finishDate: Date | string | null): number | null => {
  if (finishDate instanceof Date) {
    return Number.isNaN(finishDate.getTime()) ? null : finishDate.getTime();
  }
  if (typeof finishDate !== "string") return null;
  const parsed = new Date(finishDate);
  return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
};

const normalizeCandidateMetric = (value: number): number => {
  return Number.isFinite(value) ? value : Number.POSITIVE_INFINITY;
};

const buildRangeScore = (value: number, min: number, max: number): number => {
  if (!Number.isFinite(value)) return 1;
  if (max <= min) return 0;
  return (value - min) / (max - min);
};

export const buildScenarioMethodologyScopeFingerprint = (
  lines: ScenarioLine[]
): ScenarioMethodologyScopeFingerprint => {
  const linePositionsById = new Map(lines.map((line, index) => [line.id, index + 1]));
  const normalizedLines = lines.map<ScenarioMethodologyScopeLine>((line, index) => {
    const dependencies = [...(line.dependencies ?? [])]
      .map(dependency => {
        const predecessorPosition = linePositionsById.get(dependency.predecessorLineId) ?? null;
        return {
          predecessorPosition,
          predecessorLineId: predecessorPosition === null ? dependency.predecessorLineId : null,
          type: dependency.type,
          lag: roundForFingerprint(dependency.lag) ?? 0,
        };
      })
      .sort((left, right) =>
        (left.predecessorPosition ?? Number.MAX_SAFE_INTEGER) -
          (right.predecessorPosition ?? Number.MAX_SAFE_INTEGER) ||
        (left.predecessorLineId ?? "").localeCompare(right.predecessorLineId ?? "") ||
        left.type.localeCompare(right.type) ||
        left.lag - right.lag
      );

    return {
      position: index + 1,
      title: stableText(line.title) ?? "",
      taskTypeId: line.taskTypeId,
      units: roundForFingerprint(line.units) ?? 0,
      workNormId: stableText(line.workNormId),
      customHoursPerUnit: roundForFingerprint(line.customHoursPerUnit),
      isMilestone: Boolean(line.isMilestone),
      epicId: stableText(line.epicId),
      epicName: stableText(line.epicName),
      epicGroupId: stableText(line.epicGroupId),
      epicGroupName: stableText(line.epicGroupName),
      epicGroupOrder: roundForFingerprint(line.epicGroupOrder),
      epicTypeOrder: roundForFingerprint(line.epicTypeOrder),
      dependencies,
    };
  });

  const taskTypeIds = new Set(normalizedLines.map(line => line.taskTypeId).filter(Boolean));
  const workNormIds = new Set(normalizedLines.map(line => line.workNormId).filter(Boolean));
  const epicKeys = new Set(
    normalizedLines
      .map(line => line.epicId ?? line.epicName)
      .filter((value): value is string => Boolean(value))
  );

  const summary: ScenarioMethodologyScopeSummary = {
    lineCount: normalizedLines.length,
    totalUnits: roundForFingerprint(normalizedLines.reduce((sum, line) => sum + line.units, 0)) ?? 0,
    dependencyCount: normalizedLines.reduce((sum, line) => sum + line.dependencies.length, 0),
    taskTypeCount: taskTypeIds.size,
    workNormCount: workNormIds.size,
    epicCount: epicKeys.size,
    milestoneCount: normalizedLines.filter(line => line.isMilestone).length,
  };

  return {
    hash: hashStringFNV1a32(JSON.stringify(normalizedLines)),
    summary,
    lines: normalizedLines,
  };
};

const candidateDominates = (
  left: ScenarioMethodologyCandidate,
  right: ScenarioMethodologyCandidate
): boolean => {
  if (left.id === right.id || left.scopeHash !== right.scopeHash) return false;
  const leftFinishTime = getFinishTime(left.finishDate);
  const rightFinishTime = getFinishTime(right.finishDate);
  const metricPairs: Array<[number, number]> = [
    [normalizeCandidateMetric(left.durationDays), normalizeCandidateMetric(right.durationDays)],
    [normalizeCandidateMetric(left.totalBudget), normalizeCandidateMetric(right.totalBudget)],
  ];
  if (leftFinishTime !== null && rightFinishTime !== null) {
    metricPairs.push([leftFinishTime, rightFinishTime]);
  }
  return metricPairs.every(([leftValue, rightValue]) => leftValue <= rightValue) &&
    metricPairs.some(([leftValue, rightValue]) => leftValue < rightValue);
};

const buildNormalizedBalanceScores = (
  candidates: ScenarioMethodologyCandidate[]
): Map<string, number> => {
  const durationValues = candidates.map(candidate => normalizeCandidateMetric(candidate.durationDays));
  const budgetValues = candidates.map(candidate => normalizeCandidateMetric(candidate.totalBudget));
  const minDuration = Math.min(...durationValues);
  const maxDuration = Math.max(...durationValues);
  const minBudget = Math.min(...budgetValues);
  const maxBudget = Math.max(...budgetValues);

  return new Map(
    candidates.map(candidate => {
      if (typeof candidate.balanceScore === "number" && Number.isFinite(candidate.balanceScore)) {
        return [candidate.id, candidate.balanceScore];
      }
      return [
        candidate.id,
        (
          buildRangeScore(normalizeCandidateMetric(candidate.durationDays), minDuration, maxDuration) +
          buildRangeScore(normalizeCandidateMetric(candidate.totalBudget), minBudget, maxBudget)
        ) / 2,
      ];
    })
  );
};

const pickFirstId = (
  candidates: ScenarioMethodologyDecision[],
  compare: (left: ScenarioMethodologyDecision, right: ScenarioMethodologyDecision) => number
): string | null => {
  return [...candidates].sort(compare)[0]?.id ?? null;
};

export const buildScenarioMethodologyFrontier = (params: {
  baselineScopeHash?: string | null;
  candidates: ScenarioMethodologyCandidate[];
}): ScenarioMethodologyFrontier => {
  const uniqueScopeHashes = new Set(params.candidates.map(candidate => candidate.scopeHash));
  const baselineScopeHash =
    params.baselineScopeHash ??
    (uniqueScopeHashes.size === 1 ? params.candidates[0]?.scopeHash ?? null : null);
  const comparableRaw = baselineScopeHash === null
    ? params.candidates
    : params.candidates.filter(candidate => candidate.scopeHash === baselineScopeHash);
  const rejectedCandidates = baselineScopeHash === null
    ? []
    : params.candidates.filter(candidate => candidate.scopeHash !== baselineScopeHash);
  const balanceScores = buildNormalizedBalanceScores(comparableRaw);
  const comparableCandidates = comparableRaw.map<ScenarioMethodologyDecision>(candidate => {
    const dominatedBy = comparableRaw.find(other => candidateDominates(other, candidate));
    return {
      ...candidate,
      isParetoOptimal: !dominatedBy,
      dominatedById: dominatedBy?.id ?? null,
      normalizedBalanceScore: balanceScores.get(candidate.id) ?? Number.POSITIVE_INFINITY,
    };
  });
  const rejectedDecisions = rejectedCandidates.map<ScenarioMethodologyDecision>(candidate => ({
    ...candidate,
    isParetoOptimal: false,
    dominatedById: null,
    normalizedBalanceScore: Number.POSITIVE_INFINITY,
  }));
  const paretoCandidates = comparableCandidates.filter(candidate => candidate.isParetoOptimal);
  const warnings: string[] = [];
  if (rejectedCandidates.length > 0) {
    warnings.push(`${rejectedCandidates.length} candidate${rejectedCandidates.length === 1 ? "" : "s"} skipped: scope differs from baseline.`);
  } else if (baselineScopeHash === null && uniqueScopeHashes.size > 1) {
    warnings.push("Candidates include multiple scope hashes; pass baselineScopeHash before comparing alternatives.");
  }

  return {
    baselineScopeHash,
    candidates: [...comparableCandidates, ...rejectedDecisions],
    comparableCandidates,
    rejectedCandidates,
    paretoIds: paretoCandidates.map(candidate => candidate.id),
    dominatedIds: comparableCandidates.filter(candidate => !candidate.isParetoOptimal).map(candidate => candidate.id),
    fastestId: pickFirstId(
      paretoCandidates,
      (left, right) =>
        left.durationDays - right.durationDays ||
        (getFinishTime(left.finishDate) ?? Number.MAX_SAFE_INTEGER) -
          (getFinishTime(right.finishDate) ?? Number.MAX_SAFE_INTEGER) ||
        left.totalBudget - right.totalBudget
    ),
    cheapestId: pickFirstId(
      paretoCandidates,
      (left, right) =>
        left.totalBudget - right.totalBudget ||
        left.durationDays - right.durationDays ||
        (getFinishTime(left.finishDate) ?? Number.MAX_SAFE_INTEGER) -
          (getFinishTime(right.finishDate) ?? Number.MAX_SAFE_INTEGER)
    ),
    balancedId: pickFirstId(
      paretoCandidates,
      (left, right) =>
        left.normalizedBalanceScore - right.normalizedBalanceScore ||
        left.totalBudget - right.totalBudget ||
        left.durationDays - right.durationDays
    ),
    warnings,
  };
};

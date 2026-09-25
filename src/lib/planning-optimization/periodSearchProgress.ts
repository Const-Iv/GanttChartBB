import type { PlanningOptimizationReceipt } from "./types";

/** Derive progress from planned identities, never from the number of WIP observations. */
export const getPeriodSearchProgress = (receipt: PlanningOptimizationReceipt | null | undefined, automaticWipMax?: number) => {
  const quality = receipt?.searchQuality;
  const manifest = quality?.plannedCandidates;
  const planned = new Map(manifest?.map(candidate => [candidate.candidateId, candidate]));
  const known = Boolean(manifest && planned.size === manifest.length && manifest.length === quality?.plannedCandidateCount);
  const evaluations = new Map(receipt?.checkpoint?.evaluations.map(item => [item.candidateId, item]));
  const completed = new Set([...evaluations.values()].filter(item =>
    item.needsContinuation === false && item.candidateId !== receipt?.activeCandidateId && item.candidateId !== receipt?.checkpoint?.activeCandidateId &&
    (!known || planned.has(item.candidateId))
  ).map(item => item.candidateId));
  const total = quality?.plannedCandidateCount ?? null;
  const checked = total === null ? completed.size : Math.min(completed.size, total);
  const groups = new Map<number, string[]>();
  if (known) for (const item of planned.values()) {
    const wip = item.activeBlockLimitPerResource;
    if (wip === null || !Number.isFinite(wip) || wip < 1) continue;
    groups.set(wip, [...(groups.get(wip) ?? []), item.candidateId]);
  }
  const completeWip = [...groups.values()].filter(ids => ids.every(id => completed.has(id))).length;
  const cache = receipt?.periodExplanations ?? receipt?.checkpoint?.periodExplanations;
  const valid = [...completed].filter(id => {
    const evaluation = evaluations.get(id)!;
    const proof = cache?.explanations[cache.candidates[id]];
    return evaluation.valid && proof?.status === "ready" && proof.candidateSemanticHash === evaluation.semanticStateHash;
  }).length;
  const complete = known && quality?.complete === true && checked === total &&
    !receipt?.activeCandidateId && !receipt?.checkpoint?.activeCandidateId && receipt?.checkpoint?.activeContinuation == null &&
    [...evaluations.values()].every(item => !item.needsContinuation);
  return {
    checked, total, valid, completeWip, totalWip: known ? groups.size : automaticWipMax ?? null, complete,
    percent: complete ? 100 : total && total > 0 ? Math.min(99, Math.floor(checked / total * 100)) : 0,
  };
};

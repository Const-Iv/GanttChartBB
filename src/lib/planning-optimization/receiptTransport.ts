import type { PlanningOptimizationReceipt } from "./types";

/** Keep one authoritative copy of a shared period proof in an apply request. */
export const compactPlanningReceipt = <TResult, TContinuation>(receipt: PlanningOptimizationReceipt<TResult, TContinuation>): PlanningOptimizationReceipt<TResult, TContinuation> => {
  if (!receipt.periodExplanations || receipt.periodExplanations !== receipt.checkpoint.periodExplanations) return receipt;
  const { periodExplanations, ...checkpoint } = receipt.checkpoint;
  void periodExplanations;
  return { ...receipt, checkpoint };
};

/** A checkpoint request already sends its checkpoint as a separate field. */
export const planningReceiptWithoutCheckpoint = <TResult, TContinuation>(receipt: PlanningOptimizationReceipt<TResult, TContinuation>) => {
  const { checkpoint, ...stored } = receipt;
  if (!receipt.periodExplanations || receipt.periodExplanations !== checkpoint.periodExplanations) return stored;
  const { periodExplanations, ...withoutSharedProof } = stored;
  void periodExplanations;
  return withoutSharedProof;
};

import {
  buildGlobalUrl,
  fetchWithSession,
  prepareCompressedJsonRequestBody,
} from "@/lib/api";
import type {
  PlanningOptimizationCheckpoint,
  PlanningOptimizationReceipt,
} from "@/lib/planning-optimization/types";
import { planningReceiptWithoutCheckpoint } from "./receiptTransport";
import proofTransport from "../../../backend/src/lib/planningProofTransport";

export type StoredPlanningOptimizationRun<TResult = unknown, TContinuation = unknown> = {
  projectId: string;
  runId: string;
  inputFingerprint: string;
  projectRevision: number;
  methodologyVersion: string;
  registryVersion: string;
  policyVersion: string;
  checkpointRevision: number;
  writerId: string | null;
  writerLeaseUntil: string | null;
  executionState: string;
  validity: string;
  completeness: string;
  checkpoint: PlanningOptimizationCheckpoint<TResult, TContinuation>;
  receipt: PlanningOptimizationReceipt<TResult, TContinuation> | null;
  createdAt: string;
  updatedAt: string;
};

const buildRunUrl = (projectId: string, runId: string, suffix = ""): string => {
  const query = new URLSearchParams({ projectId }).toString();
  return buildGlobalUrl(
    `/api/planning-optimization-runs/${encodeURIComponent(runId)}${suffix}?${query}`
  );
};

const parseRunResponse = async <TResult, TContinuation>(
  response: Response
): Promise<StoredPlanningOptimizationRun<TResult, TContinuation>> => {
  const payload = await response.json() as {
    item?: StoredPlanningOptimizationRun<TResult, TContinuation>;
    error?: string;
  };
  if (!response.ok || !payload.item) {
    throw new Error(payload.error || "Не удалось прочитать состояние расчёта.");
  }
  return {
    ...payload.item,
    receipt: payload.item.receipt
      ? { ...payload.item.receipt, checkpoint: payload.item.checkpoint,
          periodExplanations: payload.item.receipt.periodExplanations ?? payload.item.checkpoint.periodExplanations }
      : null,
  };
};

export const loadPlanningOptimizationRun = async <TResult, TContinuation>(params: {
  projectId: string;
  runId: string;
  signal?: AbortSignal;
}): Promise<StoredPlanningOptimizationRun<TResult, TContinuation> | null> => {
  const response = await fetchWithSession(buildRunUrl(params.projectId, params.runId), {
    signal: params.signal,
  });
  if (response.status === 404) return null;
  return parseRunResponse<TResult, TContinuation>(response);
};

export const savePlanningOptimizationCheckpoint = async <TResult, TContinuation>(params: {
  projectId: string;
  writerId: string;
  expectedCheckpointRevision: number;
  receipt: PlanningOptimizationReceipt<TResult, TContinuation>;
  writerLeaseSeconds?: number;
}): Promise<StoredPlanningOptimizationRun<TResult, TContinuation>> => {
  const { receipt } = params;
  const storedReceipt = planningReceiptWithoutCheckpoint(receipt);
  const serializedBody = JSON.stringify(proofTransport.encodePlanningPayload({
    writerId: params.writerId,
    writerLeaseSeconds: params.writerLeaseSeconds,
    expectedCheckpointRevision: params.expectedCheckpointRevision,
    inputFingerprint: receipt.inputFingerprint,
    projectRevision: receipt.projectRevision,
    methodologyVersion: receipt.methodologyVersion,
    registryVersion: receipt.registryVersion,
    policyVersion: receipt.policyVersion,
    executionState: receipt.executionState,
    validity: receipt.validity,
    completeness: receipt.completeness,
    checkpoint: receipt.checkpoint,
    receipt: receipt.completeness === "complete" ? storedReceipt : null,
  }));
  const requestBody = await prepareCompressedJsonRequestBody(serializedBody);
  const headers = new Headers({ "content-type": "application/json" });
  if (requestBody.contentEncoding) {
    headers.set("content-encoding", requestBody.contentEncoding);
  }
  const response = await fetchWithSession(
    buildRunUrl(params.projectId, receipt.runId, "/checkpoint"),
    {
      method: "PUT",
      headers,
      body: requestBody.body,
    }
  );
  return parseRunResponse<TResult, TContinuation>(response);
};

export const releasePlanningOptimizationWriter = async (params: {
  projectId: string;
  runId: string;
  writerId: string;
}): Promise<void> => {
  const response = await fetchWithSession(
    buildRunUrl(params.projectId, params.runId, "/release"),
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ writerId: params.writerId }),
    }
  );
  if (!response.ok) {
    const payload = await response.json() as { error?: string };
    throw new Error(payload.error || "Не удалось освободить расчёт.");
  }
};

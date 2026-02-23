import type { ScenarioLine } from "@/lib/types";
import type { ScenarioCalcContext, ScenarioMetrics } from "@/lib/scenarios/calculateScenarioMetrics";
import { calculateScenarioMetrics } from "@/lib/scenarios/calculateScenarioMetrics";

type WorkerRequest = {
  requestId: string;
  context: ScenarioCalcContext;
  items: Array<{ key: string; lines: ScenarioLine[] }>;
};

type WorkerResponse = {
  requestId: string;
  results: Record<string, ScenarioMetrics>;
};

type ScenarioWorkerScope = {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: WorkerResponse) => void;
};

const workerScope = self as unknown as ScenarioWorkerScope;

workerScope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { requestId, context, items } = event.data;
  const results: Record<string, ScenarioMetrics> = {};

  items.forEach(item => {
    results[item.key] = calculateScenarioMetrics(item.lines, context);
  });

  const response: WorkerResponse = { requestId, results };
  workerScope.postMessage(response);
};

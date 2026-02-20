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

declare const self: Worker;

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { requestId, context, items } = event.data;
  const results: Record<string, ScenarioMetrics> = {};

  items.forEach(item => {
    results[item.key] = calculateScenarioMetrics(item.lines, context);
  });

  const response: WorkerResponse = { requestId, results };
  self.postMessage(response);
};
